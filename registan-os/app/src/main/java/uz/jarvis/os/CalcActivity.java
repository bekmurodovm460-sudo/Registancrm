package uz.jarvis.os;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public class CalcActivity extends Activity {
    private final StringBuilder expression = new StringBuilder();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.BLACK);
        root.setFitsSystemWindows(true);

        TextView screen = new TextView(this);
        screen.setTextColor(Color.WHITE);
        screen.setTextSize(48);
        screen.setGravity(Gravity.END | Gravity.BOTTOM);
        screen.setPadding(32, 32, 32, 32);
        root.addView(screen, new LinearLayout.LayoutParams(-1, 0, 2));

        for (String keys : new String[] {"C ⌫ /", "7 8 9 *", "4 5 6 -", "1 2 3 +", "0 . ="}) {
            LinearLayout row = new LinearLayout(this);
            for (String key : keys.split(" ")) {
                Button button = new Button(this);
                button.setText(key);
                button.setTextSize(26);
                button.setOnClickListener(v -> {
                    if (key.equals("C")) {
                        expression.setLength(0);
                    } else if (key.equals("⌫")) {
                        if (expression.length() > 0) expression.setLength(expression.length() - 1);
                    } else if (key.equals("=")) {
                        if (expression.length() == 0) return;
                        String result = Calc.evaluate(expression.toString());
                        screen.setText(result);
                        expression.setLength(0);
                        if (!result.equals("Xato")) expression.append(result);
                        return;
                    } else {
                        expression.append(key);
                    }
                    screen.setText(expression);
                });
                row.addView(button, new LinearLayout.LayoutParams(0, -1, 1));
            }
            root.addView(row, new LinearLayout.LayoutParams(-1, 0, 1));
        }
        setContentView(root);
    }
}
