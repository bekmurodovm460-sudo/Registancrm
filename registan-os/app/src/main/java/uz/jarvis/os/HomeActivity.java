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
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.widget.BaseAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.GridView;
import android.widget.LinearLayout;
import android.widget.TextClock;
import android.widget.TextView;
import android.widget.Toast;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.function.Consumer;

public class HomeActivity extends Activity {
    private static final int VOICE = 1;
    private static final int ACCENT = Color.WHITE;

    private static final class App {
        String name;
        String packageName;
        String activity;
        Drawable icon;
    }

    private final List<App> apps = new ArrayList<>();
    private final List<App> favourites = new ArrayList<>();
    private EditText input;
    private OrbitView orbit;
    private TextToSpeech voice;
    private Kiosk kiosk;
    private GridView grid;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundResource(R.drawable.brand_background);
        root.setPadding(dp(16), dp(16), dp(16), dp(16));
        root.setFitsSystemWindows(true);

        TextClock clock = new TextClock(this);
        clock.setFormat12Hour("HH:mm");
        clock.setFormat24Hour("HH:mm");
        clock.setTextSize(64);
        clock.setTextColor(ACCENT);
        clock.setGravity(Gravity.CENTER);
        root.addView(clock);

        TextView title = new TextView(this);
        title.setText("REGISTAN OS");
        title.setLetterSpacing(0.35f);
        title.setTextColor(Color.WHITE);
        title.setGravity(Gravity.CENTER);
        root.addView(title);

        TextView tagline = new TextView(this);
        tagline.setText("you belong here!");
        tagline.setTextColor(Color.parseColor("#D9FFFFFF"));
        tagline.setGravity(Gravity.CENTER);
        root.addView(tagline);

        LinearLayout bar = new LinearLayout(this);
        input = new EditText(this);
        input.setHint("Buyruq yozing: telegram och");
        input.setSingleLine(true);
        input.setTextColor(Color.WHITE);
        input.setHintTextColor(Color.parseColor("#B3FFFFFF"));
        input.setBackgroundResource(R.drawable.pill);
        input.setImeOptions(EditorInfo.IME_ACTION_GO);
        input.setOnEditorActionListener((v, action, event) -> {
            run(input.getText().toString());
            return true;
        });
        bar.addView(input, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        Button all = new Button(this);
        all.setText("Ilovalar");
        all.setAllCaps(false);
        all.setTextColor(Color.WHITE);
        all.setBackgroundResource(R.drawable.pill);
        all.setOnClickListener(v -> toggle());
        bar.addView(all);

        orbit = new OrbitView(this, new OrbitView.Listener() {
            @Override public void onCore() { listen(); }
            @Override public void onSatellite(int index) { open(favourites.get(index)); }
        });
        root.addView(orbit, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        grid = new GridView(this);
        grid.setNumColumns(4);
        grid.setVerticalSpacing(dp(16));
        grid.setOnItemClickListener((parent, view, position, id) -> open(apps.get(position)));
        grid.setVisibility(View.GONE);
        root.addView(grid, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        root.addView(bar);

        setContentView(root);
        kiosk = new Kiosk(this);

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
                kiosk.enable(pin);
                say("Qulf rejimi yoqildi");
            });
        }
    }

    private void unlock() {
        if (!kiosk.enabled()) {
            say("Qulf rejimi yoqilmagan");
            return;
        }
        askPin("Chiqish uchun PIN", pin -> say(kiosk.disable(pin) ? "Qulf rejimi o'chirildi" : "PIN noto'g'ri"));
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
    }

    private void loadApps() {
        PackageManager pm = getPackageManager();
        Intent query = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        apps.clear();
        for (ResolveInfo info : pm.queryIntentActivities(query, 0)) {
            if (info.activityInfo.packageName.equals(getPackageName())) continue;
            App app = new App();
            app.name = info.loadLabel(pm).toString();
            app.packageName = info.activityInfo.packageName;
            app.activity = info.activityInfo.name;
            app.icon = info.loadIcon(pm);
            apps.add(app);
        }
        apps.sort((a, b) -> a.name.compareToIgnoreCase(b.name));
        grid.setAdapter(new AppAdapter());
        showFavourites();
    }

    /** The six most opened apps circle the core. */
    private void showFavourites() {
        SharedPreferences used = getSharedPreferences("used", MODE_PRIVATE);
        List<App> sorted = new ArrayList<>(apps);
        sorted.sort((a, b) -> used.getInt(b.packageName, 0) - used.getInt(a.packageName, 0));
        favourites.clear();
        favourites.addAll(sorted.subList(0, Math.min(6, sorted.size())));
        List<Drawable> icons = new ArrayList<>();
        for (App app : favourites) icons.add(app.icon.getConstantState().newDrawable().mutate());
        orbit.setSatellites(icons);
    }

    private void toggle() {
        boolean showGrid = grid.getVisibility() != View.VISIBLE;
        grid.setVisibility(showGrid ? View.VISIBLE : View.GONE);
        orbit.setVisibility(showGrid ? View.GONE : View.VISIBLE);
    }

    @Override
    public void onBackPressed() {
        if (grid.getVisibility() == View.VISIBLE) toggle();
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
        SharedPreferences used = getSharedPreferences("used", MODE_PRIVATE);
        used.edit().putInt(app.packageName, used.getInt(app.packageName, 0) + 1).apply();
        start(new Intent(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_LAUNCHER)
                .setClassName(app.packageName, app.activity)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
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
            App app = apps.get(position);
            app.icon.setBounds(0, 0, dp(52), dp(52));
            cell.setCompoundDrawables(null, app.icon, null, null);
            cell.setText(app.name);
            cell.setTextColor(Color.WHITE);
            cell.setTextSize(12);
            cell.setSingleLine(true);
            cell.setGravity(Gravity.CENTER);
            return cell;
        }
    }
}
