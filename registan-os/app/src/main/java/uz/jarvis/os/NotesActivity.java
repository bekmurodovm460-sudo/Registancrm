package uz.jarvis.os;

import android.app.Activity;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.EditText;

public class NotesActivity extends Activity {
    private EditText text;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        text = new EditText(this);
        text.setGravity(Gravity.TOP);
        text.setHint("Eslatma yozing");
        text.setFitsSystemWindows(true);
        text.setPadding(32, 32, 32, 32);
        text.setText(getSharedPreferences("notes", MODE_PRIVATE).getString("text", ""));
        setContentView(text);
    }

    @Override
    protected void onPause() {
        super.onPause();
        getSharedPreferences("notes", MODE_PRIVATE).edit().putString("text", text.getText().toString()).apply();
    }
}
