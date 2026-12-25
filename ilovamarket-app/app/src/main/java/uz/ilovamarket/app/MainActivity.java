package uz.ilovamarket.app;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * IlovaMarket: do'kon sahifasini (GitHub Pages) ochadi va unga ilovalarni
 * o'rnatish/yangilash/ochish imkonini beradi. O'rnatish faqat bizning repo
 * release'laridagi APK'lar uchun ruxsat etilgan.
 */
public class MainActivity extends Activity {
    static final String ORIGIN = "https://bekmurodovm460-sudo.github.io";
    static final String HOME = ORIGIN + "/Registancrm/store/";
    static final String DL_PREFIX = "https://github.com/bekmurodovm460-sudo/Registancrm/releases/download/";
    static final String OFFLINE = "file:///android_asset/offline.html";

    static volatile MainActivity current;
    private WebView web;
    private volatile boolean trusted;
    private final ExecutorService pool = Executors.newSingleThreadExecutor();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        current = this;
        FrameLayout root = new FrameLayout(this);
        web = new WebView(this);
        root.addView(web);
        if (Build.VERSION.SDK_INT >= 30) {
            root.setOnApplyWindowInsetsListener((v, ins) -> {
                Insets b = ins.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                v.setPadding(b.left, b.top, b.right, b.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " IlovaMarket/" + versionName());
        web.addJavascriptInterface(new Bridge(), "IlovaMarketNative");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                String url = req.getUrl().toString();
                if (url.startsWith(HOME) || url.startsWith(OFFLINE)) return false;
                if (url.startsWith(DL_PREFIX) && url.endsWith(".apk")) { startInstall("", url); return true; }
                openExternal(url);
                return true;
            }
            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                trusted = url != null && url.startsWith(HOME);
            }
            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) view.loadUrl(OFFLINE);
            }
        });
        web.setDownloadListener((url, ua, cd, mime, len) -> {
            if (url.startsWith(DL_PREFIX) && url.endsWith(".apk")) startInstall("", url);
        });
        if (state != null) web.restoreState(state); else web.loadUrl(HOME);
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onResume() { super.onResume(); current = this; js("window.IM_refresh&&IM_refresh()"); }
    @Override protected void onDestroy() { if (current == this) current = null; super.onDestroy(); }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    String versionName() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "?"; }
    }

    void js(String code) { runOnUiThread(() -> { if (web != null) web.evaluateJavascript(code, null); }); }

    static void emit(String id, String state, int pct) {
        MainActivity a = current;
        if (a != null) a.js("window.IM_onState&&IM_onState(" + JSONObject.quote(id) + "," + JSONObject.quote(state) + "," + pct + ")");
    }

    void openExternal(String url) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (ActivityNotFoundException ignored) { }
    }

    boolean canInstall() {
        return Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls();
    }

    void openInstallSettings() {
        if (Build.VERSION.SDK_INT >= 26) {
            startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
        }
    }

    void startInstall(String id, String url) {
        if (!url.startsWith(DL_PREFIX) || !url.endsWith(".apk")) return;
        if (!canInstall()) { emit(id, "perm", 0); runOnUiThread(this::openInstallSettings); return; }
        pool.submit(() -> doInstall(id, url));
    }

    private void doInstall(String id, String url) {
        PackageInstaller pi = getPackageManager().getPackageInstaller();
        int sid = -1;
        try {
            emit(id, "download", 0);
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(true);
            c.setConnectTimeout(20000);
            c.setReadTimeout(30000);
            if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
            long len = c.getContentLengthLong();
            PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            if (len > 0) p.setSize(len);
            if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
            if (Build.VERSION.SDK_INT >= 34) p.setPackageSource(PackageInstaller.PACKAGE_SOURCE_STORE);
            sid = pi.createSession(p);
            try (PackageInstaller.Session s = pi.openSession(sid)) {
                try (InputStream in = c.getInputStream(); OutputStream out = s.openWrite("app.apk", 0, len > 0 ? len : -1)) {
                    byte[] buf = new byte[65536];
                    long done = 0; int last = -1, n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        done += n;
                        int pct = len > 0 ? (int) (done * 100 / len) : 0;
                        if (pct != last && pct % 2 == 0) { last = pct; emit(id, "download", pct); }
                    }
                    s.fsync(out);
                }
                emit(id, "install", 100);
                Intent i = new Intent(this, InstallReceiver.class).putExtra("id", id);
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                PendingIntent pend = PendingIntent.getBroadcast(this, sid, i, flags);
                s.commit(pend.getIntentSender());
            }
        } catch (Exception e) {
            if (sid != -1) try { pi.abandonSession(sid); } catch (Exception ignored) { }
            emit(id, "error:" + e.getMessage(), 0);
        }
    }

    /** Sahifa (faqat bizning do'kon) chaqiradigan funksiyalar. */
    class Bridge {
        @JavascriptInterface
        public String info() {
            try {
                return new JSONObject().put("version", versionName()).put("sdk", Build.VERSION.SDK_INT)
                        .put("canInstall", canInstall()).toString();
            } catch (Exception e) { return "{}"; }
        }

        @JavascriptInterface
        public String pkg(String name) {
            if (!trusted) return "{}";
            try {
                PackageInfo p = getPackageManager().getPackageInfo(name, 0);
                long code = Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
                return new JSONObject().put("installed", true).put("versionName", p.versionName).put("versionCode", code).toString();
            } catch (PackageManager.NameNotFoundException e) {
                return "{\"installed\":false}";
            } catch (Exception e) { return "{}"; }
        }

        @JavascriptInterface
        public void install(String id, String url) { if (trusted) startInstall(id, url); }

        @JavascriptInterface
        public void open(String name) {
            if (!trusted) return;
            Intent i = getPackageManager().getLaunchIntentForPackage(name);
            if (i != null) runOnUiThread(() -> startActivity(i));
        }

        @JavascriptInterface
        public void uninstall(String name) {
            if (!trusted) return;
            runOnUiThread(() -> startActivity(new Intent(Intent.ACTION_DELETE, Uri.parse("package:" + name))));
        }

        @JavascriptInterface
        public void settings() { if (trusted) runOnUiThread(MainActivity.this::openInstallSettings); }
    }
}
