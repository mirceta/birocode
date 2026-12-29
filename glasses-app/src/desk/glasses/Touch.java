package desk.glasses;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.content.Intent;
import android.graphics.Path;
import android.view.accessibility.AccessibilityEvent;

/**
 * The Mouse's second way onto the glasses, for after a phone restart: Android's accessibility service may send taps and
 * swipes to another screen, and it stays switched on across restarts (the debugging door the pointer helper uses does
 * not). It only sends gestures; it reads no screen content and listens to no events.
 */
public class Touch extends AccessibilityService {
    static volatile Touch on;
    @Override protected void onServiceConnected() { on = this; android.util.Log.i("GlassesDesk", "touch service connected"); }
    @Override public boolean onUnbind(Intent i) { on = null; return super.onUnbind(i); }
    @Override public void onDestroy() { on = null; super.onDestroy(); }
    @Override public void onAccessibilityEvent(AccessibilityEvent e) { }
    @Override public void onInterrupt() { }

    /** One finger stroke on a display: a point held for `ms` (tap, long press) or a line drawn in `ms` (drag, scroll). */
    boolean stroke(int display, float x1, float y1, float x2, float y2, long ms) {
        try {
            Path p = new Path(); p.moveTo(x1, y1); if (x1 != x2 || y1 != y2) p.lineTo(x2, y2);
            GestureDescription.Builder b = new GestureDescription.Builder(); b.setDisplayId(display);
            b.addStroke(new GestureDescription.StrokeDescription(p, 0, Math.max(1, ms)));
            return dispatchGesture(b.build(), null, null);
        } catch (Throwable e) { android.util.Log.e("GlassesDesk", "gesture", e); return false; }
    }
}
