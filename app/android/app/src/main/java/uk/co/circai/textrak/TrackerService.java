package uk.co.circai.textrak;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.os.BatteryManager;
import android.os.Build;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Records this phone's location and sends it to Tex-Trak. It is a foreground service, so Android keeps it running with the
 * screen off and after the app is swiped away. It saves points on the phone first and sends them itself (no web page needed),
 * so nothing is lost when there is no signal. It starts again by itself if Android stops it, and after the phone restarts.
 */
public class TrackerService extends Service {
    static final String CHANNEL = "textrak_tracking";
    private static final int NOTE_ID = 4711;
    private static final long INTERVAL_MS = 20_000;
    private static final long HEARTBEAT_MS = 120_000;
    private static volatile boolean running = false;

    private FusedLocationProviderClient client;
    private TrackerStore store;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private long lastKept = 0; private double lastLat = 999, lastLng = 999; private long lastTry = 0;

    static boolean isRunning() { return running; }

    static void start(Context c) {
        Intent i = new Intent(c, TrackerService.class);
        if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
    }

    static void stop(Context c) { c.stopService(new Intent(c, TrackerService.class)); }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        store = new TrackerStore(this);
        if (!store.enabled()) { stopSelf(); return START_NOT_STICKY; }
        startForegroundNow();
        if (!hasLocation()) { store.setError("Location permission is off."); return START_STICKY; }
        listen();
        running = true;
        return START_STICKY;
    }

    private boolean hasLocation() { return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED; }

    private void startForegroundNow() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Location recording", NotificationManager.IMPORTANCE_LOW);
            ch.setSound(null, null); ch.enableVibration(false); ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pi = open == null ? null : PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        b.setContentTitle(store.title()).setContentText(store.text()).setSmallIcon(getApplicationInfo().icon).setOngoing(true).setWhen(System.currentTimeMillis());
        if (pi != null) b.setContentIntent(pi);
        Notification n = b.build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION); else startForeground(NOTE_ID, n);
    }

    @SuppressWarnings("MissingPermission")
    private void listen() {
        if (client == null) client = LocationServices.getFusedLocationProviderClient(this);
        client.removeLocationUpdates(callback);
        LocationRequest req = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, INTERVAL_MS).setMinUpdateIntervalMillis(10_000).setMinUpdateDistanceMeters(0f).setWaitForAccurateLocation(false).build();
        try { client.requestLocationUpdates(req, callback, Looper.getMainLooper()); store.setError(""); } catch (SecurityException e) { store.setError("Location permission is off."); }
    }

    private final LocationCallback callback = new LocationCallback() {
        @Override public void onLocationResult(LocationResult r) { for (Location l : r.getLocations()) keep(l); send(); }
    };

    /** Saves a point. A phone that has not moved is recorded only every two minutes, so the list shows it is still there. */
    private void keep(Location l) {
        long now = System.currentTimeMillis();
        float[] d = new float[1];
        if (lastLat < 900) Location.distanceBetween(lastLat, lastLng, l.getLatitude(), l.getLongitude(), d);
        boolean moved = lastLat > 900 || d[0] > Math.max(15f, l.getAccuracy());
        if (!moved && now - lastKept < HEARTBEAT_MS) return;
        if (now - lastKept < 8_000) return;
        lastKept = now; lastLat = l.getLatitude(); lastLng = l.getLongitude();
        try {
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US); f.setTimeZone(TimeZone.getTimeZone("UTC"));
            JSONObject p = new JSONObject();
            p.put("ts", f.format(new Date(l.getTime() > 0 ? l.getTime() : now)));
            p.put("lat", l.getLatitude()); p.put("lng", l.getLongitude());
            p.put("speed", Math.round((l.hasSpeed() ? l.getSpeed() : 0) * 3.6 * 10) / 10.0);
            p.put("heading", l.hasBearing() ? l.getBearing() : 0);
            if (l.hasAltitude()) p.put("alt", l.getAltitude());
            p.put("acc", Math.round(l.hasAccuracy() ? l.getAccuracy() : 0));
            int bat = battery(); if (bat >= 0) p.put("battery", bat);
            store.add(p); store.setLastPoint(now);
        } catch (Exception ignored) { }
    }

    private int battery() {
        try { BatteryManager bm = (BatteryManager) getSystemService(Context.BATTERY_SERVICE); int v = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY); return v > 0 ? v : -1; } catch (Exception e) { return -1; }
    }

    private boolean online() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
            return nc != null && nc.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception e) { return false; }
    }

    private void send() {
        long now = System.currentTimeMillis();
        if (now - lastTry < 25_000 || !online() || store.key().isEmpty()) return;
        lastTry = now;
        io.execute(() -> {
            PowerManager.WakeLock wl = ((PowerManager) getSystemService(Context.POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "textrak:send");
            wl.acquire(40_000);
            try {
                while (true) {
                    JSONArray batch = store.peek(200);
                    if (batch.length() == 0) break;
                    int code = post(batch);
                    if (code == 200) { store.drop(batch.length()); store.setSent(System.currentTimeMillis()); if (batch.length() < 200) break; }
                    else {
                        // 4xx means this phone's key is no longer accepted (signed out elsewhere, switched off). Keep the points and say why.
                        store.setError(code >= 400 && code < 500 ? "Not allowed by the server. Open Tex-Trak and sign in again." : "Could not reach the server.");
                        break;
                    }
                }
            } catch (Exception e) { store.setError("Could not reach the server."); }
            finally { if (wl.isHeld()) wl.release(); }
        });
    }

    private int post(JSONArray points) throws Exception {
        URL u = new URL(store.url() + "/rest/v1/rpc/phone_report_key");
        HttpURLConnection c = (HttpURLConnection) u.openConnection();
        try {
            c.setRequestMethod("POST"); c.setConnectTimeout(15_000); c.setReadTimeout(20_000); c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json"); c.setRequestProperty("apikey", store.anonKey()); c.setRequestProperty("Authorization", "Bearer " + store.anonKey());
            JSONObject body = new JSONObject(); body.put("p_device", store.device()); body.put("p_key", store.key()); body.put("p_points", points);
            try (OutputStream os = c.getOutputStream()) { os.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            return c.getResponseCode();
        } finally { c.disconnect(); }
    }

    @Override public void onDestroy() {
        running = false;
        if (client != null) client.removeLocationUpdates(callback);
        io.shutdown();
        super.onDestroy();
    }
}
