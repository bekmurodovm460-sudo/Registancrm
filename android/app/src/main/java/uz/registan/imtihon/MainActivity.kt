package uz.registan.imtihon

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.view.HapticFeedbackConstants
import android.view.View
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.TextView
import android.widget.Toast
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.security.SecureRandom

class MainActivity : Activity() {
    companion object {
        /** Mini App sahifasi faqat shu hostlardan ochiladi (boshqa havolalar tashqi brauzerda). */
        private val PAGE_HOSTS = setOf("rawcdn.githack.com", "raw.githack.com")
        private const val SHIM_URL = "https://telegram.org/js/telegram-web-app.js"
        private const val REQ_FILE = 11
        private const val REQ_CAM = 12
        private const val LOGIN_TTL = 10 * 60_000L
        private const val CFG_TTL = 6 * 3600_000L
    }

    private lateinit var prefs: SharedPreferences
    private lateinit var web: WebView
    private lateinit var vLogin: View
    private lateinit var vError: View
    private lateinit var vLoading: View
    private lateinit var tStatus: TextView
    private lateinit var tError: TextView
    private lateinit var bLogin: Button
    private lateinit var bReopen: Button

    private val h = Handler(Looper.getMainLooper())
    private var cfg: JSONObject? = null
    private var cfgAt = 0L
    @Volatile private var token: String? = null
    @Volatile private var user: JSONObject? = null
    @Volatile private var trustedPage = false
    private var shimJs: String? = null

    var jsBack = false
    private var nonce: String? = null
    private var pollFrom = 0L
    private var resumed = false
    private var pendingContact = 0
    private var mainError = false
    private var updateShownFor = 0
    private var fileCb: ValueCallback<Array<Uri>>? = null
    private var camUri: Uri? = null
    private var camThen: ((Boolean) -> Unit)? = null

    private val pollTask = Runnable { poll() }

    // ---------------------------------------------------------------- hayot sikli

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        prefs = getSharedPreferences("reg", MODE_PRIVATE)
        token = prefs.getString("token", null)
        user = prefs.getString("user", null)?.let { runCatching { JSONObject(it) }.getOrNull() }
        cfg = prefs.getString("cfg", null)?.let { runCatching { JSONObject(it) }.getOrNull() }

        web = findViewById(R.id.web)
        vLogin = findViewById(R.id.login)
        vError = findViewById(R.id.error)
        vLoading = findViewById(R.id.loading)
        tStatus = findViewById(R.id.loginStatus)
        tError = findViewById(R.id.errorText)
        bLogin = findViewById(R.id.btnLogin)
        bReopen = findViewById(R.id.btnReopen)
        findViewById<TextView>(R.id.loginVer).text = "Registan LC · versiya ${BuildConfig.VERSION_NAME}"

        bLogin.setOnClickListener { startLogin() }
        bReopen.setOnClickListener { nonce?.let { openBot("app_$it") } }
        findViewById<Button>(R.id.btnRetry).setOnClickListener { boot() }

        night = isDark()
        setupWeb()
        boot()
    }

    override fun onResume() {
        super.onResume()
        resumed = true
        if (nonce != null) { h.removeCallbacks(pollTask); h.post(pollTask) }
        if (pendingContact != 0) { val id = pendingContact; pendingContact = 0; callJs("RegApp._cb($id,true)") }
        if (cfg != null && System.currentTimeMillis() - cfgAt > CFG_TTL && cfgAt > 0) refreshConfig { checkUpdate(false) }
    }

    override fun onPause() {
        super.onPause()
        resumed = false
        h.removeCallbacks(pollTask)
    }

    override fun onDestroy() {
        h.removeCallbacksAndMessages(null)
        web.destroy()
        super.onDestroy()
    }

    private var night: Boolean? = null

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        val dark = isDark()
        if (night == dark) return
        night = dark
        // Mavzu almashdi: sahifaga xabar beramiz; mahalliy ekranlar (kirish/xato) qayta chiziladi
        if (web.visibility == View.VISIBLE) callJs("window.RegApp&&RegApp._theme($dark)")
        else if (nonce == null) recreate()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (web.visibility != View.VISIBLE) { @Suppress("DEPRECATION") super.onBackPressed(); return }
        web.evaluateJavascript("window.RegApp?RegApp._back():false") { if (it != "true") backFallback() }
    }

    private fun backFallback() {
        if (web.canGoBack()) web.goBack() else moveTaskToBack(true)
    }

    // ---------------------------------------------------------------- ishga tushish

    private fun boot() {
        show(vLoading)
        refreshConfig { r ->
            if (cfg == null) return@refreshConfig showError(r.optString("error", "Server bilan aloqa yo‘q"))
            if (checkUpdate(false)) return@refreshConfig
            if (token == null) showLogin(null) else loadWeb()
        }
    }

    private fun refreshConfig(then: (JSONObject) -> Unit) {
        Api.call("appConfig") { r ->
            if (r.optBoolean("ok")) {
                cfg = r; cfgAt = System.currentTimeMillis()
                prefs.edit().putString("cfg", r.toString()).apply()
            }
            then(r)
        }
    }

    private fun webUrl(): String? {
        val u = cfg?.optString("webUrl").orEmpty()
        val p = runCatching { Uri.parse(u) }.getOrNull() ?: return null
        return if (p.scheme == "https" && p.host in PAGE_HOSTS) u else null
    }

    private fun bot(): String = cfg?.optString("bot").orEmpty().filter { it.isLetterOrDigit() || it == '_' }

    private fun show(v: View) {
        for (x in listOf(vLogin, vError, vLoading)) x.visibility = if (x === v) View.VISIBLE else View.GONE
        web.visibility = if (v === web) View.VISIBLE else View.INVISIBLE
        if (v !== web) { setBarColor("#F2642A"); setBgColor(if (isDark()) "#17120f" else "#f6f3f0") }
    }

    private fun showError(msg: String) {
        tError.text = msg.ifBlank { "Internet bilan aloqa yo‘q" }
        show(vError)
    }

    // ---------------------------------------------------------------- kirish (Telegram orqali)

    private fun showLogin(msg: String?) {
        show(vLogin)
        tStatus.text = msg.orEmpty()
        bLogin.isEnabled = true
        bReopen.visibility = View.GONE
    }

    private fun startLogin() {
        val bytes = ByteArray(16).also { SecureRandom().nextBytes(it) }
        val n = bytes.joinToString("") { "%02x".format(it) }
        bLogin.isEnabled = false
        tStatus.text = "⏳ Tayyorlanmoqda…"
        val body = JSONObject().put("nonce", n).put("device", deviceName()).put("ver", BuildConfig.VERSION_NAME)
        Api.call("appStart", body) { r ->
            if (!r.optBoolean("ok")) { bLogin.isEnabled = true; tStatus.text = "⚠️ " + r.optString("error", "Xatolik"); return@call }
            r.optString("bot").takeIf { it.isNotEmpty() }?.let { cfg?.put("bot", it) }
            nonce = n; pollFrom = System.currentTimeMillis()
            tStatus.text = "📲 Telegram’da botdagi «✅ Tasdiqlash» tugmasini bosing,\nso‘ng shu ilovaga qayting."
            bReopen.visibility = View.VISIBLE
            openBot("app_$n")
            h.removeCallbacks(pollTask); h.postDelayed(pollTask, 2000)
        }
    }

    private fun poll() {
        val n = nonce ?: return
        if (!resumed) return
        if (System.currentTimeMillis() - pollFrom > LOGIN_TTL) { nonce = null; return showLogin("⌛ Vaqt tugadi. Qaytadan bosing.") }
        Api.call("appPoll", JSONObject().put("nonce", n)) { r ->
            if (nonce != n) return@call
            val tok = r.optString("token")
            when {
                r.optBoolean("ok") && tok.length == 64 -> {
                    nonce = null
                    token = tok; user = r.optJSONObject("user")
                    prefs.edit().putString("token", tok).putString("user", user?.toString()).apply()
                    haptic("success")
                    loadWeb()
                }
                r.optBoolean("ok") || r.optBoolean("net") -> { h.removeCallbacks(pollTask); h.postDelayed(pollTask, if (r.optBoolean("net")) 3000 else 2000) }
                else -> {
                    nonce = null
                    showLogin(when (r.optString("code")) {
                        "rejected" -> "❌ Kirish rad etildi."
                        "expired" -> "⌛ Vaqt tugadi. Qaytadan bosing."
                        else -> "⚠️ " + r.optString("error", "Xatolik. Qaytadan bosing.")
                    })
                }
            }
        }
    }

    fun openBot(start: String?) {
        val b = bot()
        if (b.isEmpty()) return Toast.makeText(this, "⚠️ Bot topilmadi — internetni tekshirib qayta urinib ko‘ring", Toast.LENGTH_LONG).show()
        val tgUri = Uri.parse("tg://resolve?domain=$b" + (start?.let { "&start=$it" } ?: ""))
        try {
            startActivity(Intent(Intent.ACTION_VIEW, tgUri))
        } catch (e: ActivityNotFoundException) {
            openExternal("https://t.me/$b" + (start?.let { "?start=$it" } ?: ""))
        }
    }

    fun logout(expired: Boolean) {
        token = null; user = null; jsBack = false
        prefs.edit().remove("token").remove("user").apply()
        web.loadUrl("about:blank")
        web.clearHistory()
        showLogin(if (expired) "🔒 Sessiya tugagan — qaytadan kiring." else "🚪 Akkauntdan chiqdingiz.")
    }

    // ---------------------------------------------------------------- WebView

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    private fun setupWeb() {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            textZoom = 100
            userAgentString = "$userAgentString RegistanImtihon/${BuildConfig.VERSION_NAME}"
        }
        web.addJavascriptInterface(Bridge(this), "RegAppBridge")
        web.setDownloadListener { url, _, _, _, _ -> openExternal(url) }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                val u = req.url
                if (u.scheme == "https" && u.host in PAGE_HOSTS) return false
                openExternal(u.toString())
                return true
            }

            override fun shouldInterceptRequest(view: WebView, req: WebResourceRequest): WebResourceResponse? {
                if (!req.url.toString().startsWith(SHIM_URL)) return null
                val js = if (token != null) shimFor() else "/* kirilmagan */"
                return WebResourceResponse("application/javascript", "utf-8", 200, "OK",
                    mapOf("Cache-Control" to "no-store"), ByteArrayInputStream(js.toByteArray(Charsets.UTF_8)))
            }

            override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                trustedPage = runCatching { Uri.parse(url).let { it.scheme == "https" && it.host in PAGE_HOSTS } }.getOrDefault(false)
                jsBack = false
            }

            override fun onPageFinished(view: WebView, url: String) {
                if (!mainError && trustedPage && token != null) onPageReady()
            }

            override fun onReceivedError(view: WebView, req: WebResourceRequest, err: WebResourceError) {
                if (req.isForMainFrame) { mainError = true; showError("Internet bilan aloqa yo‘q") }
            }

            override fun onReceivedHttpError(view: WebView, req: WebResourceRequest, res: WebResourceResponse) {
                if (req.isForMainFrame && res.statusCode >= 400) { mainError = true; showError("Sahifa ochilmadi (${res.statusCode})") }
            }

            @androidx.annotation.RequiresApi(26)
            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                recreate()
                return true
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, cb: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean {
                fileCb?.onReceiveValue(null)
                fileCb = cb
                val image = p.acceptTypes.isEmpty() || p.acceptTypes.any { it.isEmpty() || it.startsWith("image") }
                if (p.isCaptureEnabled && image) withCamera { ok -> if (ok) launchCamera() else launchPicker() }
                else launchPicker()
                return true
            }

            override fun onPermissionRequest(req: PermissionRequest) {
                val okOrigin = req.origin?.host in PAGE_HOSTS
                if (!okOrigin || PermissionRequest.RESOURCE_VIDEO_CAPTURE !in req.resources) return req.deny()
                withCamera { ok -> if (ok) req.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) else req.deny() }
            }
        }
    }

    private fun loadWeb() {
        val url = webUrl() ?: return showError("Ilova sahifasi topilmadi. Yangilang yoki keyinroq urinib ko‘ring.")
        mainError = false
        show(vLoading)
        web.loadUrl(url)
    }

    fun reloadWeb() {
        refreshConfig { if (token != null) loadWeb() }
    }

    fun onPageReady() {
        if (token == null || mainError) return
        if (web.visibility != View.VISIBLE) show(web)
    }

    fun pageTrusted(): Boolean = trustedPage && token != null

    /** telegram-web-app.js o'rniga: sozlama + assets/tg-shim.js */
    private fun shimFor(): String {
        val base = shimJs ?: assets.open("tg-shim.js").bufferedReader().use { it.readText() }.also { shimJs = it }
        val c = JSONObject()
            .put("token", token ?: "")
            .put("user", user ?: JSONObject())
            .put("dark", isDark())
            .put("ver", BuildConfig.VERSION_NAME)
            .put("code", BuildConfig.VERSION_CODE)
            .put("device", deviceName())
            .put("bot", bot())
        return "window.__REGAPP=$c;\n$base"
    }

    private fun callJs(js: String) {
        if (web.visibility == View.VISIBLE || trustedPage) web.evaluateJavascript(js, null)
    }

    // ---------------------------------------------------------------- kamera va fayllar

    private fun withCamera(then: (Boolean) -> Unit) {
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) return then(true)
        camThen = then
        requestPermissions(arrayOf(Manifest.permission.CAMERA), REQ_CAM)
    }

    override fun onRequestPermissionsResult(code: Int, perms: Array<out String>, res: IntArray) {
        super.onRequestPermissionsResult(code, perms, res)
        if (code != REQ_CAM) return
        val ok = res.isNotEmpty() && res[0] == PackageManager.PERMISSION_GRANTED
        val t = camThen; camThen = null
        if (!ok) Toast.makeText(this, "📷 Kamera ruxsati berilmadi — galereyadan tanlang.", Toast.LENGTH_LONG).show()
        t?.invoke(ok)
    }

    private fun launchCamera() {
        try {
            val dir = File(cacheDir, "camera").apply { mkdirs() }
            dir.listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > 3600_000 }?.forEach { it.delete() }
            val f = File(dir, "titul_${System.currentTimeMillis()}.jpg")
            val uri = FileProvider.getUriForFile(this, "$packageName.files", f)
            val i = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                .putExtra(MediaStore.EXTRA_OUTPUT, uri)
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            i.clipData = ClipData.newRawUri("", uri)
            camUri = uri
            startActivityForResult(i, REQ_FILE)
        } catch (e: Exception) {
            camUri = null
            launchPicker()
        }
    }

    private fun launchPicker() {
        val i = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*")
        try {
            startActivityForResult(Intent.createChooser(i, "Rasmni tanlang"), REQ_FILE)
        } catch (e: ActivityNotFoundException) {
            fileCb?.onReceiveValue(null); fileCb = null
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        @Suppress("DEPRECATION") super.onActivityResult(code, result, data)
        if (code != REQ_FILE) return
        val cam = camUri; camUri = null
        var out: Array<Uri>? = null
        if (result == RESULT_OK) {
            val picked = data?.data
            out = when {
                picked != null -> arrayOf(picked)
                data?.clipData != null && cam == null -> Array(data.clipData!!.itemCount) { data.clipData!!.getItemAt(it).uri }
                cam != null -> arrayOf(cam)
                else -> null
            }
        }
        fileCb?.onReceiveValue(out)
        fileCb = null
    }

    // ---------------------------------------------------------------- Telegram o'rinbosari uchun yordamchilar

    fun requestContact(id: Int) {
        pendingContact = id
        openBot("pjoin")
    }

    fun jsConfirm(id: Int, msg: String) {
        var done = false
        val f = { v: Boolean -> if (!done) { done = true; callJs("RegApp._cb($id,$v)") } }
        AlertDialog.Builder(this, R.style.Dialog)
            .setMessage(msg)
            .setPositiveButton("OK") { _, _ -> f(true) }
            .setNegativeButton("Bekor qilish") { _, _ -> f(false) }
            .setOnDismissListener { f(false) }
            .show()
    }

    fun jsAlert(id: Int, msg: String) {
        AlertDialog.Builder(this, R.style.Dialog)
            .setMessage(msg)
            .setPositiveButton("OK", null)
            .setOnDismissListener { callJs("RegApp._cb($id,true)") }
            .show()
    }

    fun openExternal(url: String) {
        val u = runCatching { Uri.parse(url) }.getOrNull() ?: return
        if (u.scheme !in setOf("https", "http", "tg", "tel", "mailto")) return
        try {
            startActivity(Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(this, "Havolani ochadigan ilova topilmadi", Toast.LENGTH_SHORT).show()
        }
    }

    fun haptic(t: String) {
        val c = when (t) {
            "success" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.LONG_PRESS
            "error" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
            "warning" -> HapticFeedbackConstants.LONG_PRESS
            else -> HapticFeedbackConstants.VIRTUAL_KEY
        }
        web.performHapticFeedback(c)
    }

    private fun parseColor(c: String): Int? = runCatching { Color.parseColor(c.trim()) }.getOrNull()

    private fun isLight(color: Int): Boolean =
        (0.299 * Color.red(color) + 0.587 * Color.green(color) + 0.114 * Color.blue(color)) / 255 > 0.6

    @Suppress("DEPRECATION")
    fun setBarColor(c: String) {
        val col = parseColor(c) ?: return
        window.statusBarColor = col
        WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightStatusBars = isLight(col)
    }

    @Suppress("DEPRECATION")
    fun setBgColor(c: String) {
        val col = parseColor(c) ?: return
        window.navigationBarColor = col
        findViewById<View>(R.id.root).setBackgroundColor(col)
        WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightNavigationBars = isLight(col)
    }

    // ---------------------------------------------------------------- yangilanish

    /** true — majburiy yangilanish (ilovadan foydalanib bo'lmaydi). */
    fun checkUpdate(manual: Boolean): Boolean {
        if (manual) {
            refreshConfig { r ->
                if (!r.optBoolean("ok")) return@refreshConfig Toast.makeText(this, "⚠️ Internet bilan aloqa yo‘q", Toast.LENGTH_SHORT).show()
                updateShownFor = 0
                if (!checkUpdate(false)) Toast.makeText(this, "✅ Sizda eng so‘nggi versiya (${BuildConfig.VERSION_NAME})", Toast.LENGTH_SHORT).show()
            }
            return false
        }
        val apk = cfg?.optJSONObject("apk") ?: return false
        val code = apk.optInt("code")
        if (code <= BuildConfig.VERSION_CODE) return false
        val forced = BuildConfig.VERSION_CODE < apk.optInt("minCode")
        if (updateShownFor == code && !forced) return false
        updateShownFor = code
        val url = apk.optString("url")
        val notes = apk.optString("notes").takeIf { it.isNotBlank() }?.let { "\n\n🆕 $it" }.orEmpty()
        val d = AlertDialog.Builder(this, R.style.Dialog)
            .setTitle("Yangi versiya: ${apk.optString("name")}")
            .setMessage((if (forced) "Davom etish uchun ilovani yangilang." else "Ilovaning yangi versiyasi chiqdi.") + notes +
                "\n\nYuklab olingach, faylni ochib «O‘rnatish» ni bosing.")
            .setPositiveButton("⬇️ Yuklab olish", null)
            .setCancelable(!forced)
        if (!forced) d.setNegativeButton("Keyinroq", null)
        val dlg = d.create()
        dlg.setOnShowListener {
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                openExternal(url)
                if (!forced) dlg.dismiss()
            }
        }
        dlg.show()
        if (forced) show(vLoading)
        return forced
    }

    // ---------------------------------------------------------------- boshqalar

    private fun isDark(): Boolean =
        (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

    private fun deviceName(): String {
        val m = Build.MANUFACTURER.orEmpty().replaceFirstChar { it.uppercase() }
        val model = Build.MODEL.orEmpty()
        return (if (model.startsWith(m, ignoreCase = true)) model else "$m $model").trim().take(60)
    }
}
