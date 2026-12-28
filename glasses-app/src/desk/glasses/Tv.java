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
 *   bottom  instead of the app's swipe bar: Dictate, a box, Send: a message to the agent that is showing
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
        // one press straight to this repo's own agent (Claude Web, the one that builds the harness and this app), wherever the channels stand
        android.widget.Button home = a.button("★  Claude Web", 0xFFC96442, v -> goHome()); home.setTextSize(16);
        LinearLayout.LayoutParams hl = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, a.dp(52)); hl.setMargins(a.dp(3), a.dp(6), a.dp(3), 0); root.addView(home, hl);
        // where the app's swipe bar sits on the other tabs: on this one, write to the agent that is showing. Dictate or type, then Send.
        LinearLayout comp = new LinearLayout(a); comp.setOrientation(LinearLayout.HORIZONTAL); comp.setGravity(Gravity.CENTER_VERTICAL); comp.setBackground(a.box(MainActivity.PANEL, MainActivity.LINE, 14)); comp.setPadding(a.dp(6), a.dp(4), a.dp(6), a.dp(4));
        android.widget.Button mic = a.button("🎤", 0xFF6D28D9, v -> a.tvDictate()); mic.setTextSize(24);
        comp.addView(mic, new LinearLayout.LayoutParams(a.dp(64), ViewGroup.LayoutParams.MATCH_PARENT));
        box = new android.widget.EditText(a); box.setHint("Message the agent…"); box.setHintTextColor(MainActivity.MUT); box.setTextColor(MainActivity.TX); box.setTextSize(16); box.setMaxLines(4); box.setGravity(Gravity.TOP | Gravity.START); box.setBackground(null);
        // a tap calls the keyboard up (a dictation app such as Wispr Flow shows its button only with it), but the layout does not
        // move for it: only this message bar lifts to sit on top of the keyboard, and drops back when the keyboard goes.
        box.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE | android.text.InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        LinearLayout.LayoutParams bl = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1); bl.setMargins(a.dp(6), 0, a.dp(6), 0); comp.addView(box, bl);
        sendBtn = a.button("Send", 0xFF238636, v -> send()); sendBtn.setTextSize(17);
        comp.addView(sendBtn, new LinearLayout.LayoutParams(a.dp(84), ViewGroup.LayoutParams.MATCH_PARENT));
        bar = comp;
        LinearLayout.LayoutParams cl = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, a.dp(124)); cl.setMargins(0, a.dp(6), 0, 0); root.addView(comp, cl);
        return root;
    }
    android.widget.EditText box; android.widget.Button sendBtn;
    LinearLayout bar;
    /** The message bar rides on top of the keyboard while it is up; nothing else on the tab moves. */
    void lift(int px) { if (bar != null) { bar.setTranslationY(-px); bar.setElevation(px > 0 ? a.dp(10) : 0); } }
    /** What was dictated is added to the box, to be read (and corrected) before it is sent. */
    void heard(String said) { if (said == null || said.isEmpty()) return; String cur = box.getText().toString(); box.setText(cur.isEmpty() ? said : cur.replaceAll("\\s+$", "") + " " + said); box.setSelection(box.getText().length()); }
    void send() {
        final String msg = box.getText().toString().trim(); if (msg.isEmpty()) return;
        if (ai < 0 || ai >= agents.size()) { box.setHint("Swipe the green area to an agent first"); return; }
        final String[] ag = agents.get(ai); final String base = a.addr(); sendBtn.setEnabled(false); sendBtn.setText("…");
        a.work.execute(() -> {
            int code = 0;
            try {
                java.net.HttpURLConnection h = (java.net.HttpURLConnection) new java.net.URL(base + "/api/chat").openConnection(); h.setRequestMethod("POST"); h.setConnectTimeout(6000); h.setReadTimeout(8000);
                String c = android.webkit.CookieManager.getInstance().getCookie(base); if (c != null) h.setRequestProperty("Cookie", c);
                h.setRequestProperty("Content-Type", "application/json"); h.setRequestProperty("X-Repo-Id", ag[0]); h.setDoOutput(true);
                org.json.JSONObject j = new org.json.JSONObject().put("message", msg); if (!ag[2].isEmpty()) j.put("sessionId", ag[2]);
                h.getOutputStream().write(j.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8)); h.getOutputStream().close();
                code = h.getResponseCode(); h.disconnect();   // the answer is the run's stream; the run goes on at the harness without it
            } catch (Throwable e) { android.util.Log.e("GlassesDesk", "tv send", e); }
            final int cd = code;
            a.ui.post(() -> {
                sendBtn.setEnabled(true); sendBtn.setText("Send");
                if (cd == 200) { box.setText(""); box.setHint("Sent to " + ag[1] + " ✓"); }
                else box.setHint(cd == 409 ? ag[1] + " is busy: not sent" : cd == 401 || cd == 403 ? "Not signed in: Harness → Fix" : "Not sent (" + cd + "): Harness → Fix");
            });
        });
    }
    interface Swipe { void go(int dir); }
    void goHome() {
        int k = -1; for (int i = 0; i < agents.size(); i++) if (MainActivity.REPO.equals(agents.get(i)[0])) k = i;
        if (k < 0) { agentLbl.setText("⌃\nClaude Web\n⌄"); a.work.execute(() -> { load(); a.command(a.addr(), "open-agent", "{\"repoId\":\"" + MainActivity.REPO + "\"}"); }); return; }
        ai = k - 1; step(agents, true, 1);   // the same act as swiping onto it
    }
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
            for (int i = 0; i < dock.length(); i++) { org.json.JSONObject o = dock.getJSONObject(i); String id = o.optString("repoId"); if (id.isEmpty()) continue; String n = o.optString("repoName"); if (n.isEmpty()) n = names.containsKey(id) ? names.get(id) : id; ag.add(new String[] { id, n, o.optString("sessionId") }); }
            List<String[]> vw = new ArrayList<>();
            org.json.JSONArray ps = new org.json.JSONObject(a.body(base + "/api/settings/view-presets", base)).optJSONArray("presets");
            for (int i = 0; ps != null && i < ps.length(); i++) vw.add(new String[] { ps.getJSONObject(i).optString("id"), ps.getJSONObject(i).optString("name") });
            // where the screen is now, so the first swipe goes to the neighbour of what is showing
            int cur = -1;
            try { org.json.JSONArray sc = new org.json.JSONArray(a.body(base + "/api/remote/screens", base)); for (int i = 0; i < sc.length(); i++) { String act = sc.getJSONObject(i).optString("activeAgent"); for (int k = 0; k < ag.size(); k++) if (ag.get(k)[0].equals(act) || ag.get(k)[1].equals(act)) cur = k; } } catch (Throwable ignored) { }
            final int c = cur;
            a.ui.post(() -> {
                agents.clear(); agents.addAll(ag); views.clear(); views.addAll(vw); if (c >= 0) ai = c; loadedAt = System.currentTimeMillis(); if (ai >= 0 && ai < agents.size()) box.setHint("Message " + agents.get(ai)[1] + "…");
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
        (isAgents ? agentLbl : viewLbl).setText("⌃\n" + it[1] + "\n⌄"); if (isAgents) box.setHint("Message " + it[1] + "…");
        final String base = a.addr();
        a.work.execute(() -> {
            boolean ok = isAgents ? a.command(base, "open-agent", "{\"repoId\":\"" + it[0] + "\"}") : a.command(base, "open-view", "{\"view\":\"status\",\"preset\":\"" + it[0] + "\"}");
            if (!ok) a.ui.post(() -> (isAgents ? agentLbl : viewLbl).setText(it[1] + "\n(not sent: Harness → Fix)"));
        });
    }
}
