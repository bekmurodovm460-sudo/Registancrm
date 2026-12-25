package uz.ilovamarket.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;

/** PackageInstaller natijasi: tasdiq oynasi, muvaffaqiyat yoki xato. */
public class InstallReceiver extends BroadcastReceiver {
    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context ctx, Intent intent) {
        String id = intent.getStringExtra("id");
        if (id == null) id = "";
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, -999);
        switch (status) {
            case PackageInstaller.STATUS_PENDING_USER_ACTION: {
                Intent confirm = Build.VERSION.SDK_INT >= 33
                        ? intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class)
                        : intent.getParcelableExtra(Intent.EXTRA_INTENT);
                if (confirm != null) {
                    confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    try { ctx.startActivity(confirm); } catch (Exception ignored) { }
                }
                MainActivity.emit(id, "confirm", 100);
                break;
            }
            case PackageInstaller.STATUS_SUCCESS:
                MainActivity.emit(id, "done", 100);
                break;
            case PackageInstaller.STATUS_FAILURE_ABORTED:
                MainActivity.emit(id, "cancel", 0);
                break;
            case PackageInstaller.STATUS_FAILURE_CONFLICT:
                MainActivity.emit(id, "conflict", 0);
                break;
            default:
                String msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
                MainActivity.emit(id, "error:" + status + (msg != null ? " " + msg : ""), 0);
        }
    }
}
