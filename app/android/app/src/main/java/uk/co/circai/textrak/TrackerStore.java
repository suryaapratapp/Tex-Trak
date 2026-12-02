package uk.co.circai.textrak;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.io.FileWriter;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/** What the location service needs to remember: settings, plus the points not yet sent. Kept in the app's private storage. */
final class TrackerStore {
    private static final int MAX_POINTS = 5000;
    private final SharedPreferences prefs;
    private final File file;

    TrackerStore(Context c) {
        prefs = c.getSharedPreferences("textrak_tracker", Context.MODE_PRIVATE);
        file = new File(c.getFilesDir(), "track-points.jsonl");
    }

    boolean enabled() { return prefs.getBoolean("enabled", false); }
    String url() { return prefs.getString("url", ""); }
    String anonKey() { return prefs.getString("anon", ""); }
    String device() { return prefs.getString("device", ""); }
    String key() { return prefs.getString("key", ""); }
    String title() { return prefs.getString("title", "Tex-Trak is recording your location"); }
    String text() { return prefs.getString("text", "Your team can see where work is happening. Sign out to stop."); }
    long lastPoint() { return prefs.getLong("lastPoint", 0); }
    long lastSent() { return prefs.getLong("lastSent", 0); }
    String lastError() { return prefs.getString("lastError", ""); }

    void configure(String url, String anon, String device, String key, String title, String text) {
        SharedPreferences.Editor e = prefs.edit().putBoolean("enabled", true).putString("url", url).putString("anon", anon).putString("device", device)
                .putString("title", title).putString("text", text);
        if (key != null && !key.isEmpty()) e.putString("key", key);
        e.apply();
    }

    /** Sign-out: forget everything, including the key and any points not yet sent. */
    synchronized void clear() {
        prefs.edit().clear().apply();
        //noinspection ResultOfMethodCallIgnored
        file.delete();
    }

    void setLastPoint(long t) { prefs.edit().putLong("lastPoint", t).apply(); }
    void setSent(long t) { prefs.edit().putLong("lastSent", t).putString("lastError", "").apply(); }
    void setError(String m) { prefs.edit().putString("lastError", m == null ? "" : m).apply(); }

    synchronized void add(JSONObject p) {
        try (FileWriter w = new FileWriter(file, true)) { w.write(p.toString()); w.write('\n'); } catch (IOException ignored) { }
        if (file.length() > 2_000_000) trim();
    }

    private void trim() {
        List<String> all = lines();
        if (all.size() <= MAX_POINTS) return;
        write(all.subList(all.size() - MAX_POINTS, all.size()));
    }

    private List<String> lines() {
        List<String> out = new ArrayList<>();
        if (!file.exists()) return out;
        try (BufferedReader r = new BufferedReader(new FileReader(file))) { String s; while ((s = r.readLine()) != null) if (!s.isEmpty()) out.add(s); } catch (IOException ignored) { }
        return out;
    }

    private void write(List<String> ls) {
        try (FileWriter w = new FileWriter(file, false)) { for (String s : ls) { w.write(s); w.write('\n'); } } catch (IOException ignored) { }
    }

    synchronized int queued() { return lines().size(); }

    /** The oldest points, up to n. */
    synchronized JSONArray peek(int n) {
        JSONArray a = new JSONArray();
        List<String> ls = lines();
        for (int i = 0; i < Math.min(n, ls.size()); i++) { try { a.put(new JSONObject(ls.get(i))); } catch (JSONException ignored) { } }
        return a;
    }

    /** Removes the first n lines once the server has stored them. */
    synchronized void drop(int n) {
        List<String> ls = lines();
        write(ls.subList(Math.min(n, ls.size()), ls.size()));
    }
}
