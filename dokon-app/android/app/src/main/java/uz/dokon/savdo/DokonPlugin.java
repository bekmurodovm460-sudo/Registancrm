package uz.dokon.savdo;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.os.Build;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import java.util.UUID;

/**
 * Do'kon.uz: chek chop etish.
 *  - printHtml: Android chop etish oynasi (printer yoki "PDF sifatida saqlash")
 *  - btDevices / btPrint: Bluetooth (SPP) termal printer, ESC/POS
 */
@CapacitorPlugin(
    name = "Dokon",
    permissions = {
        @Permission(strings = { Manifest.permission.BLUETOOTH_CONNECT }, alias = "bt")
    }
)
public class DokonPlugin extends Plugin {

    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private WebView printView; // GC dan saqlash uchun

    @PluginMethod
    public void printHtml(final PluginCall call) {
        final String html = call.getString("html", "");
        final String name = call.getString("name", "Chek");
        getActivity().runOnUiThread(() -> {
            try {
                printView = new WebView(getActivity());
                printView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        try {
                            PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                            PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(name);
                            pm.print(name, adapter, new PrintAttributes.Builder().build());
                            call.resolve();
                        } catch (Exception e) {
                            call.reject("Chop etib bo'lmadi: " + e.getMessage());
                        }
                    }
                });
                printView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
            } catch (Exception e) {
                call.reject("Chop etib bo'lmadi: " + e.getMessage());
            }
        });
    }

    private boolean needBt() {
        return Build.VERSION.SDK_INT >= 31 && getPermissionState("bt") != PermissionState.GRANTED;
    }

    @PluginMethod
    public void btDevices(PluginCall call) {
        if (needBt()) {
            requestPermissionForAlias("bt", call, "btDevicesCb");
            return;
        }
        listDevices(call);
    }

    @PermissionCallback
    private void btDevicesCb(PluginCall call) {
        if (needBt()) {
            call.reject("Bluetooth uchun ruxsat berilmadi");
            return;
        }
        listDevices(call);
    }

    @SuppressLint("MissingPermission")
    private void listDevices(PluginCall call) {
        try {
            BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
            BluetoothAdapter ad = bm == null ? null : bm.getAdapter();
            if (ad == null) {
                call.reject("Bu qurilmada Bluetooth yo'q");
                return;
            }
            if (!ad.isEnabled()) {
                call.reject("Bluetooth o'chiq. Yoqing va printerni telefon sozlamalarida juftlang (pair).");
                return;
            }
            JSArray arr = new JSArray();
            Set<BluetoothDevice> bonded = ad.getBondedDevices();
            for (BluetoothDevice d : bonded) {
                JSObject o = new JSObject();
                o.put("name", d.getName() == null ? d.getAddress() : d.getName());
                o.put("address", d.getAddress());
                arr.put(o);
            }
            JSObject res = new JSObject();
            res.put("devices", arr);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Bluetooth xatosi: " + e.getMessage());
        }
    }

    @PluginMethod
    public void btPrint(PluginCall call) {
        if (needBt()) {
            requestPermissionForAlias("bt", call, "btPrintCb");
            return;
        }
        doPrint(call);
    }

    @PermissionCallback
    private void btPrintCb(PluginCall call) {
        if (needBt()) {
            call.reject("Bluetooth uchun ruxsat berilmadi");
            return;
        }
        doPrint(call);
    }

    @SuppressLint("MissingPermission")
    private void doPrint(final PluginCall call) {
        final String address = call.getString("address", "");
        final String text = call.getString("text", "");
        final int cols = call.getInt("cols", 32);
        new Thread(() -> {
            BluetoothSocket sock = null;
            try {
                BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
                BluetoothAdapter ad = bm.getAdapter();
                BluetoothDevice dev = ad.getRemoteDevice(address);
                sock = dev.createRfcommSocketToServiceRecord(SPP);
                ad.cancelDiscovery();
                sock.connect();
                OutputStream os = sock.getOutputStream();
                os.write(new byte[] { 0x1B, 0x40 }); // ESC @ : printerni tiklash
                os.write(text.getBytes(StandardCharsets.US_ASCII));
                os.write(new byte[] { '\n', '\n', '\n', '\n' });
                os.write(new byte[] { 0x1D, 0x56, 0x42, 0x00 }); // kesish (bo'lsa)
                os.flush();
                Thread.sleep(600);
                call.resolve();
            } catch (Exception e) {
                call.reject("Printerga yuborib bo'lmadi: " + e.getMessage());
            } finally {
                try { if (sock != null) sock.close(); } catch (Exception ignored) {}
            }
        }).start();
    }
}
