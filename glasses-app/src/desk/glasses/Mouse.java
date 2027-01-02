package desk.glasses;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.os.Build;
import android.view.Display;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The Mouse tab: a trackpad on the phone for the one screen in the glasses. The pad moves a pointer this app draws on the
 * glasses (a small overlay window) and tells the Pointer helper where to hover, click, drag and scroll.
 */
final class Mouse {
    static final int PORT = 5557;
    final MainActivity a; final ExecutorService io = Executors.newSingleThreadExecutor();
    TextView status; View cursor; WindowManager wm; WindowManager.LayoutParams lp; EditText typed;
    int display = -1, W = 1920, H = 1080; float x = 960, y = 540; boolean held; volatile OutputStream out; Socket sock;

    Mouse(MainActivity a) { this.a = a; }

    /** For the TV tab's mouse area (the Mouse tab is gone): hold for a drag, right click, and the touch-mode switch. */
    View controls() {
        final android.widget.Button hold = a.button("Hold (drag)", 0xFF24303D, null), right = a.button("Right click", 0xFF24303D, v -> send("r " + pos())), tm = a.button("Touch: off", 0xFF24303D, null);
        hold.setOnClickListener(v -> { held = !held; send((held ? "d " : "u ") + pos()); hold.setText(held ? "Release" : "Hold (drag)"); hold.setBackground(a.box(held ? 0xFF8B3A3A : 0xFF24303D, 0, 12)); });
        // touch mode: taps instead of a pointer, the way that needs no hold on the phone (it is also what the app falls back to by itself)
        tm.setOnClickListener(v -> { forceTouch = !forceTouch; touch = false; tm.setText(forceTouch ? "Touch: on" : "Touch: off"); tm.setBackground(a.box(forceTouch ? 0xFF1F4F7D : 0xFF24303D, 0, 12)); io.execute(() -> { try { if (sock != null) sock.close(); } catch (Exception ignored) { } out = null; ensure(); }); });
        airSpeed = a.prefs.getInt("airSpeed", 2);
        airBtn = a.button("Air: off", 0xFF24303D, v -> setAir(!air));
        airBtn.setOnLongClickListener(v -> { airSpeed = airSpeed % 3 + 1; a.prefs.edit().putInt("airSpeed", airSpeed).apply(); airLabel(); return true; });   /* long press: slow, middle, fast */
        for (android.widget.Button b : new android.widget.Button[] { hold, right, tm, airBtn }) { b.setTextSize(12); b.setPadding(a.dp(4), a.dp(7), a.dp(4), a.dp(7)); b.setMinHeight(0); b.setMinimumHeight(0); b.setMaxLines(1); }
        return a.row(hold, right, tm, airBtn);
    }
    /** Air mouse: the pointer follows the turning of the phone (its gyroscope) while a finger rests on the pad. A short touch is a click. */
    volatile boolean air; boolean padDown; long padDownAt, lastGyro; float airTravel, airX0, airY0; int airSpeed = 2; android.widget.Button airBtn; final float[] grav = { 0, 0, 9.8f };
    static final String[] AIR_SPEED = { "", "slow", "middle", "fast" };
    final android.hardware.SensorEventListener airL = new android.hardware.SensorEventListener() {
        public void onAccuracyChanged(android.hardware.Sensor sn, int i) { }
        public void onSensorChanged(android.hardware.SensorEvent e) {
            if (e.sensor.getType() == android.hardware.Sensor.TYPE_ACCELEROMETER) { for (int i = 0; i < 3; i++) grav[i] = grav[i] * 0.9f + e.values[i] * 0.1f; return; }
            final float dt = lastGyro == 0 ? 0 : Math.min(0.05f, (e.timestamp - lastGyro) / 1e9f); lastGyro = e.timestamp;
            airTurn(e.values[0], e.values[1], e.values[2], dt);
        } };
    /** One reading of the turning (radians a second around the phone's own axes). Left and right is the turn around the line of gravity,
     *  so it is the same with the phone held upright or lying flat in the hand; up and down is the tilt of the phone's top edge. */
    void airTurn(float wx, float wy, float wz, float dt) {
        if (!air || !padDown || dt <= 0 || System.currentTimeMillis() - padDownAt < 120) return;
        final float n = (float) Math.sqrt(grav[0] * grav[0] + grav[1] * grav[1] + grav[2] * grav[2]); if (n < 1) return;
        float yaw = (wx * grav[0] + wy * grav[1] + wz * grav[2]) / n, pitch = wx;
        if (Math.abs(yaw) < 0.015f) yaw = 0; if (Math.abs(pitch) < 0.015f) pitch = 0; if (yaw == 0 && pitch == 0) return;
        final float k = W * (airSpeed == 1 ? 1.1f : airSpeed == 2 ? 1.8f : 2.8f);   /* pixels for one radian of turning */
        final float dx = -yaw * k * dt, dy = -pitch * k * dt; airTravel += Math.abs(dx) + Math.abs(dy); moveBy(dx, dy);
    }
    void airLabel() { if (airBtn != null) { airBtn.setText(air ? "Air: " + AIR_SPEED[airSpeed] : "Air: off"); airBtn.setBackground(a.box(air ? 0xFF1F4F7D : 0xFF24303D, 0, 12)); } }
    void setAir(boolean on) {
        final android.hardware.SensorManager sm = (android.hardware.SensorManager) a.getSystemService(Context.SENSOR_SERVICE);
        final android.hardware.Sensor g = sm.getDefaultSensor(android.hardware.Sensor.TYPE_GYROSCOPE), ac = sm.getDefaultSensor(android.hardware.Sensor.TYPE_ACCELEROMETER);
        sm.unregisterListener(airL); lastGyro = 0; padDown = false;
        if (on && g == null) { air = false; airLabel(); if (a.tv != null) a.tv.note("This phone gives the app no gyroscope"); MainActivity.trace("air mouse: no gyroscope on this phone"); return; }
        air = on;
        if (on) { sm.registerListener(airL, g, android.hardware.SensorManager.SENSOR_DELAY_GAME, a.ui); if (ac != null) sm.registerListener(airL, ac, android.hardware.SensorManager.SENSOR_DELAY_UI, a.ui); }
        airLabel(); MainActivity.trace("air mouse: " + (on ? "on (" + AIR_SPEED[airSpeed] + ")" : "off"));
        if (a.tv != null) a.tv.note(on ? "Air mouse on: rest a thumb on the pad and turn the phone. Short touch = click. Long press the button = speed." : "Air mouse off: the pad moves the pointer again");
    }
    View build() {
        LinearLayout root = new LinearLayout(a); root.setOrientation(LinearLayout.VERTICAL); root.setPadding(a.dp(12), a.dp(4), a.dp(12), a.dp(14)); root.setBackgroundColor(MainActivity.BG);

        status = a.text("Open this tab with the glasses showing one screen.", 13, MainActivity.MUT, false); status.setPadding(a.dp(2), 0, 0, a.dp(6));
        status.setOnLongClickListener(v -> { forceTouch = !forceTouch; touch = false; io.execute(() -> { try { if (sock != null) sock.close(); } catch (Exception ignored) { } out = null; ensure(); }); return true; }); root.addView(status);   // long press: rehearse the after-a-phone-restart mode
        Pad pad = new Pad(a); pad.setBackground(a.box(MainActivity.PANEL, MainActivity.LINE, 16));
        // a scroll strip to the right of the pad: one finger up or down there scrolls the page under the pointer
        ScrollStrip strip = new ScrollStrip(a); strip.setBackground(a.box(0xFF1B2533, MainActivity.LINE, 16));
        LinearLayout pads = new LinearLayout(a); pads.setOrientation(LinearLayout.HORIZONTAL);
        pads.addView(pad, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 5));
        LinearLayout.LayoutParams sl = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1); sl.setMargins(a.dp(6), 0, 0, 0); pads.addView(strip, sl);
        root.addView(pads, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        TextView hint = a.text("Drag = move   ·   tap = click   ·   right strip = scroll", 12, MainActivity.MUT, false); hint.setGravity(Gravity.CENTER); hint.setPadding(0, a.dp(4), 0, a.dp(2)); root.addView(hint);
        final android.widget.Button hold = a.button("Hold (drag)", 0xFF24303D, null);
        hold.setOnClickListener(v -> { held = !held; send((held ? "d " : "u ") + pos()); hold.setText(held ? "Release" : "Hold (drag)"); hold.setBackground(a.box(held ? 0xFF8B3A3A : 0xFF24303D, 0, 12)); });
        root.addView(a.row(a.button("Click", 0xFF1F4F7D, v -> send("c " + pos())), hold, a.button("Right click", 0xFF24303D, v -> send("r " + pos()))));
        root.addView(a.row(a.button("▲", 0xFF24303D, v -> send("s " + pos() + " 3")), a.button("▼", 0xFF24303D, v -> send("s " + pos() + " -3")), a.button("← Back", 0xFF24303D, v -> key(4)), a.button("⟳", 0xFF24303D, v -> key(135))));
        typed = new EditText(a); typed.setHint("Type here, then Send"); typed.setHintTextColor(MainActivity.MUT); typed.setTextColor(MainActivity.TX); typed.setTextSize(15); typed.setSingleLine(true); root.addView(typed);
        root.addView(a.row(a.button("Send text", 0xFF238636, v -> type(false)), a.button("Send + Enter", 0xFF238636, v -> type(true)), a.button("⌫", 0xFF24303D, v -> key(67))));
        return root;
    }
    /** The way back to the Remote: a swipe up or down (or a tap) on a strip. The pad itself cannot take it: a drag there moves the pointer. */
    View strip(String label) {
        TextView t = a.text(label, 14, MainActivity.BLUE, true); t.setGravity(Gravity.CENTER); t.setPadding(0, a.dp(12), 0, a.dp(12)); t.setBackground(a.box(MainActivity.PANEL, MainActivity.LINE, 12));
        t.setOnTouchListener(new View.OnTouchListener() { float y0; public boolean onTouch(View v, MotionEvent e) {
            if (e.getActionMasked() == MotionEvent.ACTION_DOWN) y0 = e.getRawY();
            else if (e.getActionMasked() == MotionEvent.ACTION_UP && (Math.abs(e.getRawY() - y0) > a.dp(30) || Math.abs(e.getRawY() - y0) < a.dp(8))) a.tab(0);
            return true; } });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT); lp.setMargins(0, a.dp(4), 0, a.dp(4)); t.setLayoutParams(lp);
        return t;
    }
    String pos() { return Math.round(x) + " " + Math.round(y); }
    void say(String s) { a.ui.post(() -> status.setText(s)); }
    void key(int code) { if (display >= 0) a.work.execute(() -> a.phone.sh("input -d " + display + " keyevent " + code)); }
    void type(boolean enter) {
        final String t = typed.getText().toString(); if (display < 0 || (t.isEmpty() && !enter)) return; typed.setText("");
        final boolean plain = t.matches("[\\x20-\\x7E]*");
        if (!plain) ((android.content.ClipboardManager) a.getSystemService(Context.CLIPBOARD_SERVICE)).setPrimaryClip(android.content.ClipData.newPlainText("typed", t));
        a.work.execute(() -> {
            if (!t.isEmpty()) { if (plain) a.phone.sh("input -d " + display + " text '" + t.replace("'", "").replace(" ", "%s") + "'"); else a.phone.sh("input -d " + display + " keyevent 279"); }
            if (enter) a.phone.sh("input -d " + display + " keyevent 66");
        });
    }

    /** Called when the tab is shown: start the helper, connect, put the pointer's picture on the glasses. */
    void show() { watch(); io.execute(() -> { if (display >= 0 && a.glassesDisplay() != display) reset(); ensure(); }); }
    /** The glasses get a new display number at every plug-in (seen 28 Dec: 35, then 36): the pointer must follow, or it
     *  keeps talking to a screen that is gone. Any display coming or going drops the old link; the next touch makes a new one. */
    boolean watching;
    void watch() {
        if (watching) return; watching = true;
        a.getSystemService(DisplayManager.class).registerDisplayListener(new DisplayManager.DisplayListener() {
            public void onDisplayAdded(int id) { io.execute(() -> { reset(); if (a.cur == 3 || a.cur == 8) ensure(); }); }
            public void onDisplayRemoved(int id) { if (id == display) io.execute(Mouse.this::reset); }
            public void onDisplayChanged(int id) { }
        }, a.ui);
    }
    void reset() {
        try { if (sock != null) sock.close(); } catch (Exception ignored) { }
        sock = null; out = null; touch = false; direct = false;
        final View old = cursor; final WindowManager w = wm; cursor = null;
        if (old != null && w != null) a.ui.post(() -> { try { w.removeView(old); } catch (Exception ignored) { } });
        if (display >= 0) say("The glasses were plugged again: reconnecting the pointer…");
        display = -1;
    }
    /** Touch mode: no hold on the phone (after a restart), the gestures go through the accessibility service. */
    volatile boolean touch, forceTouch; float dragX, dragY; float wheelPx; final Runnable flushWheel = () -> { final float d = Math.max(-600, Math.min(600, wheelPx)); wheelPx = 0; final Touch t = Touch.on; if (t != null && d != 0) t.stroke(display, x, y, x, Math.max(0, Math.min(H - 1, y + d)), 160); };
    static final String TOUCH_ID = "desk.glasses/desk.glasses.Touch";
    /** Direct mode: the glasses show the app's own screen, so the mouse goes straight into it. No hold on the phone, no touch service. */
    volatile boolean direct;
    void ensure() {
        try {
            final ScreenActivity own = a.ownScreen() ? ScreenActivity.on : null;
            if (own != null) {
                if (direct && display == own.displayId()) return;
                try { if (sock != null) sock.close(); } catch (Exception ignored) { } sock = null; out = null; touch = false;
                display = own.displayId(); Display d0 = a.getSystemService(DisplayManager.class).getDisplay(display);
                if (d0 != null) { W = d0.getMode().getPhysicalWidth(); H = d0.getMode().getPhysicalHeight(); android.graphics.Point sz = new android.graphics.Point(); d0.getRealSize(sz); if (sz.x > 0) { W = sz.x; H = sz.y; } }
                x = Math.min(x, W - 1); y = Math.min(y, H - 1); direct = true;
                a.ui.post(this::overlay);
                say("Pointer on our own screen (" + W + "×" + H + "), no hold needed.");
                return;
            }
            if (direct) { direct = false; display = -1; }
            if (out != null || touch) return;
            final boolean hold = !forceTouch && (a.adb.connected() || a.adb.connect() == null);
            if (!hold) {
                if (Touch.on == null) {
                    say("The Mouse needs one switch after a phone restart: Settings → Accessibility → Glasses Desk mouse → on. That screen is opening.");
                    a.ui.post(() -> { try { a.startActivity(new android.content.Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS)); } catch (Exception ignored) { } }); return;
                }
                int id = a.glassesDisplay(); if (id < 0) { say("The glasses are not plugged in."); return; }
                display = id;
                Display d = a.getSystemService(DisplayManager.class).getDisplay(id); if (d != null) { W = d.getMode().getPhysicalWidth(); H = d.getMode().getPhysicalHeight(); }
                x = Math.min(x, W - 1); y = Math.min(y, H - 1); touch = true;
                a.ui.post(this::overlay);
                say("Pointer on the glasses, touch mode (" + W + "×" + H + "): tap, hold-drag, scroll. Typing and Back need the PC's cable once.");
                return;
            }
            // while this app has its hold on the phone, it also arms the touch service, so the Mouse survives the next restart
            String acc = a.adb.sh("settings get secure enabled_accessibility_services", 8000).trim();
            if (!acc.contains(TOUCH_ID)) a.adb.sh("settings put secure enabled_accessibility_services '" + (acc.isEmpty() || acc.equals("null") ? "" : acc + ":") + TOUCH_ID + "'; settings put secure accessibility_enabled 1", 8000);
            int id = a.phone.hdmiId(); if (id < 0) { say("The glasses are not plugged in."); return; }
            if (!a.phone.panels().isEmpty()) { say("pocket-xr's Space is open in the glasses. Press Show on the One tab (or Fix on the Harness tab) first."); return; }
            display = id;
            Matcher m = Pattern.compile("(\\d+)x(\\d+)").matcher(a.phone.sh("wm size -d " + id)); while (m.find()) { W = Integer.parseInt(m.group(1)); H = Integer.parseInt(m.group(2)); }
            x = Math.min(x, W - 1); y = Math.min(y, H - 1);
            a.adb.sh("appops set desk.glasses SYSTEM_ALERT_WINDOW allow", 8000);
            String L = "/data/local/tmp/glassesdesk-pointer.log";
            String r = a.adb.sh("APK=$(pm path desk.glasses | head -1 | cut -d: -f2); pkill -f '^glassesdesk_pointer'; : >" + L + "; nohup setsid app_process -Djava.class.path=$APK /system/bin --nice-name=glassesdesk_pointer desk.glasses.Pointer " + id + " " + PORT + " </dev/null >" + L + " 2>&1 & i=0; while [ $i -lt 60 ] && ! grep -q -E 'ready|Exception|Error' " + L + "; do sleep 0.1; i=$((i+1)); done; cat " + L, 15000);
            android.util.Log.i("GlassesDesk", "pointer helper: " + r);
            if (!r.contains("ready")) { say("The pointer helper did not start: " + r); return; }
            Socket s = new Socket(); s.connect(new InetSocketAddress("127.0.0.1", PORT), 3000); s.setTcpNoDelay(true); sock = s; out = s.getOutputStream();
            a.ui.post(this::overlay);
            say("Pointer on the glasses (" + W + "×" + H + ").");
            send("h " + pos());
        } catch (Throwable e) { android.util.Log.e("GlassesDesk", "mouse", e); say("Mouse not ready: " + e); out = null; }
    }
    void send(String line) {
        io.execute(() -> {
            if (a.ownScreen() != direct || (out == null && !touch && !direct)) ensure();
            if (direct) { ScreenActivity.mouse(line); return; }
            if (touch) { gesture(line); return; }
            try { if (out == null) ensure(); if (out == null) return; out.write((line + "\n").getBytes(StandardCharsets.US_ASCII)); out.flush(); }
            catch (Exception e) { out = null; try { sock.close(); } catch (Exception ignored) { } }
        });
    }

    /** The same one-line events the pointer helper takes, done as finger gestures (there is no hover in touch mode). */
    void gesture(String line) {
        final Touch t = Touch.on; if (t == null) { touch = false; say("The touch service was switched off: Settings → Accessibility → Glasses Desk mouse."); return; }
        String[] p = line.split(" "); if (p.length < 3) return; float px = Float.parseFloat(p[1]), py = Float.parseFloat(p[2]);
        switch (p[0]) {
            case "c": t.stroke(display, px, py, px, py, 60); break;
            case "r": t.stroke(display, px, py, px, py, 750); break;
            case "d": dragX = px; dragY = py; break;
            case "u": t.stroke(display, dragX, dragY, px, py, 450); break;
            case "s": wheelPx += (p.length > 3 ? Float.parseFloat(p[3]) : 1f) * 70f; a.ui.removeCallbacks(flushWheel); a.ui.postDelayed(flushWheel, 110); break;
        }
    }

    void overlay() {
        try {
            if (cursor != null) { try { wm.removeView(cursor); } catch (Exception ignored) { } cursor = null; }
            Display d = a.getSystemService(DisplayManager.class).getDisplay(display); if (d == null) { say("Android gives this app no handle on the glasses' display."); return; }
            final int type = touch && Touch.on != null ? WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY : WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY;
            Context c = (touch && Touch.on != null ? (Context) Touch.on : a).createDisplayContext(d); if (Build.VERSION.SDK_INT >= 30) c = c.createWindowContext(type, null);
            wm = (WindowManager) c.getSystemService(Context.WINDOW_SERVICE);
            cursor = new Arrow(c);
            lp = new WindowManager.LayoutParams(34, 34, type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, PixelFormat.TRANSLUCENT);
            lp.gravity = Gravity.TOP | Gravity.LEFT; place();
            wm.addView(cursor, lp);
        } catch (Throwable e) { android.util.Log.e("GlassesDesk", "overlay", e); say("Clicks work, but the pointer's picture could not be drawn: " + e.getMessage()); }
    }
    /** The picture sits one pixel beside the point it marks: a click must not land on this app's own window. */
    void place() { lp.x = Math.round(x) + 1; lp.y = Math.round(y) + 1; }
    void moveBy(float dx, float dy) {
        x = Math.max(0, Math.min(W - 1, x + dx)); y = Math.max(0, Math.min(H - 1, y + dy));
        if (cursor != null) { place(); try { wm.updateViewLayout(cursor, lp); } catch (Exception ignored) { } }
        send((held ? "m " : "h ") + pos());
    }

    static final class Arrow extends View {
        final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG), edge = new Paint(Paint.ANTI_ALIAS_FLAG); final Path p = new Path();
        Arrow(Context c) { super(c); fill.setColor(0xFFFFFFFF); edge.setColor(0xFF000000); edge.setStyle(Paint.Style.STROKE); edge.setStrokeWidth(2.5f);
            p.moveTo(1, 1); p.lineTo(1, 26); p.lineTo(8, 20); p.lineTo(13, 31); p.lineTo(17, 29); p.lineTo(12, 18); p.lineTo(21, 18); p.close(); }
        @Override protected void onDraw(Canvas cv) { cv.drawPath(p, fill); cv.drawPath(p, edge); }
    }

    final class ScrollStrip extends View {
        float ly, acc; final Paint ink = new Paint(Paint.ANTI_ALIAS_FLAG);
        ScrollStrip(Context c) { super(c); ink.setColor(0xFF4DA3FF); ink.setStrokeWidth(a.dp(3)); ink.setStrokeCap(Paint.Cap.ROUND); ink.setStyle(Paint.Style.STROKE); }
        @Override protected void onDraw(Canvas cv) {   // two arrow heads, so the strip reads as "scroll" at a glance
            float cx = getWidth() / 2f, w = a.dp(9), h = getHeight();
            cv.drawLine(cx - w, a.dp(30), cx, a.dp(20), ink); cv.drawLine(cx, a.dp(20), cx + w, a.dp(30), ink);
            cv.drawLine(cx - w, h - a.dp(30), cx, h - a.dp(20), ink); cv.drawLine(cx, h - a.dp(20), cx + w, h - a.dp(30), ink);
        }
        @Override public boolean onTouchEvent(MotionEvent e) {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN: ly = e.getY(); acc = 0; return true;
                case MotionEvent.ACTION_MOVE:
                    acc += e.getY() - ly; ly = e.getY();
                    while (Math.abs(acc) >= 24) { send("s " + pos() + (acc > 0 ? " 1" : " -1")); acc -= Math.signum(acc) * 24; }   // finger down = the page comes down, as on a phone
                    return true;
            }
            return true;
        }
    }

    final class Pad extends View {
        float lx, ly, travelled, wheel; long t0; boolean two;
        Pad(Context c) { super(c); }
        @Override public boolean onTouchEvent(MotionEvent e) {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN: lx = e.getX(); ly = e.getY(); travelled = 0; t0 = e.getEventTime(); two = false; padDown = true; padDownAt = System.currentTimeMillis(); airTravel = 0; airX0 = x; airY0 = y; return true;
                case MotionEvent.ACTION_POINTER_DOWN: two = true; padDown = false; ly = avgY(e); wheel = 0; return true;
                case MotionEvent.ACTION_CANCEL: padDown = false; return true;
                case MotionEvent.ACTION_MOVE:
                    if (e.getPointerCount() >= 2) {
                        float yy = avgY(e); wheel += yy - ly; ly = yy;
                        while (Math.abs(wheel) >= 28) { send("s " + pos() + (wheel > 0 ? " 1" : " -1")); wheel -= Math.signum(wheel) * 28; }
                    } else if (!two && !air) {
                        float dx = e.getX() - lx, dy = e.getY() - ly; lx = e.getX(); ly = e.getY(); travelled += Math.abs(dx) + Math.abs(dy);
                        float speed = (float) Math.hypot(dx, dy), k = 1.4f + Math.min(2.2f, speed / 14f);   // slow = precise, fast = across the screen
                        moveBy(dx * k, dy * k);
                    }
                    return true;
                case MotionEvent.ACTION_POINTER_UP: return true;
                case MotionEvent.ACTION_UP:
                    padDown = false;
                    if (air) { if (!two && e.getEventTime() - t0 < 300 && airTravel < 60) { moveBy(airX0 - x, airY0 - y); send("c " + pos()); } return true; }   /* a short touch clicks where the pointer stood when the thumb came down */
                    if (!two && travelled < 14 && e.getEventTime() - t0 < 260) send("c " + pos());
                    return true;
            }
            return true;
        }
        float avgY(MotionEvent e) { float s = 0; for (int i = 0; i < e.getPointerCount(); i++) s += e.getY(i); return s / e.getPointerCount(); }
    }
}
