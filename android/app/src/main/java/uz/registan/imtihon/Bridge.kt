package uz.registan.imtihon

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface

/**
 * window.RegAppBridge — tg-shim.js shu orqali ilova bilan gaplashadi.
 * Metodlar JavaBridge oqimida chaqiriladi, shuning uchun hammasi asosiy oqimga o'tkaziladi
 * va faqat ruxsat etilgan sahifa ochiq bo'lsa bajariladi.
 */
class Bridge(private val a: MainActivity) {
    private val h = Handler(Looper.getMainLooper())

    private fun ui(f: () -> Unit) {
        h.post { if (!a.isFinishing && !a.isDestroyed && a.pageTrusted()) f() }
    }

    @JavascriptInterface fun ready() = ui { a.onPageReady() }
    @JavascriptInterface fun close() = ui { a.moveTaskToBack(true) }
    @JavascriptInterface fun setHeaderColor(c: String) = ui { a.setBarColor(c) }
    @JavascriptInterface fun setBgColor(c: String) = ui { a.setBgColor(c) }
    @JavascriptInterface fun haptic(t: String) = ui { a.haptic(t) }
    @JavascriptInterface fun confirm(id: Int, msg: String) = ui { a.jsConfirm(id, msg) }
    @JavascriptInterface fun alert(id: Int, msg: String) = ui { a.jsAlert(id, msg) }
    @JavascriptInterface fun openLink(url: String) = ui { a.openExternal(url) }
    @JavascriptInterface fun requestContact(id: Int) = ui { a.requestContact(id) }
    @JavascriptInterface fun setBack(v: Boolean) = ui { a.jsBack = v }
    @JavascriptInterface fun sessionExpired() = ui { a.logout(expired = true) }
    @JavascriptInterface fun logout() = ui { a.logout(expired = false) }
    @JavascriptInterface fun reload() = ui { a.reloadWeb() }
    @JavascriptInterface fun openBot() = ui { a.openBot(null) }
    @JavascriptInterface fun checkUpdate() = ui { a.checkUpdate(manual = true) }
}
