package desk.glasses;

import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

/**
 * Doctor → Surfing: the chain that channel surfing depends on, link by link, each with its repair where one exists.
 * Surfing breaks quietly (a second page listening, a list that did not load, the app looking at the wrong machine), so
 * every link is read from where it lives: the machines, the phone, this app.
 */
final class Surf {
    final MainActivity a;
    Surf(MainActivity a) { this.a = a; }

    LinearLayout rows; TextView head; volatile boolean showing; String testResult = "not run yet: press Test"; String testState = "mut";
    final Runnable again = this::check;

    View build() {
        ScrollView sv = new ScrollView(a);
        LinearLayout root = new LinearLayout(a); root.setOrientation(LinearLayout.VERTICAL); root.setPadding(a.dp(10), a.dp(6), a.dp(10), a.dp(16)); sv.addView(root);
        head = a.text("Checking…", 16, MainActivity.MUT, true); head.setPadding(a.dp(12), a.dp(10), a.dp(12), a.dp(10)); head.setBackground(a.box(MainActivity.PANEL, MainActivity.LINE, 14)); a.add(root, head);
        rows = new LinearLayout(a); rows.setOrientation(LinearLayout.VERTICAL); root.addView(rows);
        a.add(root, a.row(a.button("Check again", 0xFF24303D, v -> check()), a.button("Test a switch", 0xFF1F4F7D, v -> test())));
        a.add(root, a.text("Test a switch re-opens the agent the glasses already show, so nothing changes on screen, and then looks whether the page still answers with that agent.", 12, MainActivity.MUT, false));
        return sv;
    }
    void show() { showing = true; a.ui.removeCallbacks(again); check(); }
    void hide() { showing = false; a.ui.removeCallbacks(again); }

    void check() {
        a.state.own.execute(() -> {
            final List<String[]> c = new ArrayList<>(); final String base = a.addr();
            boolean in = false; int live = 0; State.Page page = null; String liveWhere = "";
            try {
                in = a.signedIn(base) && a.get(base + "/api/dock", base) == 200;
                c.add(new String[] { in ? "ok" : "bad", "This app is signed in to the harness", in ? base : "no: Fix opens the sign-in", in ? null : "signin" });
                boolean plugged = a.glassesDisplay() >= 0;
                c.add(new String[] { plugged ? "ok" : "bad", "The glasses are plugged in and on", plugged ? "yes" : "no display from the glasses. They switch off when nobody wears them: put them on, or plug them in again.", null });
                if (a.ownScreen()) {
                    // our own screen: nothing has to listen anywhere and there is nothing to locate; the app holds the page itself
                    final ScreenActivity sc = ScreenActivity.on; final boolean up = sc != null && sc.displayId() == a.glassesDisplay();
                    c.add(new String[] { up && !sc.state.startsWith("failed") ? "ok" : "bad", "Our own screen is on the glasses", up ? sc.state + ": " + ScreenActivity.brief(sc.shownUrl) : sc != null ? "it is not on the glasses' screen. Fix puts it there." : "it is not open. Fix opens it.", up && !sc.state.startsWith("failed") ? null : "own" });
                } else if (in) {
                    List<State.Page> all = new ArrayList<>(a.state.pages(base, "self", "home PC"));
                    java.util.Map<String, String> machines = new java.util.LinkedHashMap<>();
                    try {
                        org.json.JSONArray ms = new org.json.JSONObject(a.body(base + "/api/arch/fleet/status", base)).optJSONArray("machines");
                        for (int i = 0; ms != null && i < ms.length(); i++) { org.json.JSONObject m = ms.getJSONObject(i); if (!m.optBoolean("self") && m.optBoolean("reachable") && !m.optString("sourceId").isEmpty()) machines.put(m.optString("sourceId"), m.optString("machine")); }
                    } catch (Throwable ignored) { }
                    for (java.util.Map.Entry<String, String> m : machines.entrySet()) try { all.addAll(a.state.pages(base, m.getKey(), m.getValue())); } catch (Throwable ignored) { }
                    for (State.Page p : all) if (p.seenAgo <= 12) { live++; page = p; liveWhere += (liveWhere.isEmpty() ? "" : ", ") + p.machine; }
                    c.add(new String[] { live == 1 ? "ok" : "bad", "Exactly one page is listening", live == 1 ? "on the " + page.machine + ", shows " + a.state.what(page) : live == 0 ? (a.desktopShowing ? "none: the PC desktop is showing. Fix brings the harness back." : "none. Fix does the complete reset.") : live + " pages (" + liveWhere + "). Fix does the complete reset.", live == 1 ? null : a.desktopShowing && live == 0 ? "harness" : "reset" });
                    // where the app would send the next order
                    a.tv.movedAt = 0; final String on = a.tv.locate(base); a.tv.screenOn = on;
                    String onName = "self".equals(on) ? "home PC" : machines.containsKey(on) ? machines.get(on) : "a machine that does not answer";
                    boolean agree = live == 1 && page.src.equals(on);
                    c.add(new String[] { live != 1 ? "amb" : agree ? "ok" : "bad", "The app knows where the screen is", live != 1 ? "cannot be compared while not exactly one page is listening" : agree ? "the " + onName : "it says " + onName + ", the page is on the " + page.machine, null });
                }
                // the lists the app surfs
                int agents = a.tv.allAgents.size(); java.util.Set<String> srcs = new java.util.HashSet<>(); for (String[] g : new ArrayList<>(a.tv.allAgents)) srcs.add(g[3]);
                c.add(new String[] { agents > 0 ? "ok" : "bad", "The agents are loaded", agents > 0 ? agents + " agents from " + srcs.size() + " machine(s), " + a.tv.agents.size() + " in the list being surfed (" + Tv.MODES[Math.max(0, a.tv.mode)] + ")" : "none. Fix reads them again.", agents > 0 ? null : "reload" });
                // the Babysitter rows that are laid over the glasses while surfing
                if (a.tv.mode <= 0) c.add(new String[] { "ok", "The list shown while surfing", "All agents mode shows the big name, no list page is needed", null });
                else {
                    boolean have = a.tv.bw != null && !a.tv.pageRows.isEmpty(); long age = a.tv.rowsReadAt == 0 ? -1 : (System.currentTimeMillis() - a.tv.rowsReadAt) / 1000;
                    c.add(new String[] { have && age >= 0 && age < 90 ? "ok" : "bad", "The list shown while surfing (Babysitter rows)", have ? a.tv.pageRows.size() + " rows, read " + State.ago(Math.max(0, age)) : "not ready: " + a.tv.rowsWhy + ". Until it is, surfing shows the big letters. Fix loads it again.", have && age < 90 ? null : "rows" });
                }
                boolean draw = android.provider.Settings.canDrawOverlays(a) || Touch.on != null;
                c.add(new String[] { draw ? "ok" : "bad", "The app may draw over the glasses", draw ? (Touch.on != null ? "yes (through its touch service)" : "yes") : "no: Android does not let it show anything over other apps. Fix opens that permission.", draw ? null : "overlay" });
                c.add(new String[] { Touch.on != null ? "ok" : "amb", "Touch mode is available", Touch.on != null ? "yes" : "no: Android has switched this app's touch service off (it does after an update). Surfing works without it; taps without the phone's hold do not. Fix switches it on again.", Touch.on != null ? null : "touch" });
                c.add(new String[] { testState, "A test switch comes back confirmed", testResult, null });
            } catch (Throwable e) { c.add(new String[] { "bad", "The check itself failed", String.valueOf(e), null }); }
            int bad = 0; for (String[] x : c) if ("bad".equals(x[0])) bad++;
            final int nb = bad;
            a.ui.post(() -> {
                head.setText(nb == 0 ? "✓ Surfing has everything it needs" : "✗ " + nb + " thing" + (nb == 1 ? "" : "s") + " in the way of surfing"); head.setTextColor(nb == 0 ? MainActivity.OK : MainActivity.BAD);
                rows.removeAllViews();
                for (String[] x : c) {
                    TextView t = a.text(("ok".equals(x[0]) ? "✓  " : "bad".equals(x[0]) ? "✗  " : "amb".equals(x[0]) ? "!  " : "–  ") + x[1] + "\n     " + x[2], 14, "ok".equals(x[0]) ? MainActivity.OK : "bad".equals(x[0]) ? MainActivity.BAD : "amb".equals(x[0]) ? MainActivity.AMB : MainActivity.MUT, false); t.setPadding(0, a.dp(4), 0, a.dp(4));
                    if (x[3] == null) { rows.addView(t); continue; }
                    final String fix = x[3]; LinearLayout r = new LinearLayout(a); r.setOrientation(LinearLayout.HORIZONTAL); r.setGravity(Gravity.CENTER_VERTICAL);
                    r.addView(t, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
                    r.addView(a.button("Fix", 0xFF238636, v -> fix(fix)), new LinearLayout.LayoutParams(a.dp(84), ViewGroup.LayoutParams.WRAP_CONTENT));
                    rows.addView(r);
                }
                a.ui.removeCallbacks(again); if (showing) a.ui.postDelayed(again, 8000);
            });
        });
    }

    void fix(String what) {
        MainActivity.trace("surfing doctor: fix " + what);
        if ("signin".equals(what)) { a.signIn(); return; }
        if ("own".equals(what)) { final ScreenActivity sc = ScreenActivity.on; if (sc != null) sc.runOnUiThread(sc::finish); a.ui.postDelayed(() -> { a.ownRestore(); a.ui.postDelayed(this::check, 6000); }, 1200); return; }
        if ("reset".equals(what)) { a.tab(10); a.state.completeReset(); return; }
        if ("harness".equals(what)) { a.showDesktop(false); a.ui.postDelayed(this::check, 9000); return; }
        if ("rows".equals(what)) { a.tv.dropRows(); a.tv.ensureRows(); a.ui.postDelayed(this::check, 6000); return; }
        if ("overlay".equals(what)) { try { a.startActivity(new android.content.Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION, android.net.Uri.parse("package:" + a.getPackageName()))); } catch (Throwable ignored) { } return; }
        a.state.own.execute(() -> {
            if ("reload".equals(what)) a.tv.load();
            else if ("touch".equals(what)) {
                // added to whatever other apps have switched on (a dictation keyboard has its own service there): never replaced
                if (a.adb.connected() || a.adb.connect() == null) {
                    String cur = a.phone.sh("settings get secure enabled_accessibility_services").trim(); if ("null".equals(cur)) cur = "";
                    final String mine = a.getPackageName() + "/" + Touch.class.getName();
                    // After an app update Android keeps the service in its list but no longer runs it: it is taken out and put
                    // back, which starts it. The other apps' entries stay exactly as they are.
                    StringBuilder others = new StringBuilder(); for (String e : cur.split(":")) if (!e.isEmpty() && !e.equals(mine)) others.append(others.length() > 0 ? ":" : "").append(e);
                    if (cur.contains(mine)) { a.phone.sh("settings put secure enabled_accessibility_services '" + others + "'"); Phone.pause(1500); }
                    a.phone.sh("settings put secure enabled_accessibility_services '" + (others.length() == 0 ? mine : others + ":" + mine) + "'; settings put secure accessibility_enabled 1");
                    Phone.pause(3000);
                } else MainActivity.trace("surfing doctor: no hold on the phone, the touch service cannot be switched on from here");
            }
            check();
        });
    }

    /** Re-opens the agent the page already shows (nothing changes on screen) and looks whether the page still answers with it. */
    void test() {
        if (a.ownScreen()) { testState = "ok"; testResult = "not needed with our own screen: a switch is a direct load, and the row above says whether it loaded"; check(); return; }
        testState = "mut"; testResult = "running…"; check();
        a.state.own.execute(() -> {
            final String base = a.addr();
            try {
                State.Page before = one(base);
                if (before == null) { testState = "bad"; testResult = "not run: not exactly one page is listening"; return; }
                if (before.agent.isEmpty()) { testState = "amb"; testResult = "not run: the page shows no agent right now (a dashboard view?)"; return; }
                String repoId = before.agent; for (String[] g : new ArrayList<>(a.tv.allAgents)) if (g[3].equals(before.src) && (g[0].equals(before.agent) || g[1].equals(before.agent))) repoId = g[0];
                boolean sent = a.command(base, "open-agent", "self".equals(before.src) ? "{\"repoId\":\"" + repoId + "\"}" : "{\"repoId\":\"" + repoId + "\",\"sourceId\":\"" + before.src + "\"}", before.src);
                if (!sent) { testState = "bad"; testResult = "the harness did not take the order"; return; }
                Phone.pause(7000);
                State.Page after = one(base);
                boolean ok = after != null && after.src.equals(before.src) && after.agent.equals(before.agent) && after.seenAgo <= 6;
                testState = ok ? "ok" : "bad";
                testResult = ok ? "order accepted; 7 s later the page on the " + after.machine + " still answers and shows " + a.state.what(after) + " (" + new java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.US).format(new java.util.Date()) + ")"
                    : after == null ? "after the order no single page was listening any more" : "after the order the page shows " + a.state.what(after) + " on the " + after.machine;
                MainActivity.trace("surfing doctor: test switch -> " + testResult);
            } catch (Throwable e) { testState = "bad"; testResult = "failed: " + e; }
            finally { check(); }
        });
    }
    State.Page one(String base) throws Exception {
        List<State.Page> live = new ArrayList<>();
        for (State.Page p : a.state.pages(base, "self", "home PC")) if (p.seenAgo <= 12) live.add(p);
        try {
            org.json.JSONArray ms = new org.json.JSONObject(a.body(base + "/api/arch/fleet/status", base)).optJSONArray("machines");
            for (int i = 0; ms != null && i < ms.length(); i++) { org.json.JSONObject m = ms.getJSONObject(i); if (m.optBoolean("self") || !m.optBoolean("reachable") || m.optString("sourceId").isEmpty()) continue; try { for (State.Page p : a.state.pages(base, m.optString("sourceId"), m.optString("machine"))) if (p.seenAgo <= 12) live.add(p); } catch (Throwable ignored) { } }
        } catch (Throwable ignored) { }
        return live.size() == 1 ? live.get(0) : null;
    }
}
