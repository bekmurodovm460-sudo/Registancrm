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
        return prefs.getBoolean("on", false);
    }

    void setPin(String pin) {
        prefs.edit().putString("pin", pin).commit();
    }

    boolean hasPin() {
        return prefs.contains("pin");
    }

    boolean checkPin(String pin) {
        return pin.equals(prefs.getString("pin", null));
    }

    void enable() {
        prefs.edit().putBoolean("on", true).commit();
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
        Set<String> permitted = Center.allowedApps(activity);
        if (permitted != null) {
            permitted.add(activity.getPackageName());
            packages.retainAll(permitted);
        }
        String dialer = activity.getSystemService(TelecomManager.class).getDefaultDialerPackage();
        if (dialer != null) packages.add(dialer);
        policy.setLockTaskPackages(admin, packages.toArray(new String[0]));
        if (Build.VERSION.SDK_INT >= 28) {
            // No Home button (it could reveal another launcher) and no notification shade
            // (some phones put an app switcher or settings shortcut in it). Only the status
            // bar clock/battery, the lock screen and the power menu stay reachable, so the
            // phone can still be locked, restarted or turned off.
            policy.setLockTaskFeatures(admin, DevicePolicyManager.LOCK_TASK_FEATURE_SYSTEM_INFO
                    | DevicePolicyManager.LOCK_TASK_FEATURE_KEYGUARD
                    | DevicePolicyManager.LOCK_TASK_FEATURE_GLOBAL_ACTIONS);
        }
        ActivityManager manager = activity.getSystemService(ActivityManager.class);
        if (manager.getLockTaskModeState() == ActivityManager.LOCK_TASK_MODE_NONE) {
            activity.startLockTask();
        }
    }

    /** Unlocks. Giving up device owner lets the app be uninstalled; managed phones keep it. */
    @SuppressWarnings("deprecation")
    void disable(boolean releaseOwner) {
        prefs.edit().putBoolean("on", false).commit();
        if (!allowed()) return;
        ActivityManager manager = activity.getSystemService(ActivityManager.class);
        if (manager.getLockTaskModeState() != ActivityManager.LOCK_TASK_MODE_NONE) {
            activity.stopLockTask();
        }
        policy.clearPackagePersistentPreferredActivities(admin, activity.getPackageName());
        if (releaseOwner) policy.clearDeviceOwnerApp(activity.getPackageName());
    }
}
