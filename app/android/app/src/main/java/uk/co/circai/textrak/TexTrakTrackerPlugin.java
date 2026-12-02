package uk.co.circai.textrak;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
        name = "TexTrakTracker",
        permissions = {
                @Permission(strings = {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, alias = "location"),
                @Permission(strings = {Manifest.permission.ACCESS_BACKGROUND_LOCATION}, alias = "background"),
                @Permission(strings = {Manifest.permission.POST_NOTIFICATIONS}, alias = "notifications")
        })
public class TexTrakTrackerPlugin extends Plugin {

    private boolean granted(String alias) {
        if (alias.equals("background") && Build.VERSION.SDK_INT < 29) return getPermissionState("location") == PermissionState.GRANTED;
        if (alias.equals("notifications") && Build.VERSION.SDK_INT < 33) return true;
        return getPermissionState(alias) == PermissionState.GRANTED;
    }

    private boolean batteryFree() {
        try { return ((PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE)).isIgnoringBatteryOptimizations(getContext().getPackageName()); } catch (Exception e) { return false; }
    }

    private JSObject state() {
        TrackerStore s = new TrackerStore(getContext());
        JSObject o = new JSObject();
        o.put("location", granted("location")); o.put("background", granted("background")); o.put("notifications", granted("notifications")); o.put("battery", batteryFree());
        o.put("running", TrackerService.isRunning()); o.put("queued", s.queued()); o.put("lastPoint", s.lastPoint()); o.put("lastSent", s.lastSent()); o.put("error", s.lastError());
        o.put("hasKey", !s.key().isEmpty()); o.put("device", s.device());
        return o;
    }

    @PluginMethod public void status(PluginCall call) { call.resolve(state()); }

    /** Step 1: ordinary location and notification permission (the "while using the app" level). */
    @PluginMethod public void requestPermissions(PluginCall call) {
        if (!granted("location")) requestPermissionForAlias("location", call, "afterLocation");
        else afterLocation(call);
    }

    @PermissionCallback private void afterLocation(PluginCall call) {
        if (!granted("notifications")) requestPermissionForAlias("notifications", call, "afterNotifications");
        else call.resolve(state());
    }

    @PermissionCallback private void afterNotifications(PluginCall call) { call.resolve(state()); }

    /** Step 2: "Allow all the time". On Android 11 and later this opens the phone's settings page for the app. */
    @PluginMethod public void requestBackground(PluginCall call) {
        if (!granted("location")) { call.reject("Allow location first.", "NO_LOCATION"); return; }
        if (granted("background")) { call.resolve(state()); return; }
        if (Build.VERSION.SDK_INT >= 30) { openAppSettings(); call.resolve(state()); return; }
        requestPermissionForAlias("background", call, "afterBackground");
    }

    @PermissionCallback private void afterBackground(PluginCall call) { call.resolve(state()); }

    /** Step 3: ask Android not to put the app to sleep. */
    @PluginMethod public void requestBatteryFree(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception e) { openAppSettings(); }
        call.resolve(state());
    }

    @PluginMethod public void openSettings(PluginCall call) { openAppSettings(); call.resolve(); }

    private void openAppSettings() {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null)); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
    }

    @PluginMethod public void start(PluginCall call) {
        String url = call.getString("url", ""), anon = call.getString("anonKey", ""), device = call.getString("device", "");
        if (url.isEmpty() || anon.isEmpty() || device.isEmpty()) { call.reject("Missing details."); return; }
        new TrackerStore(getContext()).configure(url, anon, device, call.getString("key", ""), call.getString("title", "Tex-Trak is recording your location"), call.getString("text", "Your team can see where work is happening. Sign out to stop."));
        try { ContextCompat.startForegroundService(getContext(), new Intent(getContext(), TrackerService.class)); } catch (Exception e) { call.reject("Could not start recording."); return; }
        call.resolve(state());
    }

    @PluginMethod public void stop(PluginCall call) {
        TrackerService.stop(getContext());
        new TrackerStore(getContext()).clear();
        call.resolve();
    }
}
