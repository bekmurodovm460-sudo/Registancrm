package uz.jarvis.os;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.WallpaperManager;
import android.content.ComponentName;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.os.BatteryManager;
import android.provider.AlarmClock;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.text.InputType;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Typeface;
import android.text.TextUtils;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.OvershootInterpolator;
import android.view.inputmethod.EditorInfo;
import android.widget.BaseAdapter;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.GridView;
import android.widget.LinearLayout;
import android.widget.TextClock;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.function.Consumer;

public class HomeActivity extends Activity {
    private static final int VOICE = 1;

    private static final class App {
        String name;
        String packageName;
        String activity;
        Drawable icon;
        Runnable launch;
    }

    private final List<App> apps = new ArrayList<>();
    private EditText input;
    private LinearLayout dock;
    private TextToSpeech voice;
    private Kiosk kiosk;
    private Center center;
    private TextView notice;
    private final Handler timer = new Handler(Looper.getMainLooper());
    private boolean unlockedHere;
    private String savedPin = "";
    private GridView grid;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout stage = new FrameLayout(this);
        stage.addView(new Aurora(this), new FrameLayout.LayoutParams(-1, -1));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16), dp(16), dp(16), dp(16));
        root.setFitsSystemWindows(true);

        TextClock date = new TextClock(this);
        date.setFormat12Hour("EEEE, d MMMM");
        date.setFormat24Hour("EEEE, d MMMM");
        date.setTextColor(Color.parseColor("#E8FFFFFF"));
        date.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        date.setLetterSpacing(0.04f);
        date.setGravity(Gravity.CENTER);
        root.addView(date);

        TextClock clock = new TextClock(this);
        clock.setFormat12Hour("HH:mm");
        clock.setFormat24Hour("HH:mm");
        clock.setTextSize(78);
        clock.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
        clock.setTextColor(Color.WHITE);
        clock.setShadowLayer(dp(18), 0, dp(4), 0x40000000);
        clock.setGravity(Gravity.CENTER);
        root.addView(clock);

        TextView tagline = new TextView(this);
        tagline.setText("you belong here!");
        tagline.setTextColor(Color.parseColor("#CCFFFFFF"));
        tagline.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        tagline.setLetterSpacing(0.12f);
        tagline.setTextSize(11);
        tagline.setGravity(Gravity.CENTER);
        tagline.setPadding(0, 0, 0, dp(6));
        root.addView(tagline);

        notice = new TextView(this);
        notice.setTextColor(Color.parseColor("#E8FFFFFF"));
        notice.setBackgroundResource(R.drawable.notice_pill);
        notice.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams noticeParams = new LinearLayout.LayoutParams(-2, -2);
        noticeParams.gravity = Gravity.CENTER_HORIZONTAL;
        noticeParams.bottomMargin = dp(8);
        root.addView(notice, noticeParams);

        grid = new GridView(this);
        grid.setNumColumns(4);
        grid.setVerticalSpacing(dp(20));
        grid.setVerticalScrollBarEnabled(false);
        grid.setOnItemClickListener((parent, view, position, id) -> bounce(view, () -> open(apps.get(position))));
        root.addView(grid, new LinearLayout.LayoutParams(-1, 0, 1));

        input = new EditText(this);
        input.setHint("Qidiruv yoki buyruq");
        input.setSingleLine(true);
        input.setGravity(Gravity.CENTER);
        input.setTextColor(Color.WHITE);
        input.setHintTextColor(Color.parseColor("#B3FFFFFF"));
        input.setBackgroundResource(R.drawable.pill);
        input.setElevation(dp(3));
        input.setImeOptions(EditorInfo.IME_ACTION_GO);
        input.setOnEditorActionListener((v, action, event) -> {
            run(input.getText().toString());
            return true;
        });
        root.addView(input, new LinearLayout.LayoutParams(-2, -2));
        ((LinearLayout.LayoutParams) input.getLayoutParams()).gravity = Gravity.CENTER_HORIZONTAL;

        dock = new LinearLayout(this);
        dock.setBackgroundResource(R.drawable.dock);
        dock.setPadding(dp(10), dp(14), dp(10), dp(14));
        dock.setElevation(dp(6));
        LinearLayout.LayoutParams below = new LinearLayout.LayoutParams(-1, -2);
        below.topMargin = dp(12);
        root.addView(dock, below);

        stage.addView(root, new FrameLayout.LayoutParams(-1, -1));
        setContentView(stage);
        kiosk = new Kiosk(this);
        center = new Center(this);

        voice = new TextToSpeech(this, status -> {
            if (status != TextToSpeech.SUCCESS) return;
            // Turkish reads Latin-script Uzbek tolerably when there is no Uzbek voice.
            for (String tag : new String[] {"uz-UZ", "tr-TR"}) {
                if (voice.setLanguage(Locale.forLanguageTag(tag)) >= TextToSpeech.LANG_AVAILABLE) return;
            }
            voice.setLanguage(Locale.getDefault());
        });
        if (state == null) offerDefaultHome();
    }

    @Override
    protected void onDestroy() {
        voice.shutdown();
        super.onDestroy();
    }

    private void say(String message) {
        toast(message);
        voice.speak(message, TextToSpeech.QUEUE_FLUSH, null, "registan");
    }

    private void lock() {
        if (!kiosk.allowed()) {
            new AlertDialog.Builder(this)
                    .setTitle("Qulf rejimi")
                    .setMessage("Avval kompyuterdan bir marta ruxsat berish kerak:\n\n"
                            + "adb shell dpm set-device-owner uz.jarvis.os/.KioskAdmin")
                    .setPositiveButton("Tushunarli", null)
                    .show();
        } else if (kiosk.enabled()) {
            say("Qulf rejimi allaqachon yoqilgan");
        } else {
            askPin("Yangi PIN (kamida 4 ta raqam). Unutmang!", pin -> {
                if (pin.length() < 4) {
                    say("PIN juda qisqa");
                    return;
                }
                kiosk.setPin(pin);
                kiosk.enable();
                say("Qulf rejimi yoqildi");
            });
        }
    }

    private void unlock() {
        if (!kiosk.enabled()) {
            say("Qulf rejimi yoqilmagan");
            return;
        }
        if (center.enrolled()) {
            // This phone is managed: only the centre's CRM may lift the lock.
            say("Qulfni faqat markaz CRM orqali ochadi");
            return;
        }
        askPin("Chiqish uchun PIN", pin -> {
            if (!kiosk.checkPin(pin)) {
                say("PIN noto'g'ri");
                return;
            }
            kiosk.disable(true);
            say("Qulf rejimi o'chirildi");
            rounds.run();
        });
    }

    private void askPin(String title, Consumer<String> done) {
        EditText pin = new EditText(this);
        pin.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        new AlertDialog.Builder(this)
                .setTitle(title)
                .setView(pin)
                .setPositiveButton("OK", (d, w) -> done.accept(pin.getText().toString()))
                .setNegativeButton("Bekor", null)
                .show();
    }

    private void offerDefaultHome() {
        Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
        ResolveInfo current = getPackageManager().resolveActivity(home, PackageManager.MATCH_DEFAULT_ONLY);
        if (current != null && current.activityInfo.packageName.equals(getPackageName())) return;
        SharedPreferences prefs = getSharedPreferences("setup", MODE_PRIVATE);
        if (prefs.getBoolean("asked", false)) return;
        prefs.edit().putBoolean("asked", true).apply();
        new AlertDialog.Builder(this)
                .setTitle("Registan OS")
                .setMessage("Registan OS'ni asosiy bosh ekran qilasizmi?")
                .setPositiveButton("Ha", (d, w) -> start(new Intent(Settings.ACTION_HOME_SETTINGS)))
                .setNegativeButton("Keyinroq", null)
                .show();
    }

    private void torch(boolean on) {
        CameraManager cameras = getSystemService(CameraManager.class);
        try {
            for (String id : cameras.getCameraIdList()) {
                if (Boolean.TRUE.equals(cameras.getCameraCharacteristics(id)
                        .get(CameraCharacteristics.FLASH_INFO_AVAILABLE))) {
                    cameras.setTorchMode(id, on);
                    say(on ? "Fonar yoqildi" : "Fonar o'chirildi");
                    return;
                }
            }
            say("Fonar topilmadi");
        } catch (CameraAccessException | IllegalArgumentException e) {
            say("Fonarni boshqarib bo'lmadi");
        }
    }

    private void alarm(String time) {
        if (time.isEmpty()) {
            start(new Intent(AlarmClock.ACTION_SHOW_ALARMS));
            return;
        }
        String[] parts = time.split(":");
        // The clock app is shown so the user sees and confirms the alarm.
        start(new Intent(AlarmClock.ACTION_SET_ALARM)
                .putExtra(AlarmClock.EXTRA_HOUR, Integer.parseInt(parts[0]))
                .putExtra(AlarmClock.EXTRA_MINUTES, Integer.parseInt(parts[1])));
    }

    @Override
    protected void onResume() {
        super.onResume();
        loadApps();
        kiosk.resume();
        rounds.run();
    }

    @Override
    protected void onPause() {
        timer.removeCallbacks(rounds);
        super.onPause();
    }

    /** Checks in with the centre every minute while the home screen is showing. */
    private final Runnable rounds = new Runnable() {
        @Override
        public void run() {
            timer.removeCallbacks(this);
            showNotice();
            if (!center.enrolled()) return;
            try {
                JSONArray list = new JSONArray();
                for (App app : installed()) list.put(new JSONObject().put("p", app.packageName).put("n", app.name));
                JSONObject state = new JSONObject()
                        .put("apps", list)
                        .put("locked", kiosk.enabled())
                        .put("unlocked_here", unlockedHere)
                        .put("pin_saved", savedPin)
                        .put("version", "0.6")
                        .put("battery", getSystemService(BatteryManager.class)
                                .getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY));
                center.sync(state, HomeActivity.this::obey);
            } catch (JSONException e) {
                throw new IllegalStateException(e);
            }
            timer.postDelayed(this, 60_000);
        }
    };

    private void showNotice() {
        boolean managed = center.enrolled();
        notice.setText(managed ? "🔒 Bu qurilmani Registan markazi boshqaradi" : "");
        notice.setVisibility(managed ? View.VISIBLE : View.GONE);
    }

    /** A small tap-down feel before an icon opens its app. */
    private void bounce(View view, Runnable then) {
        view.animate().scaleX(0.88f).scaleY(0.88f).setDuration(80).withEndAction(() ->
                view.animate().scaleX(1f).scaleY(1f).setDuration(140)
                        .setInterpolator(new OvershootInterpolator(5f))
                        .withEndAction(then).start()).start();
    }

    private void obey(JSONObject order) {
        unlockedHere = false;
        if (order.optBoolean("removed")) {
            center.forget();
            kiosk.disable(true);
            loadApps();
            showNotice();
            say("Telefon markazdan chiqarildi");
            return;
        }
        String pin = order.isNull("new_pin") ? "" : order.optString("new_pin");
        if (!pin.isEmpty()) {
            kiosk.setPin(pin);
            savedPin = pin;
        }
        center.saveAllowed(order.optJSONArray("allowed_apps"));
        loadApps();
        boolean lock = order.optBoolean("lock");
        if (lock && !kiosk.enabled() && kiosk.allowed() && kiosk.hasPin()) kiosk.enable();
        else if (!lock && kiosk.enabled()) kiosk.disable(false);
        else kiosk.resume();
        if (!order.isNull("message") && center.isNewMessage(order.optInt("message_id"))) {
            new AlertDialog.Builder(this)
                    .setTitle("Markazdan xabar")
                    .setMessage(order.optString("message"))
                    .setPositiveButton("Tushundim", null)
                    .show();
        }
    }

    private void enroll() {
        if (center.enrolled()) {
            say("Telefon allaqachon markazga ulangan");
            return;
        }
        EditText code = new EditText(this);
        code.setHint("Kod");
        new AlertDialog.Builder(this)
                .setTitle("Markazga ulash")
                .setMessage("Ulangach markaz admini batareya, o'rnatilgan ilovalar ro'yxati va oxirgi aloqa vaqtini "
                        + "ko'radi, ilovalarni cheklaydi, telefonni qulflaydi va xabar yuboradi.")
                .setView(code)
                .setPositiveButton("Roziman, ulash", (d, w) -> center.enroll(code.getText().toString().trim(), ok -> {
                    say(ok ? "Telefon ulandi" : "Ulanmadi. Kod yoki internetni tekshiring");
                    if (ok) rounds.run();
                }))
                .setNegativeButton("Bekor", null)
                .show();
    }

    private List<App> installed() {
        PackageManager pm = getPackageManager();
        Intent query = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        List<App> found = new ArrayList<>();
        for (ResolveInfo info : pm.queryIntentActivities(query, 0)) {
            if (info.activityInfo.packageName.equals(getPackageName())) continue;
            App app = new App();
            app.name = info.loadLabel(pm).toString();
            app.packageName = info.activityInfo.packageName;
            app.activity = info.activityInfo.name;
            app.icon = new Rounded(info.loadIcon(pm));
            app.launch = () -> start(new Intent(Intent.ACTION_MAIN)
                    .addCategory(Intent.CATEGORY_LAUNCHER)
                    .setClassName(app.packageName, app.activity)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            found.add(app);
        }
        return found;
    }

    private void loadApps() {
        apps.clear();
        Set<String> permitted = Center.allowedApps(this);
        for (App app : installed()) {
            if (permitted == null || permitted.contains(app.packageName)) apps.add(app);
        }
        apps.sort((a, b) -> a.name.compareToIgnoreCase(b.name));
        apps.add(0, crm());
        apps.add(1, builtIn("Kalkulyator", "=", "#63666E", "#34363B",
                () -> startActivity(new Intent(this, CalcActivity.class))));
        apps.add(2, builtIn("Eslatmalar", "✎", "#E0A528", "#A97615",
                () -> startActivity(new Intent(this, NotesActivity.class))));
        if (!center.enrolled()) {
            apps.add(3, builtIn("Markazga ulash", "⌁", "#3F6B8F", "#254A66", this::enroll));
        }
        grid.setAdapter(new AppAdapter());
        fillDock();
    }

    private App builtIn(String name, String glyph, String from, String to, Runnable launch) {
        App app = new App();
        app.name = name;
        app.icon = new Tile(glyph, Color.parseColor(from), Color.parseColor(to));
        app.launch = launch;
        return app;
    }

    private void fillDock() {
        dock.removeAllViews();
        for (App app : new App[] {
                builtIn("Telefon", "✆", "#2E9E6B", "#1F7350", () -> start(new Intent(Intent.ACTION_DIAL))),
                builtIn("Xabarlar", "✉", "#2E8BC9", "#1C5C86", () -> start(Intent.makeMainSelectorActivity(
                        Intent.ACTION_MAIN, Intent.CATEGORY_APP_MESSAGING))),
                crm(),
                builtIn("Yordamchi", "●", "#8A5CF0", "#5E3BB0", this::listen)}) {
            TextView cell = new TextView(this);
            bind(cell, app);
            cell.setOnClickListener(v -> app.launch.run());
            dock.addView(cell, new LinearLayout.LayoutParams(0, -2, 1));
        }
    }

    private App crm() {
        return builtIn("Registan CRM", "R", "#E2601F", "#B2430F",
                () -> startActivity(new Intent(this, CrmActivity.class)));
    }

    private void bind(TextView cell, App app) {
        app.icon.setBounds(0, 0, dp(58), dp(58));
        cell.setCompoundDrawables(null, app.icon, null, null);
        cell.setCompoundDrawablePadding(dp(4));
        cell.setText(app.name);
        cell.setTextColor(Color.WHITE);
        cell.setTextSize(12);
        cell.setSingleLine(true);
        cell.setEllipsize(TextUtils.TruncateAt.END);
        cell.setGravity(Gravity.CENTER);
    }

    private void listen() {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "uz-UZ")
                .putExtra(RecognizerIntent.EXTRA_PROMPT, "Registan eshitmoqda");
        try {
            startActivityForResult(intent, VOICE);
        } catch (ActivityNotFoundException e) {
            toast("Telefonda ovozni tanish xizmati yo'q");
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request != VOICE || result != RESULT_OK || data == null) return;
        List<String> heard = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
        if (heard != null && !heard.isEmpty()) run(heard.get(0));
    }

    private void run(String text) {
        if (text.trim().isEmpty()) return;
        List<String> names = new ArrayList<>();
        for (App app : apps) names.add(app.name);
        Commands.Command command = Commands.parse(text, names);
        input.setText("");
        switch (command.type) {
            case OPEN_APP:
                say(command.argument + " ochilmoqda");
                open(apps.get(names.indexOf(command.argument)));
                break;
            case DIAL:
                start(new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(command.argument))));
                break;
            case TORCH_ON:
            case TORCH_OFF:
                torch(command.type == Commands.Type.TORCH_ON);
                break;
            case TIME:
                say("Hozir soat " + new SimpleDateFormat("HH:mm", Locale.ROOT).format(new Date()));
                break;
            case BATTERY:
                say("Batareya " + getSystemService(BatteryManager.class)
                        .getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) + " foiz");
                break;
            case CAMERA:
                start(new Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA));
                break;
            case MUSIC:
                start(Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_MUSIC));
                break;
            case ALARM:
                alarm(command.argument);
                break;
            case WALLPAPER:
                start(new Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER)
                        .putExtra(WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT,
                                new ComponentName(this, CoreWallpaper.class)));
                break;
            case ENROLL:
                enroll();
                break;
            case LOCK:
                lock();
                break;
            case UNLOCK:
                unlock();
                break;
            case SETTINGS:
                start(new Intent(Settings.ACTION_SETTINGS));
                break;
            default:
                start(new Intent(Intent.ACTION_VIEW,
                        Uri.parse("https://www.google.com/search?q=" + Uri.encode(command.argument))));
        }
    }

    private void open(App app) {
        app.launch.run();
    }

    private void start(Intent intent) {
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException | SecurityException e) {
            toast("Ochib bo'lmadi");
        }
    }

    private void toast(String message) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private final class AppAdapter extends BaseAdapter {
        @Override public int getCount() { return apps.size(); }
        @Override public Object getItem(int position) { return apps.get(position); }
        @Override public long getItemId(int position) { return position; }

        @Override
        public View getView(int position, View reused, ViewGroup parent) {
            TextView cell = reused != null ? (TextView) reused : new TextView(HomeActivity.this);
            bind(cell, apps.get(position));
            return cell;
        }
    }
}
