package desk.glasses;

import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

/**
 * The State tab: what the switching mechanism is doing RIGHT NOW, read from the machines themselves, and the complete
 * reset. Switching (the TV tab) sends orders; this tab is where one sees whether they can arrive at all:
 *   - which page calls itself "glasses", on which machine, what it shows, when it was last heard from
 *   - what is waiting in the home PC's list of orders
 *   - what the app itself believes, and its last switches (its diary)
 * and the buttons that are not surfing: the complete reset, the PC's desktop, the call to the office.
 */
final class State {
    final MainActivity a;
    State(MainActivity a) { this.a = a; }

    /** This tab's and the doctor's own queue: the app's shared one runs the jobs a reset WAITS for (opening the browser in
     *  the glasses); waiting on it from inside it kept that job from ever starting (seen 2026-12-30). */
    final java.util.concurrent.ExecutorService own = java.util.concurrent.Executors.newCachedThreadPool();
    LinearLayout body, resetLog; TextView verdict; Button pcBtn, ownBtn, splitBtn; volatile boolean showing, resetting; final Runnable again = this::refresh;

    View build() {
        ScrollView sv = new ScrollView(a);
        LinearLayout root = new LinearLayout(a); root.setOrientation(LinearLayout.VERTICAL); root.setPadding(a.dp(10), a.dp(6), a.dp(10), a.dp(16)); sv.addView(root);
        verdict = a.text("Reading…", 17, MainActivity.MUT, true); verdict.setPadding(a.dp(12), a.dp(12), a.dp(12), a.dp(12)); verdict.setBackground(a.box(MainActivity.PANEL, MainActivity.LINE, 14)); a.add(root, verdict);
        Button reset = a.button("⟲  Complete reset", 0xFF8B3A3A, v -> completeReset());
        a.add(root, reset);
        a.add(root, a.text("Empties the waiting orders, closes Chrome in the glasses with every page in it, opens ONE fresh harness page at home, and checks that exactly one page is listening.", 12, MainActivity.MUT, false));
        resetLog = new LinearLayout(a); resetLog.setOrientation(LinearLayout.VERTICAL); root.addView(resetLog);
        pcBtn = a.button("🖥  PC desktop in the glasses", 0xFF1F4F7D, v -> { boolean to = !a.desktopShowing; a.showDesktop(to); if (to) a.tab(9); });
        a.add(root, a.row(pcBtn, a.button("📞  Call the office", 0xFF6E40C9, v -> a.callOffice())));
        ownBtn = a.button("", 0xFF24303D, v -> a.setOwnScreen(!a.ownScreen()));
        a.add(root, ownBtn);
        splitBtn = a.button("", 0xFF24303D, v -> { if (a.ownScreen()) a.setOwnSplit(!a.ownSplit()); });
        a.add(root, splitBtn);
        a.add(root, a.text("Trial. Our own screen shows the pages itself: a switch loads the agent's address directly, with no orders passed through Chrome. Chrome stays underneath; this button goes back to it.", 12, MainActivity.MUT, false));
        body = new LinearLayout(a); body.setOrientation(LinearLayout.VERTICAL); root.addView(body);
        return sv;
    }
    void button() { a.ui.post(() -> { if (splitBtn != null) { splitBtn.setText(!a.ownScreen() ? "Split screen: needs our own screen" : a.ownSplit() ? "Split: agent 80 % + " + a.prefs.getString("ownSideName", "dashboard") + " 20 %  ·  tap for the agent alone" : "Agent alone  ·  tap for the split (agent 80 % + dashboard 20 %)"); splitBtn.setBackground(a.box(a.ownScreen() && a.ownSplit() ? 0xFF6E40C9 : 0xFF24303D, 0, 12)); } if (ownBtn != null) { ownBtn.setText(a.ownScreen() ? "Glasses show: OUR OWN SCREEN (trial)  ·  tap for Chrome" : "Glasses show: Chrome  ·  tap for our own screen (trial)"); ownBtn.setBackground(a.box(a.ownScreen() ? 0xFF238636 : 0xFF24303D, 0, 12)); } if (pcBtn != null) { pcBtn.setText(a.desktopShowing ? "⬅  Back to the harness" : "🖥  PC desktop in the glasses"); pcBtn.setBackground(a.box(a.desktopShowing ? 0xFF238636 : 0xFF1F4F7D, 0, 12)); } }); }
    void show() { showing = true; button(); a.ui.removeCallbacks(again); refresh(); }
    void hide() { showing = false; a.ui.removeCallbacks(again); }

    // ---- reading the machines ----
    static final class Page { String machine, src, url, agent, view; long seenAgo; }
    static String ago(long s) { return s < 2 ? "just now" : s < 90 ? s + " s ago" : s < 5400 ? (s / 60) + " min ago" : (s / 3600) + " h ago"; }
    List<Page> pages(String base, String src, String machine) throws Exception {
        List<Page> out = new ArrayList<>(); long now = System.currentTimeMillis();
        String t = a.body(base + ("self".equals(src) ? "/api/remote/screens" : "/api/remote/relay/" + java.net.URLEncoder.encode(src, "UTF-8") + "/remote/screens"), base);
        if (t.isEmpty()) return out;
        org.json.JSONArray arr = new org.json.JSONArray(t);
        for (int i = 0; i < arr.length(); i++) {
            org.json.JSONObject o = arr.getJSONObject(i); if (!"glasses".equals(o.optString("name"))) continue;
            Page p = new Page(); p.machine = machine; p.src = src; p.url = o.optString("url"); p.agent = o.optString("activeAgent"); p.view = o.optString("view"); p.seenAgo = Math.max(0, (now - o.optLong("seenAt")) / 1000); out.add(p);
        }
        return out;
    }
    String agentName(String src, String repoId) {
        if (repoId == null || repoId.isEmpty()) return "";
        try { if (a.tv != null) for (String[] g : new ArrayList<>(a.tv.allAgents)) if (g[0].equals(repoId) && g[3].equals(src)) return g[1]; } catch (Throwable ignored) { }   // the list is rebuilt on another thread now and then
        return repoId.matches("[0-9a-f]{32}") ? repoId.substring(0, 8) + "…" : repoId;   // a page reports its agent by name: shown as it is
    }
    String what(Page p) {
        if (p.url.contains("/events-feed/manage")) return "the dashboard";
        String n = agentName(p.src, p.agent);
        return n.isEmpty() ? "the harness (no agent open)" : n;
    }

    void refresh() {
        if (!showing) return;
        own.execute(() -> {
            final String base = a.addr(); final List<String[]> rows = new ArrayList<>(); String head; int col;
            try {
                if (a.ownScreen()) {
                    // the app's own screen: there is nothing to look up on any machine, the app holds the page itself
                    final ScreenActivity sc = ScreenActivity.on; final boolean plugged = a.glassesDisplay() >= 0;
                    if (!plugged) { head = "The glasses are not plugged in (or their screen is off)"; col = MainActivity.AMB; }
                    else if (sc == null) { head = "Our own screen is not on the glasses yet\nSwitch to an agent on the TV tab, or tap the trial button twice"; col = MainActivity.AMB; }
                    else if (sc.state.startsWith("failed")) { head = "✗ The page did not load\n" + ScreenActivity.brief(sc.shownUrl) + "\n" + sc.state; col = MainActivity.BAD; }
                    else { head = ("showing".equals(sc.state) ? "✓ Our own screen shows\n" : "… Loading\n") + ScreenActivity.brief(sc.shownUrl); col = "showing".equals(sc.state) ? MainActivity.OK : MainActivity.AMB; }
                    rows.add(new String[] { "h", "OUR OWN SCREEN (TRIAL)" });
                    if (sc != null) { rows.add(new String[] { "mut", "pages kept loaded: " + sc.pages.size() + " (" + String.join(", ", sc.pages.keySet()).replaceAll("[0-9a-f]{26,}", "another machine") + ")" }); rows.add(new String[] { "mut", "on display " + sc.displayId() + " · " + sc.state }); }
                }
                else if (!a.signedIn(base)) { head = "This app is not signed in to the harness: Doctor → Harness → Fix"; col = MainActivity.BAD; }
                else {
                    // 1. pages that call themselves "glasses": at home first, then on every other machine that answers
                    List<Page> found = new ArrayList<>(pages(base, "self", "home PC"));
                    java.util.Map<String, String> machines = new java.util.LinkedHashMap<>();
                    try {
                        org.json.JSONArray ms = new org.json.JSONObject(a.body(base + "/api/arch/fleet/status", base)).optJSONArray("machines");
                        for (int i = 0; ms != null && i < ms.length(); i++) { org.json.JSONObject m = ms.getJSONObject(i); if (!m.optBoolean("self") && m.optBoolean("reachable") && !m.optString("sourceId").isEmpty()) machines.put(m.optString("sourceId"), m.optString("machine")); }
                    } catch (Throwable ignored) { }
                    for (java.util.Map.Entry<String, String> m : machines.entrySet()) try { found.addAll(pages(base, m.getKey(), m.getValue())); } catch (Throwable ignored) { }
                    List<Page> live = new ArrayList<>(); for (Page p : found) if (p.seenAgo <= 12) live.add(p);
                    boolean desk = a.desktopShowing, plugged = a.glassesDisplay() >= 0;
                    if (!plugged) { head = "The glasses are not plugged in"; col = MainActivity.AMB; }
                    else if (live.size() == 1) { Page p = live.get(0); head = "✓ One page is listening\non the " + p.machine + " · shows " + what(p); col = MainActivity.OK; }
                    else if (live.size() > 1) { head = "✗ " + live.size() + " pages call themselves “glasses”\nOrders can land on the wrong one: Complete reset"; col = MainActivity.BAD; }
                    else if (desk) { head = "The PC desktop is showing\nIt takes no orders; a switch brings the harness back first"; col = MainActivity.AMB; }
                    else { head = "✗ Nothing is listening in the glasses\nA switch would go nowhere: Complete reset"; col = MainActivity.BAD; }
                    rows.add(new String[] { "h", "PAGES CALLING THEMSELVES “GLASSES”" });
                    if (found.isEmpty()) rows.add(new String[] { "bad", "none, on any of the " + (machines.size() + 1) + " machines that answer" });
                    for (Page p : found) rows.add(new String[] { p.seenAgo <= 12 ? "ok" : "mut", p.machine + " · " + what(p) + "\n     heard from " + ago(p.seenAgo) + (p.seenAgo > 12 ? " (gone, still listed for a moment)" : "") });

                    // 2. the home PC's list of orders
                    rows.add(new String[] { "h", "ORDERS IN THE HOME PC'S LIST" });
                    try {
                        org.json.JSONObject r = new org.json.JSONObject(a.body(base + "/api/remote/commands?after=0", base)); org.json.JSONArray cs = r.optJSONArray("commands"); long now = System.currentTimeMillis();
                        int fresh = 0, old = 0; List<String> lines = new ArrayList<>();
                        for (int i = 0; cs != null && i < cs.length(); i++) {
                            org.json.JSONObject c = cs.getJSONObject(i); long age = Math.max(0, (now - c.optLong("at")) / 1000); if (age <= 45) fresh++; else old++;
                            if (i >= cs.length() - 4) { org.json.JSONObject args = c.optJSONObject("args"); String tgt = args == null ? "" : !args.optString("repoId").isEmpty() ? agentName(args.optString("sourceId").isEmpty() ? "self" : args.optString("sourceId"), args.optString("repoId")) : !args.optString("preset").isEmpty() ? "a dashboard view" : args.optString("url").contains("pc-desktop") ? "PC desktop" : !args.optString("url").isEmpty() ? "another machine" : ""; lines.add("#" + c.optInt("seq") + "  " + c.optString("type") + (tgt.isEmpty() ? "" : " → " + tgt) + "  ·  " + ago(age)); }
                        }
                        rows.add(new String[] { fresh > 3 ? "amb" : "ok", fresh + " from the last 45 s" + (fresh > 3 ? " (many presses in a row?)" : "") });
                        rows.add(new String[] { old > 0 ? "mut" : "ok", old + " older (a page at home skips these; an older page on another machine would still run its own)" });
                        for (String l : lines) rows.add(new String[] { "mut", l });
                    } catch (Throwable e) { rows.add(new String[] { "bad", "could not be read" }); }

                    // 3. what this app believes
                    rows.add(new String[] { "h", "WHAT THIS APP BELIEVES" });
                    String on = a.tv == null ? "self" : a.tv.screenOn; String onName = "self".equals(on) ? "home PC" : machines.containsKey(on) ? machines.get(on) : "another machine";
                    boolean agree = live.size() == 1 && live.get(0).src.equals(on);
                    rows.add(new String[] { live.isEmpty() || agree ? "ok" : "amb", "the screen is on the " + onName + (live.size() == 1 && !agree ? "\n     really: " + live.get(0).machine + " (it looks again before the next switch)" : "") });
                    rows.add(new String[] { "mut", "next message goes to: " + (a.desktopShowing ? "the PC (typed there)" : a.tv != null && a.tv.archTarget ? "the arch agent" : a.tv != null ? a.tv.who() : "?") });
                }
            } catch (Throwable e) { head = "The harness could not be read: " + e.getClass().getSimpleName(); col = MainActivity.BAD; }
            // the list laid over the glasses while surfing
            if (a.tv != null) {
                final Tv tv = a.tv; rows.add(new String[] { "h", "SURFING LIST (" + Tv.MODES[Math.max(0, tv.mode)].toUpperCase() + ")" });
                if (tv.mode <= 0) rows.add(new String[] { "ok", "All agents mode: the big name is shown, no list page is used" });
                else {
                    boolean have = tv.bw != null && !tv.pageRows.isEmpty();
                    rows.add(new String[] { tv.bw != null ? "ok" : "bad", tv.bw != null ? "list page loaded " + ago((System.currentTimeMillis() - tv.rowsBuiltAt) / 1000) : "no list page: " + tv.rowsWhy });
                    rows.add(new String[] { have ? "ok" : "bad", have ? tv.pageRows.size() + " rows, last read " + ago(tv.rowsReadAt == 0 ? 0 : (System.currentTimeMillis() - tv.rowsReadAt) / 1000) : "no rows yet: " + tv.rowsWhy });
                }
                rows.add(new String[] { "mut", "on the glasses right now: " + (tv.rowsOnScreen ? "the list, picked row: " + tv.rowsPicked : tv.pending ? "the big letters" : "nothing (no choice open)") });
                rows.add(new String[] { tv.lastBanner.startsWith("letters") ? "amb" : "mut", "last shown while surfing: " + tv.lastBanner });
            }
            // 4. the app's own diary
            rows.add(new String[] { "h", "LAST SWITCHES (THIS APP'S DIARY)" });
            for (String l : tail(8)) rows.add(new String[] { l.contains("NOT sent") || l.contains("did not") ? "bad" : "mut", l });
            final String h = head; final int c = col;
            a.ui.post(() -> {
                verdict.setText(h); verdict.setTextColor(c);
                body.removeAllViews();
                for (String[] r : rows) {
                    if ("h".equals(r[0])) { TextView t = a.text(r[1], 12, MainActivity.MUT, true); t.setPadding(0, a.dp(16), 0, a.dp(4)); body.addView(t); continue; }
                    TextView t = a.text(("ok".equals(r[0]) ? "✓  " : "bad".equals(r[0]) ? "✗  " : "amb".equals(r[0]) ? "!  " : "    ") + r[1], 14, "ok".equals(r[0]) ? MainActivity.OK : "bad".equals(r[0]) ? MainActivity.BAD : "amb".equals(r[0]) ? MainActivity.AMB : MainActivity.TX, false);
                    t.setPadding(0, a.dp(3), 0, a.dp(3)); body.addView(t);
                }
                a.ui.removeCallbacks(again); if (showing) a.ui.postDelayed(again, resetting ? 2000 : 5000);
            });
        });
    }
    List<String> tail(int n) {
        List<String> out = new ArrayList<>();
        try { java.io.File f = MainActivity.traceFile; if (f != null && f.exists()) { java.util.Scanner sc = new java.util.Scanner(f, "UTF-8"); while (sc.hasNextLine()) { out.add(sc.nextLine()); if (out.size() > n) out.remove(0); } sc.close(); } } catch (Throwable ignored) { }
        if (out.isEmpty()) out.add("nothing yet");
        java.util.Collections.reverse(out); return out;
    }

    // ---- the complete reset ----
    void step(String state, String s) { MainActivity.trace("reset: " + s); a.ui.post(() -> { TextView t = a.text(("ok".equals(state) ? "✓  " : "bad".equals(state) ? "✗  " : "amb".equals(state) ? "!  " : "…  ") + s, 14, "ok".equals(state) ? MainActivity.OK : "bad".equals(state) ? MainActivity.BAD : "amb".equals(state) ? MainActivity.AMB : MainActivity.MUT, false); t.setPadding(0, a.dp(3), 0, a.dp(3)); resetLog.addView(t); }); }
    void completeReset() {
        if (resetting) return; resetting = true; resetLog.removeAllViews();
        // 1. this app forgets what it believed, and anything half chosen
        if (a.tv != null) { a.tv.cancel(); a.tv.screenOn = "self"; a.tv.movedAt = 0; a.tv.archTarget = false; }
        a.desktopShowing = false; button(); if (a.tv != null) a.tv.desktopBtn();
        step("ok", "This app forgot where it believed the screen was");
        if (a.ownScreen()) {
            // our own screen: the reset is closing it and opening it again on the home agent
            own.execute(() -> { try {
                final ScreenActivity old = ScreenActivity.on; if (old != null) old.runOnUiThread(old::finish);
                step("ok", "Our own screen closed with every page in it"); Phone.pause(1500);
                if (a.glassesDisplay() < 0) { step("bad", "The glasses are not plugged in (or their screen is off): plug them in and reset again"); return; }
                ScreenActivity.wantUrl = null; String e = a.ownOpenAgent("self", MainActivity.REPO, "Claude Web (this app)");
                if (e != null) { step("bad", e); return; }
                for (int i = 0; i < 30; i++) { Phone.pause(1000); final ScreenActivity sc = ScreenActivity.on; if (sc != null && "showing".equals(sc.state)) { step("ok", "Our own screen shows the home agent: reset complete"); return; } if (sc != null && sc.state.startsWith("failed")) { step("bad", "The page did not load: " + sc.state); return; } }
                step("bad", "The page did not finish loading within 30 s");
            } finally { resetting = false; a.ui.post(this::refresh); } });
            return;
        }
        own.execute(() -> {
            final String base = a.addr();
            try {
                if (!a.signedIn(base)) { step("bad", "Not signed in to the harness: Doctor → Harness → Fix, then reset again"); return; }
                // 2. the waiting orders are thrown away: at home, and on every machine that can do it
                int code = a.post(base + "/api/remote/reset", base, "{}");
                if (code == 200) step("ok", "The home PC's list of waiting orders is empty");
                else step("amb", "The home PC cannot empty its list yet (it needs its next update). Orders older than 45 s are skipped anyway; younger ones could still run once.");
                int did = 0, all = 0;
                try {
                    org.json.JSONArray ms = new org.json.JSONObject(a.body(base + "/api/arch/fleet/status", base)).optJSONArray("machines");
                    for (int i = 0; ms != null && i < ms.length(); i++) { org.json.JSONObject m = ms.getJSONObject(i); if (m.optBoolean("self") || !m.optBoolean("reachable") || m.optString("sourceId").isEmpty()) continue; all++; if (a.post(base + "/api/remote/relay/" + java.net.URLEncoder.encode(m.optString("sourceId"), "UTF-8") + "/remote/reset", base, "{}") == 200) did++; }
                } catch (Throwable ignored) { }
                if (all > 0) step(did == all ? "ok" : "amb", did + " of " + all + " other machines emptied their lists" + (did < all ? " (the others run an older harness and keep theirs)" : ""));
                // 3. Chrome in the glasses is closed with every page in it, and ONE fresh page is opened at home
                if (a.glassesDisplay() < 0) { step("bad", "The glasses are not plugged in: plug them in and reset again"); return; }
                step("run", "Closing Chrome in the glasses and opening one fresh harness page…");
                a.ui.post(() -> a.resetScreen());
                // 4. the proof, from the machines: exactly one page listening, at home
                Phone.pause(6000);
                int one = 0; List<Page> live = new ArrayList<>();
                for (int i = 0; i < 55; i++) {   // up to two minutes: over mobile data a fresh Chrome, the sign-in hop and the page take about one
                    if (i == 20) step("run", "Still waiting for the fresh page to report in (a slow line takes about a minute)…");
                    live.clear(); try { for (Page p : pages(base, "self", "home PC")) if (p.seenAgo <= 8) live.add(p); } catch (Throwable ignored) { }
                    if (live.size() == 1) { if (++one >= 2) break; } else one = 0;
                    Phone.pause(2000);
                }
                if (live.size() == 1) step("ok", "Exactly one page is listening, at home: reset complete");
                else if (live.isEmpty()) step("bad", "No page reported in at home within two minutes. Look at the glasses (a sign-in box?), then Doctor → Harness → Fix.");
                else step("bad", live.size() + " pages are listening at home. Reset once more.");
            } finally { resetting = false; a.ui.post(this::refresh); }
        });
    }
}
