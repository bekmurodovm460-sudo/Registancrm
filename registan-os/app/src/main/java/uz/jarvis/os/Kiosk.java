package uz.jarvis.os;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ResolveInfo;
import android.os.Build;
import android.telecom.TelecomManager;

import java.util.HashSet;
import java.util.Set;

/** Keeps the phone inside Registan OS until the owner's PIN is entered. */
final class Kiosk {
    private final Activity activity;
    private final DevicePolicyManager policy;
    private final ComponentName admin;
    private final SharedPreferences prefs;

    Kiosk(Activity activity) {
        this.activity = activity;
        policy = activity.getSystemService(DevicePolicyManager.class);
        admin = new ComponentName(activity, KioskAdmin.class);
        prefs = activity.getSharedPreferences("kiosk", Context.MODE_PRIVATE);
    }

    boolean allowed() {
        return policy.isDeviceOwnerApp(activity.getPackageName());
    }

    boolean enabled() {
        return prefs.contains("pin");
    }

    void enable(String pin) {
        prefs.edit().putString("pin", pin).commit();
        IntentFilter home = new IntentFilter(Intent.ACTION_MAIN);
        home.addCategory(Intent.CATEGORY_HOME);
        home.addCategory(Intent.CATEGORY_DEFAULT);
        policy.addPersistentPreferredActivity(admin, home, new ComponentName(activity, HomeActivity.class));
        resume();
    }

    /** Re-applies the lock; also picks up apps installed since last time. */
    void resume() {
        if (!enabled() || !allowed()) return;
        Set<String> packages = new HashSet<>();
        packages.add(activity.getPackageName());
        Intent launchable = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        for (ResolveInfo info : activity.getPackageManager().queryIntentActivities(launchable, 0)) {
            packages.add(info.activityInfo.packageName);
        }
        String dialer = activity.getSystemService(TelecomManager.class).getDefaultDialerPackage();
        if (dialer != null) packages.add(dialer);
        policy.setLockTaskPackages(admin, packages.toArray(new String[0]));
        if (Build.VERSION.SDK_INT >= 28) {
            // Keep the lock screen, power menu, status bar and Home button usable.
            policy.setLockTaskFeatures(admin, DevicePolicyManager.LOCK_TASK_FEATURE_HOME
                    | DevicePolicyManager.LOCK_TASK_FEATURE_NOTIFICATIONS
                    | DevicePolicyManager.LOCK_TASK_FEATURE_SYSTEM_INFO
                    | DevicePolicyManager.LOCK_TASK_FEATURE_KEYGUARD
                    | DevicePolicyManager.LOCK_TASK_FEATURE_GLOBAL_ACTIONS);
        }
        ActivityManager manager = activity.getSystemService(ActivityManager.class);
        if (manager.getLockTaskModeState() == ActivityManager.LOCK_TASK_MODE_NONE) {
            activity.startLockTask();
        }
    }

    /** Unlocks and gives up device owner, so the app can be uninstalled again. */
    @SuppressWarnings("deprecation")
    boolean disable(String pin) {
        if (!pin.equals(prefs.getString("pin", null))) return false;
        prefs.edit().clear().commit();
        if (allowed()) {
            ActivityManager manager = activity.getSystemService(ActivityManager.class);
            if (manager.getLockTaskModeState() != ActivityManager.LOCK_TASK_MODE_NONE) {
                activity.stopLockTask();
            }
            policy.clearPackagePersistentPreferredActivities(admin, activity.getPackageName());
            policy.clearDeviceOwnerApp(activity.getPackageName());
        }
        return true;
    }
}
