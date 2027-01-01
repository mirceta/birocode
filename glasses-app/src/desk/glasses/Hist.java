package desk.glasses;

import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/**
 * The Messages tab: every message written or spoken into this app's message bar, kept ON THE PHONE (a file of this app),
 * with where it was aimed and what became of it. Nothing said is lost when the harness is not reached or the message went
 * to the wrong place: each entry can be sent again, to the same target or to whatever is picked now, or copied.
 */
final class Hist {
    static final int KEEP = 400;
    final MainActivity a; final java.util.List<org.json.JSONObject> list = new java.util.ArrayList<>(); final java.io.File file; LinearLayout rows; TextView head, pick; ScrollView view;
    Hist(MainActivity a) { this.a = a; file = new java.io.File(a.getExternalFilesDir(null), "messages.json"); load(); }
    synchronized void load() {
        try { if (!file.exists()) return; java.util.Scanner sc = new java.util.Scanner(file, "UTF-8").useDelimiter("\\A"); org.json.JSONArray arr = new org.json.JSONArray(sc.hasNext() ? sc.next() : "[]"); sc.close();
            for (int i = 0; i < arr.length(); i++) list.add(arr.getJSONObject(i)); } catch (Throwable e) { MainActivity.trace("messages: the saved history could not be read: " + e); }
    }
    synchronized void save() {
        try { while (list.size() > KEEP) { org.json.JSONArray old = list.remove(0).optJSONArray("audio"); for (int i = 0; old != null && i < old.length(); i++) new java.io.File(old.optString(i)).delete(); } org.json.JSONArray arr = new org.json.JSONArray(); for (org.json.JSONObject o : list) arr.put(o);
            java.io.File tmp = new java.io.File(file.getPath() + ".tmp"); java.io.FileOutputStream f = new java.io.FileOutputStream(tmp); f.write(arr.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8)); f.getFD().sync(); f.close(); tmp.renameTo(file);
        } catch (Throwable e) { MainActivity.trace("messages: the history could not be saved: " + e); }
        a.ui.post(this::draw);
    }
    synchronized org.json.JSONObject get(long id) { for (org.json.JSONObject o : list) if (o.optLong("id") == id) return o; return null; }
    /** A new entry, saved at once: how = "spoken" | "typed". */
    synchronized long add(String text, String how) {
        final long id = System.currentTimeMillis();
        try { list.add(new org.json.JSONObject().put("id", id).put("at", id).put("text", text).put("how", how).put("status", "spoken" .equals(how) ? "heard, waiting for your swipe" : "written").put("ok", false).put("tries", 0)); } catch (Throwable ignored) { }
        save(); return id;
    }
    synchronized void text(long id, String text) { final org.json.JSONObject o = get(id); if (o == null) return; try { o.put("text", text); } catch (Throwable ignored) { } save(); }
    /** Where the entry is aimed: kind = "agent" | "arch" | "goal", t = the target's record (an agent's five fields, or a goal's id and title). */
    synchronized void aim(long id, String kind, String[] t, String label) {
        final org.json.JSONObject o = get(id); if (o == null) return;
        try { o.put("kind", kind).put("label", label).put("t", new org.json.JSONArray(java.util.Arrays.asList(t == null ? new String[0] : t))).put("tries", o.optInt("tries") + 1).put("status", "sending…").put("ok", false).put("triedAt", System.currentTimeMillis()); } catch (Throwable ignored) { }
        save();
    }
    /** The recordings a spoken message was made from are kept with it. */
    synchronized void audio(long id, java.util.List<String> paths) { final org.json.JSONObject o = get(id); if (o == null) return; try { org.json.JSONArray arr = o.optJSONArray("audio"); if (arr == null) arr = new org.json.JSONArray(); for (String p : paths) arr.put(p); o.put("audio", arr); } catch (Throwable ignored) { } save(); }
    /** A recording that could not be turned into text: kept as an entry of its own, to be turned into text later. */
    synchronized long recording(String path, String why) {
        final long id = System.currentTimeMillis();
        try { list.add(new org.json.JSONObject().put("id", id).put("at", id).put("text", "").put("how", "spoken").put("audio", new org.json.JSONArray().put(path)).put("status", "RECORDING KEPT, not turned into text yet: " + why).put("ok", false).put("tries", 0)); } catch (Throwable ignored) { }
        MainActivity.trace("messages: a recording was kept, not turned into text: " + why); save(); return id;
    }
    android.media.MediaPlayer player;
    void play(org.json.JSONObject o) {
        try { if (player != null) { player.release(); player = null; } final org.json.JSONArray arr = o.optJSONArray("audio"); if (arr == null || arr.length() == 0) return; playFrom(arr, 0); } catch (Throwable e) { a.tv.note("The recording could not be played: " + e.getMessage()); }
    }
    void playFrom(final org.json.JSONArray arr, final int i) throws Exception {
        if (i >= arr.length()) return; player = new android.media.MediaPlayer(); player.setDataSource(arr.optString(i)); player.setOnCompletionListener(mp -> { mp.release(); player = null; try { playFrom(arr, i + 1); } catch (Throwable ignored) { } }); player.prepare(); player.start();
    }
    /** Turns the entry's recordings into text now (the speech service is asked again). */
    void toText(final org.json.JSONObject o, final android.widget.Button b) {
        b.setEnabled(false); b.setText("Turning into text…");
        a.work.execute(() -> {
            final org.json.JSONArray arr = o.optJSONArray("audio"); final StringBuilder all = new StringBuilder(); String err = "";
            for (int i = 0; arr != null && i < arr.length() && err.isEmpty(); i++) { final java.io.File f = new java.io.File(arr.optString(i)); if (!f.exists()) { err = "the recording file is gone"; break; } final String[] got = a.tv.transcribe(f); if (!got[1].isEmpty()) err = got[1]; else { if (all.length() > 0) all.append(' '); all.append(got[0]); } }
            final long id = o.optLong("id");
            if (err.isEmpty()) { synchronized (this) { try { o.put("text", all.toString()); } catch (Throwable ignored) { } } status(id, "turned into text: not sent yet", false); }
            else status(id, "RECORDING KEPT, not turned into text yet: " + err, false);
        });
    }
    /** Where a message was aimed when it was heard, before any send: so a discarded or lost one still names its target. */
    synchronized void want(long id, String kind, String[] t, String label) { final org.json.JSONObject o = get(id); if (o == null) return; try { o.put("kind", kind).put("label", label).put("t", new org.json.JSONArray(java.util.Arrays.asList(t))); } catch (Throwable ignored) { } save(); }
    synchronized void status(long id, String status, boolean ok) { final org.json.JSONObject o = get(id); if (o == null) return; try { o.put("status", status).put("ok", ok).put("doneAt", System.currentTimeMillis()); } catch (Throwable ignored) { } MainActivity.trace("messages: " + status + (o.optString("label").isEmpty() ? "" : " · " + o.optString("label")) + " · " + o.optString("text").length() + " letters"); save(); }

    View build() {
        LinearLayout root = new LinearLayout(a); root.setOrientation(LinearLayout.VERTICAL); root.setPadding(a.dp(12), a.dp(6), a.dp(12), a.dp(30)); root.setBackgroundColor(MainActivity.BG);
        root.addView(a.text("Messages", 26, MainActivity.TX, true));
        head = a.text("", 13, MainActivity.MUT, false); root.addView(head);
        pick = a.text("", 16, MainActivity.OK, true); pick.setBackground(a.box(MainActivity.PANEL, MainActivity.LINE, 12)); pick.setPadding(a.dp(12), a.dp(10), a.dp(12), a.dp(10)); a.add(root, pick);
        rows = new LinearLayout(a); rows.setOrientation(LinearLayout.VERTICAL); root.addView(rows);
        view = new ScrollView(a); view.setBackgroundColor(MainActivity.BG); view.addView(root); view.setVisibility(View.GONE); return view;
    }
    void draw() {
        if (rows == null || view.getVisibility() != View.VISIBLE) return;
        final java.util.List<org.json.JSONObject> snap; synchronized (this) { snap = new java.util.ArrayList<>(list); }
        int bad = 0; for (org.json.JSONObject o : snap) if (!o.optBoolean("ok")) bad++;
        head.setText("Everything written or spoken into the message bar, kept on this phone (the last " + KEEP + "). " + snap.size() + " kept, " + bad + " not delivered.");
        final String sel = a.tv.selected();
        pick.setText(sel == null ? "SELECTED NOW:  nothing.\nPick an agent on the TV tab or the Phone tab, then come back." : "SELECTED NOW:  " + sel); pick.setTextColor(sel == null ? 0xFFFF7B72 : MainActivity.OK);
        rows.removeAllViews();
        final java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("d MMM  HH:mm:ss", java.util.Locale.US);
        for (int i = snap.size() - 1; i >= 0; i--) {
            final org.json.JSONObject o = snap.get(i); final boolean ok = o.optBoolean("ok"); final String text = o.optString("text"), label = o.optString("label");
            LinearLayout c = a.card(f.format(new java.util.Date(o.optLong("at"))) + "   ·   " + o.optString("how") + (o.optInt("tries") > 1 ? "   ·   tried " + o.optInt("tries") + " times" : ""));
            TextView st = a.text((ok ? "✓ " : "✗ ") + o.optString("status") + (label.isEmpty() ? "" : "\nto: " + label), 15, ok ? MainActivity.OK : 0xFFFF7B72, true); c.addView(st);
            TextView tx = a.text(text.isEmpty() ? (o.optJSONArray("audio") != null ? "(no text yet: the recording is kept)" : "(no text)") : text, 15, MainActivity.TX, false); tx.setTextIsSelectable(true); tx.setPadding(0, a.dp(6), 0, a.dp(6)); c.addView(tx);
            final org.json.JSONArray au = o.optJSONArray("audio");
            if (au != null && au.length() > 0) {
                long bytes = 0; for (int k = 0; k < au.length(); k++) bytes += new java.io.File(au.optString(k)).length();
                final android.widget.Button pl = a.button("▶  Play the recording" + (bytes > 0 ? "  (" + Math.max(1, bytes / 6000) + " s)" : "  (file gone)"), 0xFF24303D, v -> play(o));
                final android.widget.Button tt = a.button(text.isEmpty() ? "✎  Turn into text" : "✎  Turn into text again", text.isEmpty() ? 0xFF6D28D9 : 0xFF24303D, null); tt.setOnClickListener(v -> toText(o, tt));
                for (android.widget.Button b : new android.widget.Button[] { pl, tt }) { b.setTextSize(13); b.setMaxLines(2); b.setPadding(a.dp(4), a.dp(6), a.dp(4), a.dp(6)); }
                c.addView(a.row(pl, tt));
            }
            if (!text.isEmpty()) {
                final boolean same = o.optJSONArray("t") != null && !o.optString("kind").isEmpty();
                android.widget.Button again = a.button(same ? "Send again\nto " + label : "No target was set", same ? 0xFF238636 : 0xFF24303D, same ? v -> a.tv.resend(o, true) : null);
                android.widget.Button now = a.button(sel == null ? "Nothing selected" : "➜  Send to selected:  " + sel, sel == null ? 0xFF24303D : 0xFF1F4F7D, sel == null ? null : v -> a.tv.resend(o, false));
                android.widget.Button copy = a.button("Copy", 0xFF24303D, v -> { ((android.content.ClipboardManager) a.getSystemService(android.content.Context.CLIPBOARD_SERVICE)).setPrimaryClip(android.content.ClipData.newPlainText("message", text)); a.tv.note("Copied"); });
                for (android.widget.Button b : new android.widget.Button[] { again, now, copy }) { b.setTextSize(13); b.setMaxLines(2); b.setPadding(a.dp(4), a.dp(6), a.dp(4), a.dp(6)); }
                c.addView(a.row(now)); c.addView(a.row(again, copy));
            }
            a.add(rows, c);
        }
        if (snap.isEmpty()) rows.addView(a.text("Nothing yet. Whatever you write or say into the message bar shows here.", 15, MainActivity.MUT, false));
    }
    void show(boolean on) { view.setVisibility(on ? View.VISIBLE : View.GONE); if (on) draw(); }
}
