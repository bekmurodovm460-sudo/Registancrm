package uz.jarvis.os;

import android.app.Activity;
import android.app.AlertDialog;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.Menu;
import android.view.MenuItem;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Button;

/** The centre's web CRM, shown inside Registan OS. */
public class CrmActivity extends Activity {
    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setFitsSystemWindows(true);
        Button change = new Button(this);
        change.setText("CRM manzili");
        change.setOnClickListener(v -> askAddress());
        root.addView(change, new LinearLayout.LayoutParams(-2, -2));
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.setWebViewClient(new WebViewClient());
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(root);

        String address = getSharedPreferences("crm", MODE_PRIVATE).getString("url", null);
        if (address == null) askAddress();
        else web.loadUrl(address);
    }

    private void askAddress() {
        EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setText(getSharedPreferences("crm", MODE_PRIVATE).getString("url", "https://"));
        new AlertDialog.Builder(this)
                .setTitle("CRM manzili")
                .setView(input)
                .setPositiveButton("Saqlash", (d, w) -> {
                    String address = input.getText().toString().trim();
                    Uri uri = Uri.parse(address);
                    if (!"https".equals(uri.getScheme()) || uri.getHost() == null) {
                        askAddress();
                        return;
                    }
                    getSharedPreferences("crm", MODE_PRIVATE).edit().putString("url", address).apply();
                    web.loadUrl(address);
                })
                .setNegativeButton("Bekor", null)
                .show();
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }
}
