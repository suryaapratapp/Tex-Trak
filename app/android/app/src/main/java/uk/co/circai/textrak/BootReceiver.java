package uk.co.circai.textrak;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** After the phone restarts or the app is updated, carry on recording if the person was signed in and had allowed it. */
public class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        try { if (new TrackerStore(c).enabled()) TrackerService.start(c); } catch (Exception ignored) { /* Android may refuse a background start; the app starts it when opened */ }
    }
}
