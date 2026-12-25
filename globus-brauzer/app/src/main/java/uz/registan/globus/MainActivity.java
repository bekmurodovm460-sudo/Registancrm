package uz.registan.globus;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.text.InputType;
import android.util.Base64;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.UUID;

/** Registan Qarshi Globus brauzeri: varaqlar, xatcho'plar, tarix va yuklab olish. */
public class MainActivity extends Activity {
    private static final String HOME = "file:///android_asset/home.html";
    private static final int ORANGE = 0xFFF26522;
    private static final int PICK_FILE = 1;
    private static final int HISTORY_LIMIT = 100;

    private final ArrayList<WebView> tabs = new ArrayList<>();
    private int current;

    private LinearLayout root;
    private LinearLayout toolbar;
    private FrameLayout pages;
    private EditText address;
    private ProgressBar progress;
    private TextView tabCount;
    private TextView back;
    private TextView forward;
    private SharedPreferences prefs;

    private ValueCallback<Uri[]> fileCallback;
    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private String blobToken;
    private String blobMime;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("globus", MODE_PRIVATE);
        buildUi();

        ArrayList<String> saved = state == null ? null : state.getStringArrayList("tabs");
        if (saved != null && !saved.isEmpty()) {
            int selected = state.getInt("current");
            for (String url : saved) newTab(url);
            select(Math.min(selected, tabs.size() - 1));
        }
        String opened = urlFrom(getIntent());
        if (opened != null) newTab(opened);
        if (tabs.isEmpty()) newTab(HOME);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String url = urlFrom(intent);
        if (url != null) newTab(url);
    }

    /** Boshqa ilovalardan faqat http/https havolalar qabul qilinadi (file:, javascript: emas). */
    private static String urlFrom(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return null;
        Uri uri = intent.getData();
        if (uri == null) return null;
        String scheme = String.valueOf(uri.getScheme()).toLowerCase();
        return scheme.equals("http") || scheme.equals("https") ? uri.toString() : null;
    }

    // ───────────────────────── Interfeys ─────────────────────────

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private TextView button(String label, String description, View.OnClickListener action) {
        TextView view = new TextView(this);
        view.setText(label);
        view.setContentDescription(description);
        view.setTextSize(20);
        view.setTextColor(0xFF222222);
        view.setGravity(Gravity.CENTER);
        view.setOnClickListener(action);
        view.setMinWidth(dp(40));
        view.setMinHeight(dp(44));
        return view;
    }

    private void buildUi() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);

        toolbar = new LinearLayout(this);
        toolbar.setOrientation(LinearLayout.VERTICAL);

        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(dp(4), dp(4), dp(4), dp(4));
        top.addView(button("⌂", "Bosh sahifa", v -> page().loadUrl(HOME)));

        address = new EditText(this);
        address.setSingleLine(true);
        address.setHint("Manzil yoki qidiruv");
        address.setTextSize(15);
        address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        address.setImeOptions(EditorInfo.IME_ACTION_GO);
        address.setSelectAllOnFocus(true);
        address.setPadding(dp(14), dp(8), dp(14), dp(8));
        GradientDrawable pill = new GradientDrawable();
        pill.setColor(0xFFF2F2F4);
        pill.setCornerRadius(dp(22));
        address.setBackground(pill);
        address.setOnEditorActionListener((v, actionId, event) -> {
            boolean enter = event != null && event.getKeyCode() == KeyEvent.KEYCODE_ENTER
                    && event.getAction() == KeyEvent.ACTION_DOWN;
            if (actionId != EditorInfo.IME_ACTION_GO && !enter) return false;
            go(address.getText().toString());
            return true;
        });
        top.addView(address, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));

        tabCount = button("1", "Varaqlar", v -> showTabs());
        tabCount.setTextSize(15);
        tabCount.setTypeface(Typeface.DEFAULT_BOLD);
        top.addView(tabCount);
        toolbar.addView(top);

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setProgressTintList(android.content.res.ColorStateList.valueOf(ORANGE));
        toolbar.addView(progress, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));
        root.addView(toolbar);

        pages = new FrameLayout(this);
        root.addView(pages, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        LinearLayout bottom = new LinearLayout(this);
        back = button("◀", "Orqaga", v -> { if (page().canGoBack()) page().goBack(); });
        forward = button("▶", "Oldinga", v -> { if (page().canGoForward()) page().goForward(); });
        View[] items = {
                back,
                forward,
                button("⟳", "Yangilash", v -> page().reload()),
                button("＋", "Yangi varaq", v -> newTab(HOME)),
                button("⋮", "Menyu", this::showMenu),
        };
        for (View item : items) {
            bottom.addView(item, new LinearLayout.LayoutParams(0, dp(48), 1));
        }
        root.addView(bottom);
        setContentView(root);

        // Android 15: tizim paneli va klaviatura interfeys ustiga chiqmasin
        if (Build.VERSION.SDK_INT >= 30) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }
    }

    // ───────────────────────── Varaqlar ─────────────────────────

    private WebView page() {
        return tabs.get(current);
    }

    private WebView createWebView() {
        WebView web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setSupportMultipleWindows(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        // "wv" belgisi bo'lsa ayrim saytlar (Google kirish) brauzerni rad etadi
        s.setUserAgentString(s.getUserAgentString().replace("; wv)", ")"));
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        web.addJavascriptInterface(new BlobSaver(), "GlobusSave");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String scheme = String.valueOf(request.getUrl().getScheme()).toLowerCase();
                if (scheme.equals("http") || scheme.equals("https")) return false;
                openExternal(request.getUrl().toString());
                return true;
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                if (!isReload) remember(view.getTitle(), url);
                refresh();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                rename(view.getTitle(), url);
                refresh();
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                int index = tabs.indexOf(view);
                if (index >= 0) {
                    closeTab(index);
                    toast("Sahifa to‘xtab qoldi va yopildi");
                }
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int value) {
                if (!tabs.isEmpty() && view == page()) showProgress(value);
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean dialog, boolean userGesture, android.os.Message result) {
                if (!userGesture) return false;
                WebView child = newTab(null);
                ((WebView.WebViewTransport) result.obj).setWebView(child);
                result.sendToTarget();
                return true;
            }

            @Override
            public void onCloseWindow(WebView window) {
                int index = tabs.indexOf(window);
                if (index >= 0) closeTab(index);
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,
                            params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                    startActivityForResult(intent, PICK_FILE);
                } catch (ActivityNotFoundException e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }

            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreenView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                fullscreenView = view;
                fullscreenCallback = callback;
                view.setBackgroundColor(Color.BLACK);
                ((ViewGroup) getWindow().getDecorView()).addView(view);
                getWindow().getDecorView().setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
            }

            @Override
            public void onHideCustomView() {
                exitFullscreen();
            }
        });

        web.setDownloadListener((url, userAgent, disposition, mime, length) ->
                download(web, url, userAgent, disposition, mime));
        return web;
    }

    private WebView newTab(String url) {
        WebView web = createWebView();
        tabs.add(web);
        select(tabs.size() - 1);
        if (url != null) web.loadUrl(url);
        return web;
    }

    private void select(int index) {
        current = index;
        pages.removeAllViews();
        pages.addView(page());
        address.clearFocus();
        showProgress(page().getProgress() == 0 ? 100 : page().getProgress());
        refresh();
    }

    private void closeTab(int index) {
        WebView web = tabs.remove(index);
        pages.removeView(web);
        web.destroy();
        if (tabs.isEmpty()) {
            newTab(HOME);
            return;
        }
        if (index < current) current--;
        select(Math.min(current, tabs.size() - 1));
    }

    private void showTabs() {
        String[] names = new String[tabs.size()];
        for (int i = 0; i < names.length; i++) {
            String title = tabs.get(i).getTitle();
            names[i] = (i == current ? "● " : "○ ") + (title == null || title.isEmpty() ? "Yangi varaq" : title);
        }
        new AlertDialog.Builder(this)
                .setTitle("Varaqlar")
                .setItems(names, (d, which) -> select(which))
                .setPositiveButton("Yangi varaq", (d, w) -> newTab(HOME))
                .setNegativeButton("Joriyni yopish", (d, w) -> closeTab(current))
                .show();
    }

    private void refresh() {
        if (tabs.isEmpty()) return;
        String url = page().getUrl();
        if (!address.hasFocus()) address.setText(url == null || url.equals(HOME) ? "" : url);
        tabCount.setText("[" + tabs.size() + "]");
        back.setAlpha(page().canGoBack() ? 1f : 0.3f);
        forward.setAlpha(page().canGoForward() ? 1f : 0.3f);
    }

    private void showProgress(int value) {
        progress.setProgress(value);
        progress.setVisibility(value >= 100 ? View.INVISIBLE : View.VISIBLE);
    }

    // ───────────────────────── Manzil ─────────────────────────

    private void go(String text) {
        String url = Address.resolve(text);
        if (url == null) return;
        ((InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE))
                .hideSoftInputFromWindow(address.getWindowToken(), 0);
        address.clearFocus();
        page().loadUrl(url);
    }

    private void openExternal(String url) {
        try {
            Intent intent = url.startsWith("intent:")
                    ? Intent.parseUri(url, Intent.URI_INTENT_SCHEME)
                    : new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            if (url.startsWith("file:") || url.startsWith("content:") || url.startsWith("javascript:")) return;
            // Sahifa ilovalarning yopiq oynalarini ochtira olmasin
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            intent.setComponent(null);
            intent.setSelector(null);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            toast("Bu havolani ochadigan ilova topilmadi");
        }
    }

    // ───────────────────────── Menyu, xatcho'p, tarix ─────────────────────────

    private void showMenu(View anchor) {
        PopupMenu menu = new PopupMenu(this, anchor);
        String[] items = {"Xatcho‘pga qo‘shish", "Xatcho‘plar", "Tarix", "Ulashish",
                "Yuklab olinganlar", "Ma’lumotlarni tozalash"};
        for (int i = 0; i < items.length; i++) menu.getMenu().add(0, i, i, items[i]);
        menu.setOnMenuItemClickListener(item -> {
            switch (item.getItemId()) {
                case 0: addBookmark(); break;
                case 1: showList("bookmarks", "Xatcho‘plar"); break;
                case 2: showList("history", "Tarix"); break;
                case 3: share(); break;
                case 4: openDownloads(); break;
                default: confirmClear();
            }
            return true;
        });
        menu.show();
    }

    private JSONArray load(String key) {
        try {
            return new JSONArray(prefs.getString(key, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    private void save(String key, JSONArray list) {
        prefs.edit().putString(key, list.toString()).apply();
    }

    private static boolean isWeb(String url) {
        return url != null && (url.startsWith("http://") || url.startsWith("https://"));
    }

    private static JSONObject entry(String title, String url) {
        try {
            return new JSONObject().put("t", title == null || title.isEmpty() ? url : title).put("u", url);
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    /** Yangi yozuv boshiga qo'yiladi, takrori o'chiriladi. */
    private void prepend(String key, String title, String url, int limit) {
        JSONArray old = load(key);
        JSONArray list = new JSONArray().put(entry(title, url));
        for (int i = 0; i < old.length() && list.length() < limit; i++) {
            JSONObject o = old.optJSONObject(i);
            if (o != null && !url.equals(o.optString("u"))) list.put(o);
        }
        save(key, list);
    }

    private void remember(String title, String url) {
        if (isWeb(url)) prepend("history", title, url, HISTORY_LIMIT);
    }

    private void rename(String title, String url) {
        JSONArray list = load("history");
        JSONObject first = list.optJSONObject(0);
        if (first != null && url.equals(first.optString("u")) && title != null && !title.isEmpty()) {
            try {
                first.put("t", title);
                save("history", list);
            } catch (JSONException ignored) {
            }
        }
    }

    private void addBookmark() {
        String url = page().getUrl();
        if (!isWeb(url)) {
            toast("Bu sahifani saqlab bo‘lmaydi");
            return;
        }
        prepend("bookmarks", page().getTitle(), url, 500);
        toast("Xatcho‘pga qo‘shildi");
    }

    private void showList(String key, String heading) {
        JSONArray list = load(key);
        if (list.length() == 0) {
            toast(heading + ": hozircha bo‘sh");
            return;
        }
        String[] names = new String[list.length()];
        for (int i = 0; i < names.length; i++) names[i] = list.optJSONObject(i).optString("t");
        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle(heading)
                .setItems(names, (d, which) -> page().loadUrl(list.optJSONObject(which).optString("u")))
                .setPositiveButton("Yopish", null)
                .create();
        dialog.show();
        if (key.equals("bookmarks")) {
            dialog.getListView().setOnItemLongClickListener((parent, view, which, id) -> {
                list.remove(which);
                save(key, list);
                dialog.dismiss();
                toast("Xatcho‘p o‘chirildi");
                return true;
            });
        }
    }

    private void share() {
        String url = page().getUrl();
        if (!isWeb(url)) return;
        Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, url);
        startActivity(Intent.createChooser(send, "Ulashish"));
    }

    private void openDownloads() {
        try {
            startActivity(new Intent(DownloadManager.ACTION_VIEW_DOWNLOADS));
        } catch (ActivityNotFoundException e) {
            toast("Yuklamalar oynasi topilmadi");
        }
    }

    private void confirmClear() {
        new AlertDialog.Builder(this)
                .setMessage("Tarix, kesh va cookie o‘chirilsinmi? Saytlardagi hisoblardan chiqib ketasiz.")
                .setPositiveButton("Tozalash", (d, w) -> {
                    prefs.edit().remove("history").apply();
                    CookieManager.getInstance().removeAllCookies(null);
                    android.webkit.WebStorage.getInstance().deleteAllData();
                    page().clearCache(true);
                    for (WebView web : tabs) web.clearHistory();
                    refresh();
                    toast("Tozalandi");
                })
                .setNegativeButton("Bekor qilish", null)
                .show();
    }

    // ───────────────────────── Yuklab olish ─────────────────────────

    private void download(WebView web, String url, String userAgent, String disposition, String mime) {
        if (url.startsWith("blob:")) {
            // Sahifa ichida yasalgan fayl (masalan CRM Excel eksporti): bir martalik kalit bilan o'qib olamiz
            blobToken = UUID.randomUUID().toString();
            blobMime = mime;
            web.evaluateJavascript("fetch(" + JSONObject.quote(url) + ").then(r=>r.blob()).then(b=>{"
                    + "const f=new FileReader();f.onload=()=>GlobusSave.save(" + JSONObject.quote(blobToken)
                    + ",String(f.result).split(',')[1]||'');f.readAsDataURL(b)})", null);
            return;
        }
        if (url.startsWith("data:")) {
            int comma = url.indexOf(',');
            if (comma > 0 && url.substring(0, comma).endsWith(";base64")) {
                String type = url.substring(5, comma - 7).split(";")[0];
                writeFile(url.substring(comma + 1), type);
            } else {
                toast("Bu faylni yuklab bo‘lmadi");
            }
            return;
        }
        if (!isWeb(url)) return;
        try {
            String name = URLUtil.guessFileName(url, disposition, mime);
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setMimeType(mime);
            request.addRequestHeader("User-Agent", userAgent);
            String cookies = CookieManager.getInstance().getCookie(url);
            if (cookies != null) request.addRequestHeader("Cookie", cookies);
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            if (Build.VERSION.SDK_INT >= 29) {
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
            } else {
                request.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, name);
            }
            ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(request);
            toast("Yuklanmoqda: " + name);
        } catch (Exception e) {
            toast("Yuklab olishda xato");
        }
    }

    private void writeFile(String base64, String mime) {
        String extension = android.webkit.MimeTypeMap.getSingleton().getExtensionFromMimeType(mime);
        String name = "globus-" + System.currentTimeMillis() + "." + (extension == null ? "bin" : extension);
        try {
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, name);
                if (mime != null && !mime.isEmpty()) values.put(MediaStore.Downloads.MIME_TYPE, mime);
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    out.write(bytes);
                }
            } else {
                File folder = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                try (OutputStream out = new FileOutputStream(new File(folder, name))) {
                    out.write(bytes);
                }
            }
            toast("Saqlandi: " + name);
        } catch (Exception e) {
            toast("Faylni saqlab bo‘lmadi");
        }
    }

    private class BlobSaver {
        @JavascriptInterface
        public void save(String token, String base64) {
            runOnUiThread(() -> {
                if (blobToken == null || !blobToken.equals(token)) return;
                blobToken = null;
                writeFile(base64, blobMime);
            });
        }
    }

    // ───────────────────────── Tizim hodisalari ─────────────────────────

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    private void exitFullscreen() {
        if (fullscreenView == null) return;
        ((ViewGroup) getWindow().getDecorView()).removeView(fullscreenView);
        fullscreenView = null;
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        fullscreenCallback.onCustomViewHidden();
        fullscreenCallback = null;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != PICK_FILE || fileCallback == null) return;
        Uri[] result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
        if (resultCode == RESULT_OK && data != null && data.getClipData() != null) {
            result = new Uri[data.getClipData().getItemCount()];
            for (int i = 0; i < result.length; i++) result[i] = data.getClipData().getItemAt(i).getUri();
        }
        fileCallback.onReceiveValue(result);
        fileCallback = null;
    }

    @Override
    public void onBackPressed() {
        if (fullscreenView != null) exitFullscreen();
        else if (page().canGoBack()) page().goBack();
        else if (tabs.size() > 1) closeTab(current);
        else super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        ArrayList<String> urls = new ArrayList<>();
        for (WebView web : tabs) urls.add(web.getUrl() == null ? HOME : web.getUrl());
        out.putStringArrayList("tabs", urls);
        out.putInt("current", current);
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
        for (WebView web : tabs) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        for (WebView web : tabs) web.onResume();
    }

    @Override
    protected void onDestroy() {
        for (WebView web : tabs) web.destroy();
        tabs.clear();
        super.onDestroy();
    }
}
