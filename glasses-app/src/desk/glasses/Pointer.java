package desk.glasses;

import android.os.SystemClock;
import android.view.InputDevice;
import android.view.InputEvent;
import android.view.MotionEvent;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.lang.reflect.Method;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;

/**
 * The mouse for one-screen mode. Runs outside the app (app_process, the shell's rights) because only the shell may put
 * input events on another display. The app's trackpad sends one line per event over a loopback socket:
 *   h x y        the pointer moved (hover)
 *   c x y        left click          r x y   right click
 *   d x y / m x y / u x y            button down, drag, button up
 *   s x y n      wheel, n notches (+ = up)
 * The pointer's picture is drawn by the app itself (an overlay on the glasses): injected events have no system cursor.
 */
public final class Pointer {
    static Object im; static Method inject, setDisplayId, setActionButton; static int display; static long downTime;

    static void send(int action, float x, float y, int buttons, int actionButton, float wheel) throws Exception {
        MotionEvent.PointerProperties[] pp = { new MotionEvent.PointerProperties() }; pp[0].id = 0; pp[0].toolType = MotionEvent.TOOL_TYPE_MOUSE;
        MotionEvent.PointerCoords[] pc = { new MotionEvent.PointerCoords() }; pc[0].x = x; pc[0].y = y; pc[0].pressure = buttons != 0 ? 1f : 0f; pc[0].size = 1f;
        if (wheel != 0) pc[0].setAxisValue(MotionEvent.AXIS_VSCROLL, wheel);
        long now = SystemClock.uptimeMillis();
        MotionEvent e = MotionEvent.obtain(downTime == 0 ? now : downTime, now, action, 1, pp, pc, 0, buttons, 1f, 1f, 0, 0, InputDevice.SOURCE_MOUSE, 0);
        if (actionButton != 0) setActionButton.invoke(e, actionButton);
        setDisplayId.invoke(e, display);
        inject.invoke(im, e, 0);
        e.recycle();
    }
    static void press(float x, float y, int b) throws Exception { downTime = SystemClock.uptimeMillis(); send(MotionEvent.ACTION_DOWN, x, y, b, 0, 0); send(MotionEvent.ACTION_BUTTON_PRESS, x, y, b, b, 0); }
    static void release(float x, float y, int b) throws Exception { send(MotionEvent.ACTION_BUTTON_RELEASE, x, y, 0, b, 0); send(MotionEvent.ACTION_UP, x, y, 0, 0, 0); downTime = 0; }

    public static void main(String[] a) throws Exception {
        display = Integer.parseInt(a[0]); int port = a.length > 1 ? Integer.parseInt(a[1]) : 5557;
        Class<?> c; try { c = Class.forName("android.hardware.input.InputManagerGlobal"); } catch (ClassNotFoundException e) { c = Class.forName("android.hardware.input.InputManager"); }
        im = c.getDeclaredMethod("getInstance").invoke(null);
        inject = im.getClass().getMethod("injectInputEvent", InputEvent.class, int.class);
        setDisplayId = InputEvent.class.getMethod("setDisplayId", int.class);
        setActionButton = MotionEvent.class.getMethod("setActionButton", int.class);
        ServerSocket ss = new ServerSocket(port, 2, InetAddress.getByName("127.0.0.1"));
        System.out.println("ready on display " + display); System.out.flush();
        for (;;) {
            try (Socket s = ss.accept()) {
                s.setTcpNoDelay(true);
                BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream()));
                for (String l; (l = in.readLine()) != null; ) {
                    String[] p = l.trim().split(" "); if (p.length < 3) continue;
                    float x = Float.parseFloat(p[1]), y = Float.parseFloat(p[2]);
                    try {
                        switch (p[0]) {
                            case "h": send(MotionEvent.ACTION_HOVER_MOVE, x, y, 0, 0, 0); break;
                            case "c": press(x, y, MotionEvent.BUTTON_PRIMARY); release(x, y, MotionEvent.BUTTON_PRIMARY); break;
                            case "r": press(x, y, MotionEvent.BUTTON_SECONDARY); release(x, y, MotionEvent.BUTTON_SECONDARY); break;
                            case "d": press(x, y, MotionEvent.BUTTON_PRIMARY); break;
                            case "m": send(MotionEvent.ACTION_MOVE, x, y, MotionEvent.BUTTON_PRIMARY, 0, 0); break;
                            case "u": release(x, y, MotionEvent.BUTTON_PRIMARY); break;
                            case "s": send(MotionEvent.ACTION_SCROLL, x, y, 0, 0, p.length > 3 ? Float.parseFloat(p[3]) : 1f); break;
                        }
                    } catch (Throwable e) { System.out.println("event failed: " + (e.getCause() != null ? e.getCause() : e)); System.out.flush(); }
                }
            } catch (Throwable e) { System.out.println("link: " + e); System.out.flush(); }
        }
    }
}
