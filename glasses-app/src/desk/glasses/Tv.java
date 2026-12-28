package desk.glasses;

import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

/**
 * The TV tab (an experiment for the remote): the harness driven by feel, without looking at the phone.
 *   top     the Mouse's touchpad
 *   purple  (left)  swipe up / down: the dashboard's saved views (the arch side), one after the other
 *   green   (right) swipe up / down: the agents, like TV channels
 *   bottom  the app's own swipe bar, as on every tab
 * The two strips have different colours so they tell apart at the edge of the eye. Each shows what it is on.
 */
final class Tv {
    static final int VIEWS = 0xFF5B3FA6, AGENTS = 0xFF0E7A5F;
    final MainActivity a;
    final List<String[]> agents = new ArrayList<>(), views = new ArrayList<>();   // { id, name }
    int ai = -1, vi = -1; TextView agentLbl, viewLbl; volatile long loadedAt;

    Tv(MainActivity a) { this.a = a; }

    View build() {
        LinearLayout root = new LinearLayout(a); root.setOrientation(LinearLayout.VERTICAL); root.setPadding(a.dp(8), a.dp(4), a.dp(8), a.dp(4)); root.setBackgroundColor(MainActivity.BG);
        Mouse.Pad pad = a.mouse.new Pad(a); pad.setBackground(a.box(MainActivity.PANEL, MainActivity.LINE, 16));
        // the same scroll strip as on the Mouse tab, to the right of the pad
        Mouse.ScrollStrip scroll = a.mouse.new ScrollStrip(a); scroll.setBackground(a.box(0xFF1B2533, MainActivity.LINE, 16));
        LinearLayout pads = new LinearLayout(a); pads.setOrientation(LinearLayout.HORIZONTAL);
        pads.addView(pad, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 5));
        LinearLayout.LayoutParams sl = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1); sl.setMargins(a.dp(6), 0, 0, 0); pads.addView(scroll, sl);
        root.addView(pads, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        // the two swipe areas side by side under the pad: purple left (dashboard views), green right (agents). Swipe UP = the next one.
        LinearLayout pair = new LinearLayout(a); pair.setOrientation(LinearLayout.HORIZONTAL);
        viewLbl = strip(pair, VIEWS, "dashboard\nviews", d -> step(views, false, d));
        agentLbl = strip(pair, AGENTS, "agents", d -> step(agents, true, d));
        LinearLayout.LayoutParams pl = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, a.dp(210)); pl.setMargins(0, a.dp(6), 0, 0); root.addView(pair, pl);
        return root;
    }
    interface Swipe { void go(int dir); }
    TextView strip(LinearLayout root, int color, String label, Swipe s) {
        final TextView t = a.text("⌃\n" + label + "\n⌄", 16, 0xFFFFFFFF, true); t.setGravity(Gravity.CENTER); t.setMaxLines(6); t.setPadding(a.dp(6), 0, a.dp(6), 0); t.setBackground(a.box(color, 0, 16));
        t.setOnTouchListener(new View.OnTouchListener() { float y0; public boolean onTouch(View v, MotionEvent e) {
            if (e.getActionMasked() == MotionEvent.ACTION_DOWN) y0 = e.getY();
            else if (e.getActionMasked() == MotionEvent.ACTION_UP) {
                float dy = e.getY() - y0;
                if (Math.abs(dy) > a.dp(28)) s.go(dy < 0 ? 1 : -1);                         // swipe up = the next one, down = the one before
                else s.go(e.getY() < v.getHeight() / 2f ? 1 : -1);                           // a tap: upper half next, lower half previous
            }
            return true; } });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1); lp.setMargins(a.dp(3), 0, a.dp(3), 0); root.addView(t, lp);
        return t;
    }

    /** Called when the tab is shown: the pointer, and the two lists (kept for a minute). */
    void show() { a.mouse.show(); if (System.currentTimeMillis() - loadedAt > 60000) a.work.execute(this::load); }
    void load() {
        try {
            final String base = a.addr();
            org.json.JSONArray dock = new org.json.JSONArray(a.body(base + "/api/dock", base));
            org.json.JSONArray repos = new org.json.JSONArray(a.body(base + "/api/repos", base));
            java.util.Map<String, String> names = new java.util.HashMap<>();
            for (int i = 0; i < repos.length(); i++) names.put(repos.getJSONObject(i).optString("id"), repos.getJSONObject(i).optString("name"));
            List<String[]> ag = new ArrayList<>();
            for (int i = 0; i < dock.length(); i++) { org.json.JSONObject o = dock.getJSONObject(i); String id = o.optString("repoId"); if (id.isEmpty()) continue; String n = o.optString("repoName"); if (n.isEmpty()) n = names.containsKey(id) ? names.get(id) : id; ag.add(new String[] { id, n }); }
            List<String[]> vw = new ArrayList<>();
            org.json.JSONArray ps = new org.json.JSONObject(a.body(base + "/api/settings/view-presets", base)).optJSONArray("presets");
            for (int i = 0; ps != null && i < ps.length(); i++) vw.add(new String[] { ps.getJSONObject(i).optString("id"), ps.getJSONObject(i).optString("name") });
            // where the screen is now, so the first swipe goes to the neighbour of what is showing
            int cur = -1;
            try { org.json.JSONArray sc = new org.json.JSONArray(a.body(base + "/api/remote/screens", base)); for (int i = 0; i < sc.length(); i++) { String act = sc.getJSONObject(i).optString("activeAgent"); for (int k = 0; k < ag.size(); k++) if (ag.get(k)[0].equals(act)) cur = k; } } catch (Throwable ignored) { }
            final int c = cur;
            a.ui.post(() -> {
                agents.clear(); agents.addAll(ag); views.clear(); views.addAll(vw); if (c >= 0) ai = c; loadedAt = System.currentTimeMillis();
                agentLbl.setText(agents.isEmpty() ? "no agents (is the app signed in? Harness → Fix)" : ai >= 0 ? "⌃\n" + agents.get(ai)[1] + "\n⌄" : "⌃\nagents (" + agents.size() + ")\n⌄");
                viewLbl.setText(views.isEmpty() ? "no saved dashboard views" : vi >= 0 ? "⌃\n" + views.get(vi)[1] + "\n⌄" : "⌃\ndashboard views (" + views.size() + ")\n⌄");
            });
        } catch (Throwable e) { android.util.Log.e("GlassesDesk", "tv load", e); a.ui.post(() -> agentLbl.setText("could not read the harness: Harness → Fix")); }
    }
    void step(List<String[]> list, boolean isAgents, int dir) {
        if (list.isEmpty()) { a.work.execute(this::load); return; }
        int i = isAgents ? ai : vi; i = i < 0 ? (dir > 0 ? 0 : list.size() - 1) : ((i + dir) % list.size() + list.size()) % list.size();
        if (isAgents) ai = i; else vi = i;
        final String[] it = list.get(i);
        (isAgents ? agentLbl : viewLbl).setText("⌃\n" + it[1] + "\n⌄");
        final String base = a.addr();
        a.work.execute(() -> {
            boolean ok = isAgents ? a.command(base, "open-agent", "{\"repoId\":\"" + it[0] + "\"}") : a.command(base, "open-view", "{\"view\":\"status\",\"preset\":\"" + it[0] + "\"}");
            if (!ok) a.ui.post(() -> (isAgents ? agentLbl : viewLbl).setText(it[1] + "\n(not sent: Harness → Fix)"));
        });
    }
}
