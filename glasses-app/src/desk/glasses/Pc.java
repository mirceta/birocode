package desk.glasses;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;

/**
 * The PC tab: the home PC driven from the phone as if sitting at it. The picture is the "PC desktop" page in the glasses;
 * this tab is its mouse and keyboard. What is done here goes straight to the PC (through the harness, to the desk mirror):
 * it does not pass through Chrome or the glasses, so it works the same whatever the glasses show.
 *
 *   pad: one finger moves the pointer, a tap clicks, two fingers tap = right click, two fingers move = scroll,
 *        hold still then move = drag (the left button stays down until the finger lifts)
 */
final class Pc {
    final MainActivity a;
    Pc(MainActivity a) { this.a = a; }

    TextView status; Button showBtn; EditText box; LinearLayout screens;
    // what waits to be sent: moves add up, everything else keeps its order
    final Object lock = new Object(); final List<String> queue = new ArrayList<>(); float mx, my, wheel; boolean running; int sent, failed; long lastMs; int lastCode = 200;

    View build() {
        LinearLayout root = new LinearLayout(a); root.setOrientation(LinearLayout.VERTICAL); root.setPadding(a.dp(8), a.dp(4), a.dp(8), a.dp(6));
        showBtn = a.button("▶  Show the PC in the glasses", 0xFF238636, v -> { say(a.desktopShowing ? "Back to the harness…" : "Opening the PC's desktop…"); a.showDesktop(!a.desktopShowing); });
        screens = new LinearLayout(a); screens.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout top = new LinearLayout(a); top.setOrientation(LinearLayout.HORIZONTAL); top.setGravity(Gravity.CENTER_VERTICAL);
        top.addView(showBtn, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1)); top.addView(screens);
        root.addView(top);
        status = a.text("", 12, MainActivity.MUT, false); status.setPadding(a.dp(4), a.dp(2), 0, a.dp(2)); root.addView(status);

        LinearLayout mid = new LinearLayout(a); mid.setOrientation(LinearLayout.HORIZONTAL);
        mid.addView(new Pad(a), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1));
        LinearLayout.LayoutParams sp = new LinearLayout.LayoutParams(a.dp(64), ViewGroup.LayoutParams.MATCH_PARENT); sp.setMargins(a.dp(6), 0, 0, 0);
        mid.addView(new Strip(a), sp);
        root.addView(mid, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        root.addView(a.row(key("Left click", "{\"t\":\"click\",\"b\":0,\"n\":1}"), key("Right click", "{\"t\":\"click\",\"b\":2,\"n\":1}"), key("Double", "{\"t\":\"click\",\"b\":0,\"n\":2}")));
        root.addView(a.row(key("Esc", vk(27)), key("Tab", vk(9)), key("Enter", vk(13)), key("⌫", vk(8)), key("Del", vk(46)), key("Win", vk(91))));
        root.addView(a.row(key("←", vk(37)), key("↑", vk(38)), key("↓", vk(40)), key("→", vk(39)), key("Copy", combo(17, 67)), key("Paste", combo(17, 86))));
        root.addView(a.row(key("Alt+Tab", combo(18, 9)), key("All", combo(17, 65)), key("Undo", combo(17, 90)), key("Close", combo(18, 115)), key("Desktop", combo(91, 68))));

        box = new EditText(a); box.setHint("Text to type on the PC"); box.setTextColor(0xFFFFFFFF); box.setHintTextColor(MainActivity.MUT); box.setTextSize(16); box.setBackground(a.box(0xFF0F1318, 0xFF3A4658, 10)); box.setPadding(a.dp(10), a.dp(10), a.dp(10), a.dp(10)); box.setMaxLines(3);
        LinearLayout tr = new LinearLayout(a); tr.setOrientation(LinearLayout.HORIZONTAL); tr.setGravity(Gravity.CENTER_VERTICAL);
        tr.addView(box, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        Button type = a.button("Type", 0xFF1F4F7D, v -> typeBox(false)), enter = a.button("Type ⏎", 0xFF238636, v -> typeBox(true));
        LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT); bp.setMargins(a.dp(6), 0, 0, 0);
        tr.addView(type, bp); LinearLayout.LayoutParams bp2 = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT); bp2.setMargins(a.dp(6), 0, 0, 0); tr.addView(enter, bp2);
        root.addView(tr);
        return root;
    }

    static String vk(int k) { return "{\"t\":\"combo\",\"keys\":[" + k + "]}"; }
    static String combo(int k1, int k2) { return "{\"t\":\"combo\",\"keys\":[" + k1 + "," + k2 + "]}"; }
    Button key(String label, String event) { Button b = a.button(label, 0xFF24303D, v -> { v.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP); push(event); }); b.setTextSize(13); b.setPadding(a.dp(2), a.dp(11), a.dp(2), a.dp(11)); b.setMinWidth(0); b.setMinimumWidth(0); b.setMaxLines(1); return b; }
    void typeBox(boolean enter) {
        String s = box.getText().toString(); if (s.isEmpty() && !enter) return;
        try { if (!s.isEmpty()) push(new org.json.JSONObject().put("t", "text").put("s", s).toString()); } catch (Exception ignored) { }
        if (enter) push(vk(13));
        box.setText("");
    }

    /** The tab came to the front: is the PC there, how many screens has it, what is in the glasses. */
    void show() {
        button();
        a.work.execute(() -> {
            final String base = a.addr();
            final org.json.JSONObject info = a.signedIn(base) ? a.mirrorInfo(base, true) : null;
            a.ui.post(() -> {
                screens.removeAllViews();
                if (info == null) { say(a.signedIn(base) ? "The PC does not answer: Doctor → Screens → Check" : "Not signed in to the harness: Doctor → Harness → Fix"); return; }
                org.json.JSONArray m = info.optJSONArray("monitors"); int view = info.optInt("view", -1);
                for (int i = 0; m != null && m.length() > 1 && i < m.length(); i++) {
                    final int n = i; boolean on = view == i || (view < 0 && m.optJSONObject(i).optBoolean("primary"));
                    Button b = a.button(String.valueOf(i + 1), on ? 0xFF1F4F7D : 0xFF24303D, v -> { a.work.execute(() -> { a.post(base + MainActivity.MIRROR + "view?m=" + n, base, "{}"); show(); }); });
                    b.setMinWidth(0); b.setMinimumWidth(0); b.setPadding(a.dp(14), a.dp(12), a.dp(14), a.dp(12));
                    LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT); p.setMargins(a.dp(4), 0, 0, 0); screens.addView(b, p);
                }
                say(info.optBoolean("locked") ? "The PC is on its Windows sign-in screen: nothing can be driven" : "Connected to the PC. Pad: move · tap = click · two fingers = right click / scroll · hold = drag");
            });
        });
    }
    void button() { a.ui.post(() -> { if (showBtn != null) { showBtn.setText(a.desktopShowing ? "⬅  Back to the harness" : "▶  Show the PC in the glasses"); showBtn.setBackground(a.box(a.desktopShowing ? 0xFF1F4F7D : 0xFF238636, 0, 12)); } }); }
    void say(String s) { a.ui.post(() -> { if (status != null) status.setText(s); }); }

    // ---- sending: one request at a time; what gathers meanwhile goes in the next, moves added up ----
    void push(String event) { synchronized (lock) { flushMoveLocked(); queue.add(event); } kick(); }
    void move(float dx, float dy) { synchronized (lock) { mx += dx; my += dy; } kick(); }
    void scroll(float notches) { synchronized (lock) { wheel += notches; } kick(); }
    void flushMoveLocked() {
        if (Math.abs(mx) >= 1 || Math.abs(my) >= 1) { int dx = (int) mx, dy = (int) my; mx -= dx; my -= dy; queue.add("{\"t\":\"r\",\"dx\":" + dx + ",\"dy\":" + dy + "}"); }
        if (Math.abs(wheel) >= 0.25f) { queue.add("{\"t\":\"w\",\"d\":" + wheel + "}"); wheel = 0; }
    }
    void kick() {
        synchronized (lock) { if (running) return; running = true; }
        new Thread(() -> {
            final String base = a.addr(), url = base + MainActivity.MIRROR + "input", cookie = android.webkit.CookieManager.getInstance().getCookie(base);
            while (true) {
                String body;
                synchronized (lock) {
                    flushMoveLocked();
                    if (queue.isEmpty()) { running = false; return; }
                    StringBuilder sb = new StringBuilder("["); for (int i = 0; i < queue.size(); i++) { if (i > 0) sb.append(','); sb.append(queue.get(i)); } sb.append(']'); body = sb.toString(); queue.clear();
                }
                long t0 = System.currentTimeMillis(); int code = 0;
                try {
                    HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection(); h.setRequestMethod("POST"); h.setConnectTimeout(5000); h.setReadTimeout(6000);
                    if (cookie != null) h.setRequestProperty("Cookie", cookie);
                    h.setRequestProperty("Content-Type", "application/json"); h.setDoOutput(true);
                    byte[] b = body.getBytes(java.nio.charset.StandardCharsets.UTF_8); h.setFixedLengthStreamingMode(b.length); h.getOutputStream().write(b); h.getOutputStream().close();
                    code = h.getResponseCode();
                    try { java.io.InputStream in = code < 400 ? h.getInputStream() : h.getErrorStream(); if (in != null) { byte[] skip = new byte[256]; while (in.read(skip) > 0) { } in.close(); } } catch (Exception ignored) { }
                } catch (Throwable e) { android.util.Log.w("GlassesDesk", "pc input: " + e); }
                lastMs = System.currentTimeMillis() - t0;
                if (code == 200) sent++; else failed++;
                if (code != lastCode || code != 200) { lastCode = code; android.util.Log.i("GlassesDesk", "pc input: HTTP " + code + " in " + lastMs + " ms"); say(code == 200 ? "Connected to the PC" : code == 401 ? "Not signed in to the harness: Doctor → Harness → Fix" : code == 0 ? "The PC does not answer (no connection)" : "The PC refused it (HTTP " + code + "): Doctor → Screens → Check"); if (code != 200) Phone.pause(700); }
                else if (sent % 25 == 0) say("Connected to the PC · " + lastMs + " ms");
            }
        }, "pc-input").start();
    }

    final class Pad extends View {
        float lx, ly, downX, downY, moved; long downAt; boolean two, dragging, scrolled; int fingers;
        final Runnable hold = () -> { if (fingers == 1 && moved < a.dp(8) && !dragging) { dragging = true; performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS); push("{\"t\":\"d\",\"b\":0}"); say("Dragging: lift the finger to let go"); } };
        final Paint ink = new Paint(Paint.ANTI_ALIAS_FLAG);
        Pad(Context c) { super(c); setBackground(a.box(0xFF0F1318, 0xFF3A4658, 14)); ink.setColor(0xFF5B6B7E); ink.setTextSize(a.dp(13)); ink.setTextAlign(Paint.Align.CENTER); }
        @Override protected void onDraw(Canvas cv) { cv.drawText("the PC's mouse", getWidth() / 2f, getHeight() / 2f, ink); }
        @Override public boolean onTouchEvent(MotionEvent e) {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    lx = downX = e.getX(); ly = downY = e.getY(); moved = 0; downAt = System.currentTimeMillis(); two = false; scrolled = false; fingers = 1;
                    postDelayed(hold, 450); return true;
                case MotionEvent.ACTION_POINTER_DOWN:
                    fingers = e.getPointerCount(); two = true; removeCallbacks(hold); lx = mid(e, true); ly = mid(e, false); return true;
                case MotionEvent.ACTION_MOVE: {
                    float x = two ? mid(e, true) : e.getX(), y = two ? mid(e, false) : e.getY(), dx = x - lx, dy = y - ly; lx = x; ly = y;
                    moved += Math.abs(dx) + Math.abs(dy);
                    if (moved > a.dp(8)) removeCallbacks(hold);
                    if (two && e.getPointerCount() >= 2) { if (Math.abs(dy) > 0) { scroll(dy / a.dp(22)); scrolled = scrolled || moved > a.dp(10); } }
                    else if (!two) {
                        // slow fingers place exactly, fast fingers cross the screen
                        float speed = (float) Math.hypot(dx, dy) / a.dp(1), gain = 1.3f + Math.min(2.7f, speed / 9f);
                        move(dx / a.dp(1) * gain * 1.5f, dy / a.dp(1) * gain * 1.5f);
                    }
                    return true;
                }
                case MotionEvent.ACTION_POINTER_UP:
                    fingers = e.getPointerCount() - 1; return true;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL: {
                    removeCallbacks(hold); fingers = 0;
                    if (dragging) { dragging = false; push("{\"t\":\"u\",\"b\":0}"); say("Connected to the PC"); return true; }
                    if (e.getActionMasked() == MotionEvent.ACTION_CANCEL) return true;
                    boolean tap = moved < a.dp(10) && System.currentTimeMillis() - downAt < 350;
                    if (two) { if (tap || !scrolled && moved < a.dp(14)) { performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP); push("{\"t\":\"click\",\"b\":2,\"n\":1}"); } }
                    else if (tap) { performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP); push("{\"t\":\"click\",\"b\":0,\"n\":1}"); }
                    return true;
                }
            }
            return true;
        }
        float mid(MotionEvent e, boolean x) { float s = 0; int n = e.getPointerCount(); for (int i = 0; i < n; i++) s += x ? e.getX(i) : e.getY(i); return s / n; }
    }

    final class Strip extends View {
        float ly; final Paint ink = new Paint(Paint.ANTI_ALIAS_FLAG);
        Strip(Context c) { super(c); setBackground(a.box(0xFF0F1318, 0xFF3A4658, 14)); ink.setColor(0xFF4DA3FF); ink.setStrokeWidth(a.dp(3)); ink.setStrokeCap(Paint.Cap.ROUND); ink.setStyle(Paint.Style.STROKE); }
        @Override protected void onDraw(Canvas cv) {
            float cx = getWidth() / 2f, w = a.dp(9), h = getHeight();
            cv.drawLine(cx - w, a.dp(30), cx, a.dp(20), ink); cv.drawLine(cx, a.dp(20), cx + w, a.dp(30), ink);
            cv.drawLine(cx - w, h - a.dp(30), cx, h - a.dp(20), ink); cv.drawLine(cx, h - a.dp(20), cx + w, h - a.dp(30), ink);
        }
        @Override public boolean onTouchEvent(MotionEvent e) {
            if (e.getActionMasked() == MotionEvent.ACTION_DOWN) ly = e.getY();
            else if (e.getActionMasked() == MotionEvent.ACTION_MOVE) { scroll((e.getY() - ly) / a.dp(22)); ly = e.getY(); }
            return true;
        }
    }
}
