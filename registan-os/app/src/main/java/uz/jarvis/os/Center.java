package uz.jarvis.os;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Scanner;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

/** Talks to the centre's server once the phone has been enrolled with a one-time code. */
final class Center {
    private static final String URL_SYNC = "https://bbnakgvgoydahagiwltn.supabase.co/functions/v1/device-sync";

    private final SharedPreferences prefs;
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());

    Center(Context context) {
        prefs = context.getSharedPreferences("center", Context.MODE_PRIVATE);
    }

    boolean enrolled() {
        return prefs.contains("token");
    }

    /** Package names the centre allows, or null when everything is allowed. */
    static Set<String> allowedApps(Context context) {
        String json = context.getSharedPreferences("center", Context.MODE_PRIVATE).getString("allowed", null);
        if (json == null) return null;
        try {
            JSONArray array = new JSONArray(json);
            Set<String> result = new HashSet<>();
            for (int i = 0; i < array.length(); i++) result.add(array.getString(i));
            return result;
        } catch (JSONException e) {
            return null;
        }
    }

    void saveAllowed(JSONArray allowed) {
        if (allowed == null) prefs.edit().remove("allowed").apply();
        else prefs.edit().putString("allowed", allowed.toString()).apply();
    }

    boolean isNewMessage(int id) {
        if (id <= prefs.getInt("message", 0)) return false;
        prefs.edit().putInt("message", id).apply();
        return true;
    }

    void enroll(String code, Consumer<Boolean> done) {
        network.execute(() -> {
            JSONObject answer = null;
            try {
                answer = post(new JSONObject().put("action", "enroll").put("code", code));
            } catch (IOException | JSONException e) {
                // reported to the user below
            }
            String token = answer == null ? "" : answer.optString("token");
            if (!token.isEmpty()) prefs.edit().putString("token", token).commit();
            main.post(() -> done.accept(!token.isEmpty()));
        });
    }

    /** Sends the phone's state and hands the centre's settings to the callback. Failures change nothing. */
    void sync(JSONObject state, Consumer<JSONObject> done) {
        if (!enrolled()) return;
        network.execute(() -> {
            try {
                state.put("action", "sync").put("token", prefs.getString("token", ""));
                JSONObject answer = post(state);
                if (answer != null) main.post(() -> done.accept(answer));
            } catch (IOException | JSONException e) {
                // offline: try again on the next round
            }
        });
    }

    void forget() {
        prefs.edit().clear().commit();
    }

    private static JSONObject post(JSONObject body) throws IOException, JSONException {
        HttpURLConnection connection = (HttpURLConnection) new URL(URL_SYNC).openConnection();
        try {
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(15000);
            connection.setRequestMethod("POST");
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setDoOutput(true);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            if (connection.getResponseCode() != 200) return null;
            try (InputStream in = connection.getInputStream();
                 Scanner scanner = new Scanner(in, "UTF-8").useDelimiter("\\A")) {
                return new JSONObject(scanner.hasNext() ? scanner.next() : "{}");
            }
        } finally {
            connection.disconnect();
        }
    }
}
