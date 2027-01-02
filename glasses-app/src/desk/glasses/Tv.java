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
        root.addView(a.mouse.controls());
        // the glasses come and go (they switch their screen off when taken off): the list for the banner is built again the
        // moment their screen is back, not at the first swipe, where it would still be loading and the big letters would show
        a.getSystemService(android.hardware.display.DisplayManager.class).registerDisplayListener(new android.hardware.display.DisplayManager.DisplayListener() {
            // not at once: for a moment after it appears the glasses' screen still changes its size (seen 2026-12-30: a list
            // laid over it in that moment was never drawn, although the app believed it was showing)
            public void onDisplayAdded(int id) { MainActivity.trace("screen " + id + " appeared (the glasses are back)"); a.ui.postDelayed(() -> { dropRows(); ensureRows(); a.ownRestore(); }, 4000); }
            public void onDisplayRemoved(int id) { MainActivity.trace("screen " + id + " went away (glasses off or unplugged)"); hideText(); bn = null; a.ui.post(Tv.this::ensureRows); }
            public void onDisplayChanged(int id) { }
        }, a.ui);
        // the two swipe areas side by side under the pad: purple left (dashboard views), green right (agents). Swipe UP = the next one.
        LinearLayout pair = new LinearLayout(a); pair.setOrientation(LinearLayout.HORIZONTAL);
        // a long press on the purple side: the split (agent 80 %, one dashboard view 20 %) on and off, on the app's own screen
        viewLbl = strip(pair, VIEWS, "dashboard\nviews", d -> step(views, false, d), () -> { if (!a.ownScreen()) { note("The split needs our own screen: State tab"); return; } a.setOwnSplit(!a.ownSplit()); note(a.ownSplit() ? "Split on: the purple side picks what is shown beside the agent" : "Split off: the agent has the whole screen"); });
        agentLbl = strip(pair, AGENTS, "agents", d -> step(agents, true, d), this::nextMode);   // a long press changes which agents are surfed
        LinearLayout.LayoutParams pl = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, a.dp(210)); pl.setMargins(0, a.dp(6), 0, 0); root.addView(pair, pl);
        // one press straight to this repo's own agent (Claude Web, the one that builds the harness and this app), wherever the channels stand
        android.widget.Button home = a.button("★  Claude Web", 0xFFC96442, v -> goHome()); home.setTextSize(16);
        // Only surfing lives on this tab. The reset, the PC's desktop and the office call are on the State tab.
        LinearLayout two = new LinearLayout(a); two.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams hm = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 3); hm.setMargins(0, 0, a.dp(6), 0); two.addView(home, hm);
        // the local app the agent's page renders (its Understanding app, a preview): on the whole screen of the glasses, and back
        appFullBtn = a.button("⛶ App full screen", 0xFF1F4F7D, v -> a.ownToggleApp());
        // and beside it: the agent's Understanding app, and the local app loaded again (after the agent rewrote it)
        final android.widget.Button und = a.button("💡 Under-\nstanding", 0xFF6E40C9, v -> a.ownUnderstanding()), again = a.button("⟳ App", 0xFF24303D, v -> a.ownRefreshApp()), page = a.button("⟳ Page", 0xFF7D3A1F, v -> a.ownRefreshPage()), nextApp = a.button("⇄ Next app", 0xFF24303D, v -> a.ownNextApp());
        for (android.widget.Button b : new android.widget.Button[] { home, appFullBtn, und, again, nextApp, page }) { b.setPadding(a.dp(3), a.dp(2), a.dp(3), a.dp(2)); b.setMaxLines(2); b.setAutoSizeTextTypeUniformWithConfiguration(9, 15, 1, android.util.TypedValue.COMPLEX_UNIT_SP); }
        LinearLayout.LayoutParams f1 = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 3); f1.setMargins(0, 0, a.dp(6), 0); two.addView(appFullBtn, f1);
        LinearLayout.LayoutParams f2 = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 3); f2.setMargins(0, 0, a.dp(6), 0); two.addView(und, f2);
        LinearLayout.LayoutParams f3 = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 2); f3.setMargins(0, 0, a.dp(6), 0); two.addView(nextApp, f3);
        LinearLayout.LayoutParams f4 = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 2); f4.setMargins(0, 0, a.dp(6), 0); two.addView(again, f4);
        two.addView(page, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 2));
        LinearLayout.LayoutParams hl = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, a.dp(52)); hl.setMargins(a.dp(3), a.dp(6), a.dp(3), 0); root.addView(two, hl);
        // where the app's swipe bar sits on the other tabs: on this one, write to the agent that is showing. Dictate or type, then Send.
        LinearLayout comp = new LinearLayout(a); comp.setOrientation(LinearLayout.HORIZONTAL); comp.setGravity(Gravity.CENTER_VERTICAL); comp.setBackground(a.box(MainActivity.PANEL, MainActivity.LINE, 14)); comp.setPadding(a.dp(6), a.dp(4), a.dp(6), a.dp(4));
        // the microphone: HOLD it and talk, release, and what was said stands in the middle of the glasses; then a swipe on
        // this bar decides (right = send, left = cancel, up = keep in the stash). Nothing here needs the eyes on the phone.
        mic = a.button("🎤", 0xFF6D28D9, v -> talkMode(!talkMode, true)); mic.setTextSize(24);   // a tap switches the bar: text box <-> talk
        comp.addView(mic, new LinearLayout.LayoutParams(a.dp(64), ViewGroup.LayoutParams.MATCH_PARENT));
        box = new android.widget.EditText(a); box.setHint("Message the agent…"); box.setHintTextColor(MainActivity.MUT); box.setTextColor(MainActivity.TX); box.setTextSize(16); box.setMaxLines(4); box.setGravity(Gravity.TOP | Gravity.START); box.setBackground(null);
        // a tap calls the keyboard up (a dictation app such as Wispr Flow shows its button only with it), but the layout does not
        // move for it: only this message bar lifts to sit on top of the keyboard, and drops back when the keyboard goes.
        box.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE | android.text.InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        LinearLayout.LayoutParams bl = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1); bl.setMargins(a.dp(6), 0, a.dp(6), 0); comp.addView(box, bl);
        // the flag, as beside the desktop's chat box: the text is kept in that agent's stash instead of being sent, for an idea
        // that comes while a prompt is still running. From there it is sent later, or a queue loop works through it.
        flag = a.button("⚑", 0xFFB7791F, v -> stash()); flag.setTextSize(22);
        LinearLayout.LayoutParams fl = new LinearLayout.LayoutParams(a.dp(54), ViewGroup.LayoutParams.MATCH_PARENT); fl.setMargins(0, 0, a.dp(6), 0); comp.addView(flag, fl);
        sendBtn = a.button("Send", 0xFF238636, v -> send()); sendBtn.setTextSize(17);
        comp.addView(sendBtn, new LinearLayout.LayoutParams(a.dp(74), ViewGroup.LayoutParams.MATCH_PARENT));
        // while a spoken message waits for its decision, the box and its buttons give way to one wide swipe area
        swipePad = a.text("", 15, 0xFFFFFFFF, true); swipePad.setGravity(Gravity.CENTER); swipePad.setMaxLines(3); swipePad.setBackground(a.box(0xFF3B2A6E, 0xFF8B5CF6, 12)); swipePad.setVisibility(View.GONE);
        // In talk mode this whole area is the button: HOLD it and talk, release. While a spoken message waits, a swipe on it
        // decides (right = send, left = cancel, up = keep in the stash) and a hold says it again.
        swipePad.setOnTouchListener(new View.OnTouchListener() { float x0, y0; boolean moved; final Runnable again = () -> { if (!moved && !holding) { talking(true); talkStart(); } };
            public boolean onTouch(View v, MotionEvent e) {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN: x0 = e.getRawX(); y0 = e.getRawY(); moved = false;
                    if (draft == null) { talking(true); talkStart(); } else a.ui.postDelayed(again, 350);   // with a message waiting, a short touch may be the start of a swipe
                    break;
                case MotionEvent.ACTION_MOVE: if (Math.abs(e.getRawX() - x0) > a.dp(22) || Math.abs(e.getRawY() - y0) > a.dp(22)) { moved = true; a.ui.removeCallbacks(again); } break;
                case MotionEvent.ACTION_UP: case MotionEvent.ACTION_CANCEL:
                    a.ui.removeCallbacks(again);
                    if (holding) { talking(false); talkEnd(); }
                    else if (draft != null) { float dx = e.getRawX() - x0, dy = e.getRawY() - y0;
                        if (dx > a.dp(40) && Math.abs(dx) > Math.abs(dy)) decide(1); else if (dx < -a.dp(40) && Math.abs(dx) > Math.abs(dy)) undoPart(); else if (dy < -a.dp(40)) decide(0); else if (dy > a.dp(40)) decide(-1); }
                    break;
            }
            return true; } });
        LinearLayout.LayoutParams pl2 = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1); pl2.setMargins(a.dp(6), 0, 0, 0); comp.addView(swipePad, pl2);
        talkMode(a.prefs.getBoolean("tvTalk", false), false);
        bar = comp;
        LinearLayout.LayoutParams cl = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, a.dp(124)); cl.setMargins(0, a.dp(6), 0, 0); barHome = root; barLp = cl; root.addView(comp, cl);
        return root;
    }
    android.widget.EditText box; android.widget.Button sendBtn, flag, mic; TextView swipePad; boolean talkMode;
    static final String IDLE = "HOLD HERE AND TALK";
    /** The bar's two modes: the text box (with ⚑ and Send), or one big hold-to-talk area. The microphone button switches. */
    void talkMode(boolean on, boolean announce) {
        talkMode = on; a.prefs.edit().putBoolean("tvTalk", on).apply();
        if (draft != null && !on) { draft = null; parts.clear(); }
        mic.setText(on ? "⌨" : "🎤"); mic.setBackground(a.box(on ? 0xFF24303D : 0xFF6D28D9, 0, 12));
        padOff();
        if (announce) { msgBanner(on ? "TALK MODE" : "TEXT MODE", on ? "Hold the bar and speak" : "The text box is back", "", on ? "release to see it here   ·   then swipe right: send   ·   left: cancel   ·   up: keep ⚑" : ""); a.ui.removeCallbacks(hide); a.ui.postDelayed(hide, 2200); }
    }
    void talking(boolean on) { swipePad.setBackground(a.box(on ? 0xFFD9365A : 0xFF3B2A6E, 0xFF8B5CF6, 12)); if (on) swipePad.setText("● LISTENING…  release when done"); }

    // ---- hold to talk: the phone's own recogniser, no dialog. (The engine is one method, listen(): another one can take its place.) ----
    android.speech.SpeechRecognizer sr; boolean holding, settled; final StringBuilder said = new StringBuilder(); String draft;
    String who() { return goalNow() != null ? "the goal conversation" : onPhone() ? (current() != null ? current()[1] : "the agent") : archTarget ? "the arch agent" : current() != null ? current()[1] : "the agent"; }
    /** An agent opened from somewhere else than the green side (a double click on the dashboard): it is the one written to, until the green side picks again. */
    volatile String[] opened;
    /** The agent a message goes to: the one opened from the dashboard, else the one the green side stands on. */
    /** The Phone tab's chats use this same message bar (it is moved under them): the agent written to is then the one whose chat is open there. */
    volatile String[] phoneAgent;
    /** The tab whose pick counts: the one open now when it has a message bar (TV, or a chat of the Phone tab), else the last such
     *  tab that was open. So the Messages tab sends to what was selected where the user just was. */
    volatile int lastCtx = 8;
    int ctx() { final int c = a.cur; if (c == 8 || c == 14 || c == 7) lastCtx = c; return lastCtx; }
    boolean onPhone() { final int c = ctx(); return c == 14 || c == 7; }
    /** What is selected now, in words; null when nothing is. */
    String selected() { if (goalNow() != null) return labelOf("goal", goalNow()); if (!onPhone() && archTarget) return "the arch agent"; final String[] c = current(); return c == null ? null : labelOf("agent", c); }
    /** A goal conversation is what is looked at (opened from the Babysitter, in the glasses or on the phone): { id, title }. It is the
     *  one written to until an agent or a dashboard view is picked. */
    volatile String[] goalTarget;
    String[] goalNow() { final String[] g = goalTarget; final int c = ctx(); return g == null || c == 7 || (c == 14 && !a.ph.goalShown) ? null : g; }
    void goalOpened(String id, String title) { goalTarget = new String[] { id, title == null || title.isEmpty() ? "the goal conversation" : title }; opened = null; a.ui.post(() -> { if (box != null) box.setHint("Message the goal conversation…"); }); MainActivity.trace("tv: now writing to the goal conversation " + id); }
    /** To a goal conversation: straight into it when it is between turns, else queued for its next wake (it reads the message then). */
    void sendGoal(final String[] g, final String msg) {
        final String base = a.addr(); sendBtn.setEnabled(false); sendBtn.setText("…");
        a.work.execute(() -> {
            int code = 0; boolean queued = false;
            try {
                final String body = new org.json.JSONObject().put("text", msg).toString(), id = java.net.URLEncoder.encode(g[0], "UTF-8");
                code = a.post(base + "/api/arch/send?conv=" + id, base, body);
                if (code == 409) { code = a.post(base + "/api/arch/goals/" + id + "/message", base, body); queued = code == 200; }
            } catch (Throwable e) { android.util.Log.e("GlassesDesk", "tv send goal", e); }
            final int cd = code; final boolean q = queued; MainActivity.trace("tv: to the goal conversation " + g[0] + " -> HTTP " + cd + (q ? " (queued for its next wake)" : ""));
            a.ui.post(() -> {
                sendBtn.setEnabled(true); sendBtn.setText("Send");
                if (cd == 200) { box.setText(""); box.setHint(q ? "Queued for the goal conversation ✓ (it reads it at its next wake)" : "Sent to the goal conversation ✓"); }
                else box.setHint(cd == 401 ? "Not signed in: Doctor → Harness → Fix" : cd == 403 ? "The arch agent is switched off at the PC (autopilot): not sent" : "Not sent to the goal conversation (" + cd + ")");
            });
        });
    }
    String[] claude() { for (String[] g : allAgents) if (g[0].equals(MainActivity.REPO) && "self".equals(g[3])) return g; return new String[] { MainActivity.REPO, "Claude Web (this app)", "", "self", "" }; }
    String[] current() { final int c = ctx(); if (c == 7) return claude(); if (c == 14) return phoneAgent; final String[] o = opened; return o != null ? o : ai >= 0 && ai < agents.size() ? agents.get(ai) : null; }
    /** The left pane was given an agent from outside this tab: the label, the hint and the target follow. */
    void showing(String src, String repoId) {
        a.ui.post(() -> {
            if (pending) cancel();
            String[] hit = null; int at = -1;
            for (int i = 0; i < agents.size(); i++) if (agents.get(i)[0].equals(repoId) && agents.get(i)[3].equals(src)) { hit = agents.get(i); at = i; }
            if (hit == null) for (String[] g : allAgents) if (g[0].equals(repoId) && g[3].equals(src)) hit = g;
            if (hit == null) hit = new String[] { repoId, "the agent opened from the dashboard", "", src, "" };
            if (at >= 0) { ai = at; opened = null; } else opened = hit;        // in the list being surfed: the green side simply stands on it now
            archTarget = false; goalTarget = null; agentLbl.setText("⌃\n" + hit[1] + "\n⌄"); box.setHint("Message " + hit[1] + "…");
            MainActivity.trace("tv: now writing to " + hit[1] + " (opened from the dashboard)");
        });
    }
    void talkStart() {
        if (a.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) { a.requestPermissions(new String[] { android.Manifest.permission.RECORD_AUDIO }, 11); note("Allow the microphone, then hold the button again"); return; }
        holding = true; settled = false; said.setLength(0);   // the message so far (parts) stays: this hold adds to it
        if (!a.prefs.getString("openaiKey", "").isEmpty()) { record(); return; }          // OpenAI's speech-to-text when its key is in the app (Harness tab)
        msgBanner("LISTENING", "Speak…", "", "release the button when you are done");
        listen();
    }
    void listen() {
        try {
            if (sr == null) {
                // Google's speech service by name: the phone's default on this Honor is the on-device one, which has no language
                // pack for the phone's locale (en-SI) and fails at once (seen 28 Dec: "Failed to get language pack ... error 12")
                android.content.ComponentName g = new android.content.ComponentName("com.google.android.tts", "com.google.android.apps.speech.tts.googletts.service.GoogleTTSRecognitionService");
                boolean has = false; try { a.getPackageManager().getServiceInfo(g, 0); has = true; } catch (Exception ignored) { }
                sr = has ? android.speech.SpeechRecognizer.createSpeechRecognizer(a, g) : android.speech.SpeechRecognizer.createSpeechRecognizer(a);
                sr.setRecognitionListener(new android.speech.RecognitionListener() {
                    String first(android.os.Bundle b) { java.util.ArrayList<String> r = b == null ? null : b.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION); return r == null || r.isEmpty() || r.get(0) == null ? "" : r.get(0).trim(); }
                    public void onPartialResults(android.os.Bundle b) { String p = first(b); if (!settled && !p.isEmpty()) msgBanner(holding ? "LISTENING" : "ONE MOMENT", holding ? "Speak…" : "…", (said.length() > 0 ? said + " " : "") + p, holding ? "release the button when you are done" : ""); }
                    public void onResults(android.os.Bundle b) { String t = first(b); if (!t.isEmpty()) { if (said.length() > 0) said.append(' '); said.append(t); } if (holding) listen(); else settle(); }   // a pause ends one stretch: while the button is held the next one starts
                    public void onError(int err) { android.util.Log.i("GlassesDesk", "tv: recogniser error " + err); if (holding) a.ui.postDelayed(() -> { if (holding) listen(); }, 300); else settle(); }
                    public void onReadyForSpeech(android.os.Bundle b) { } public void onBeginningOfSpeech() { } public void onRmsChanged(float v) { } public void onBufferReceived(byte[] b) { } public void onEndOfSpeech() { } public void onEvent(int t, android.os.Bundle b) { }
                });
            }
            android.content.Intent i = new android.content.Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM); i.putExtra(android.speech.RecognizerIntent.EXTRA_PARTIAL_RESULTS, true); i.putExtra(android.speech.RecognizerIntent.EXTRA_CALLING_PACKAGE, a.getPackageName());
            sr.startListening(i);
        } catch (Throwable e) { android.util.Log.e("GlassesDesk", "tv listen", e); holding = false; msgBanner("NO MICROPHONE", "Speech is not available", String.valueOf(e.getMessage()), ""); a.ui.postDelayed(hide, 2500); }
    }
    // ---- the OpenAI way (as the living-room remote does it): the hold is recorded, the clip goes to OpenAI on release ----
    android.media.MediaRecorder rec; java.io.File clip; long recAt;
    void record() {
        try {
            java.io.File dir = new java.io.File(a.getExternalFilesDir(null), "recordings"); dir.mkdirs(); clip = new java.io.File(dir, "rec-" + System.currentTimeMillis() + ".m4a");   /* kept on the phone: a recording that could not be turned into text is not lost */
            android.media.MediaRecorder r = new android.media.MediaRecorder();
            r.setAudioSource(android.media.MediaRecorder.AudioSource.MIC); r.setOutputFormat(android.media.MediaRecorder.OutputFormat.MPEG_4); r.setAudioEncoder(android.media.MediaRecorder.AudioEncoder.AAC);
            r.setAudioSamplingRate(16000); r.setAudioEncodingBitRate(48000); r.setMaxDuration(240000); r.setOutputFile(clip.getAbsolutePath());
            r.prepare(); r.start(); rec = r; recAt = System.currentTimeMillis();
            msgBanner("LISTENING  ·  OpenAI", "Speak…", "", "release the button when you are done");
        } catch (Throwable e) { android.util.Log.e("GlassesDesk", "tv record", e); rec = null; holding = false; msgBanner("NO MICROPHONE", "Recording did not start", String.valueOf(e.getMessage()), ""); a.ui.postDelayed(hide, 2500); }
    }
    /** The recordings of the message being spoken (one per hold): they go into its entry on the Messages tab. */
    final List<String> clips = new ArrayList<>();
    /** A recording turned into text by OpenAI: { text, error }, one of them empty. Blocking: call from a background thread. */
    String[] transcribe(java.io.File f) {
        String text = "", err = ""; final String key = a.prefs.getString("openaiKey", "");
        if (key.isEmpty()) return new String[] { "", "No OpenAI key is saved in this app (Doctor → Harness → Speech to text)" };
        try {
            String bd = "----gd" + System.nanoTime();
            java.net.HttpURLConnection h = (java.net.HttpURLConnection) new java.net.URL("https://api.openai.com/v1/audio/transcriptions").openConnection();
            h.setRequestMethod("POST"); h.setConnectTimeout(8000); h.setReadTimeout(120000); h.setDoOutput(true);
            h.setRequestProperty("Authorization", "Bearer " + key); h.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + bd);
            java.io.OutputStream o = h.getOutputStream(); java.nio.charset.Charset u = java.nio.charset.StandardCharsets.UTF_8;
            o.write(("--" + bd + "\r\nContent-Disposition: form-data; name=\"model\"\r\n\r\ngpt-4o-mini-transcribe\r\n").getBytes(u));
            o.write(("--" + bd + "\r\nContent-Disposition: form-data; name=\"response_format\"\r\n\r\njson\r\n").getBytes(u));
            o.write(("--" + bd + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"clip.m4a\"\r\nContent-Type: audio/mp4\r\n\r\n").getBytes(u));
            try (java.io.InputStream in = new java.io.FileInputStream(f)) { byte[] b = new byte[16384]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); }
            o.write(("\r\n--" + bd + "--\r\n").getBytes(u)); o.close();
            int code = h.getResponseCode();
            java.io.InputStream rs = code >= 200 && code < 300 ? h.getInputStream() : h.getErrorStream();
            java.util.Scanner sc = new java.util.Scanner(rs, "UTF-8").useDelimiter("\\A"); String body = sc.hasNext() ? sc.next() : ""; h.disconnect();
            if (code == 200) { text = new org.json.JSONObject(body).optString("text").trim(); if (text.isEmpty()) err = "OpenAI heard no words in the recording"; }
            else { org.json.JSONObject eo = null; try { eo = new org.json.JSONObject(body).optJSONObject("error"); } catch (Throwable ignored) { } err = code == 401 ? "OpenAI refused the key (401). Check the key and the billing at platform.openai.com." : "OpenAI answered " + code + (eo == null ? "" : ": " + eo.optString("message")); }
        } catch (Throwable e) { err = "Could not reach OpenAI: " + e.getMessage(); }
        return new String[] { text, err };
    }
    void recordEnd() {
        final android.media.MediaRecorder r = rec; rec = null; final long ms = System.currentTimeMillis() - recAt;
        try { r.stop(); } catch (Throwable ignored) { } try { r.release(); } catch (Throwable ignored) { }
        if (ms < 500) { try { clip.delete(); } catch (Throwable ignored) { } settle(); return; }
        msgBanner("ONE MOMENT", "Writing it down…", "", "");
        final java.io.File f = clip;
        a.work.execute(() -> {
            final String[] got = transcribe(f); final String text = got[0], err = got[1];
            final String t = text, er = err;
            a.ui.post(() -> { if (!er.isEmpty()) { settled = true; a.hist.recording(f.getPath(), er); msgBanner("SPEECH FAILED", "The recording is kept", er, "Messages tab → Turn into text, when the service is back"); a.ui.removeCallbacks(hide); if (parts.isEmpty()) { draft = null; padOff(); a.ui.postDelayed(hide, 5000); } else a.ui.postDelayed(() -> showDraft("That part was not written down: the message is as it was"), 3500); } else { clips.add(f.getPath()); said.setLength(0); said.append(t); settle(); } });
        });
    }
    void talkEnd() {
        if (!holding) return; holding = false;
        if (rec != null) { recordEnd(); return; }
        try { if (sr != null) sr.stopListening(); } catch (Throwable ignored) { }
        a.ui.postDelayed(this::settle, 3500);      // should the recogniser never answer
    }
    /** The talking is over: what was heard waits, shown in the glasses, for the swipe that decides. */
    void settle() {
        if (settled || holding) return; settled = true;
        final String take = said.toString().trim();
        if (!take.isEmpty()) parts.add(take);                 // each hold ADDS a part to the message; nothing spoken before is overwritten
        if (parts.isEmpty()) { a.hist.status(a.hist.add("", "spoken"), "NOTHING HEARD: the speech service gave back no text", false); draft = null; padOff(); msgBanner("NOTHING HEARD", "Hold the bar and speak", "", ""); a.ui.removeCallbacks(hide); a.ui.postDelayed(hide, 2200); return; }
        showDraft(take.isEmpty() ? "Nothing heard this time: the message is as it was" : null);
    }
    /** The parts spoken so far, in order. A hold adds one; a swipe left takes the last one away again. */
    final List<String> parts = new ArrayList<>();
    void showDraft(String note) {
        draft = android.text.TextUtils.join(" ", parts);
        if (draftHid == 0) draftHid = a.hist.add(draft, "spoken"); else a.hist.text(draftHid, draft);
        if (!clips.isEmpty()) { a.hist.audio(draftHid, new ArrayList<>(clips)); clips.clear(); }   /* kept on the phone from the moment it was heard */
        if (goalNow() != null) a.hist.want(draftHid, "goal", goalNow(), labelOf("goal", goalNow())); else if (!onPhone() && archTarget) a.hist.want(draftHid, "arch", new String[] { "", "the arch agent" }, "the arch agent"); else if (current() != null) a.hist.want(draftHid, "agent", current(), labelOf("agent", current()));
        swipePad.setText("→ send     ↑ keep ⚑     hold: add more\n← delete last part     ↓ discard all"); swipePad.setBackground(a.box(0xFF1F5F3A, 0xFF3FB97A, 12));
        msgBanner("MESSAGE TO " + who().toUpperCase() + (parts.size() > 1 ? "   ·   " + parts.size() + " PARTS" : ""), note != null ? note : "Send?", draft,
            "right: send   ·   up: keep ⚑   ·   hold: add more   ·   left: delete the last part   ·   down: discard all");
    }
    /** Takes the last spoken part away; with none left the message is gone. */
    void undoPart() {
        if (parts.isEmpty()) return;
        parts.remove(parts.size() - 1);
        if (parts.isEmpty()) { decide(-1); return; }
        showDraft("Last part deleted");
    }
    /** The bar back to its mode's resting state. */
    void padOff() {
        swipePad.setText(IDLE); swipePad.setBackground(a.box(0xFF3B2A6E, 0xFF8B5CF6, 12));
        swipePad.setVisibility(talkMode ? View.VISIBLE : View.GONE);
        for (View v : new View[] { box, flag, sendBtn }) v.setVisibility(talkMode ? View.GONE : View.VISIBLE);
    }
    /** 1 = send, -1 = cancel, 0 = keep in the agent's stash. */
    void decide(int what) {
        final String d = draft; final long hid = draftHid; draftHid = 0; draft = null; parts.clear(); padOff(); if (d == null) return;
        if (what < 0) { a.hist.status(hid, "discarded by you (not sent)", false); msgBanner("DISCARDED", "Not sent · kept on the Messages tab", "", ""); }
        else { box.setText(d); if (what == 0) a.hist.status(hid, "put in the stash ⚑ of " + who() + " (not sent as a message)", false); if (what > 0) { pendingHid = hid; send(); msgBanner("SENT", "To " + who(), d, ""); } else { stash(); msgBanner("KEPT ⚑", "In " + who() + "'s stash", d, ""); } }
        a.ui.removeCallbacks(hide); a.ui.postDelayed(hide, 1800);
    }
    /** The channel banner used as a message board: a heading, one large line, a block of text, a hint. */
    void msgBanner(String kind, String name, String info, String pos) {
        if (onPhone()) { a.ph.preview(kind, name, info, pos); a.ui.removeCallbacks(hide); return; }   /* no glasses here: what was said stands above the message bar */
        List<String[]> one = new ArrayList<>(); one.add(new String[] { "", name }); banner(one, 0, true, false);
        if (bn == null) return;
        bnKind.setText(kind); bnPrev.setText(""); bnNext.setText(""); bnInfo.setText(info); bnInfo.setVisibility(info.isEmpty() ? View.GONE : View.VISIBLE); bnPos.setText(pos);
        a.ui.removeCallbacks(hide);
    }
    LinearLayout bar, barHome; LinearLayout.LayoutParams barLp;
    /** The message bar rides on top of the keyboard while it is up; nothing else on the tab moves. */
    void lift(int px) { if (bar != null) { bar.setTranslationY(-px); bar.setElevation(px > 0 ? a.dp(10) : 0); } }
    /** What was dictated is added to the box, to be read (and corrected) before it is sent. */
    void heard(String said) { if (said == null || said.isEmpty()) return; String cur = box.getText().toString(); box.setText(cur.isEmpty() ? said : cur.replaceAll("\\s+$", "") + " " + said); box.setSelection(box.getText().length()); }
    void stash() {
        final String msg = box.getText().toString().trim(); if (msg.isEmpty()) { box.setHint("Nothing to keep: dictate or type first"); return; }
        if (goalNow() != null) { box.setHint("⚑ keeps a message for an agent, not for a goal conversation"); return; }
        if (!onPhone() && archTarget) { box.setHint("⚑ keeps a message for an agent, not for the arch: swipe the green area first"); return; }
        if (current() == null) { box.setHint("Swipe the green area to an agent first"); return; }
        final String[] ag = current(); final String base = a.addr();
        if (!"self".equals(ag[3]) || ag[4].isEmpty()) { box.setHint("⚑ works for this PC's agents only (not " + ag[1] + ")"); return; }
        a.work.execute(() -> {
            int code = 0;
            try {
                java.net.HttpURLConnection h = (java.net.HttpURLConnection) new java.net.URL(base + "/api/dock/" + java.net.URLEncoder.encode(ag[4], "UTF-8") + "/stash").openConnection(); h.setRequestMethod("POST"); h.setConnectTimeout(6000); h.setReadTimeout(8000);
                String c = android.webkit.CookieManager.getInstance().getCookie(base); if (c != null) h.setRequestProperty("Cookie", c);
                h.setRequestProperty("Content-Type", "application/json"); h.setDoOutput(true);
                h.getOutputStream().write(new org.json.JSONObject().put("text", msg).toString().getBytes(java.nio.charset.StandardCharsets.UTF_8)); h.getOutputStream().close();
                code = h.getResponseCode(); h.disconnect();
            } catch (Throwable e) { android.util.Log.e("GlassesDesk", "tv stash", e); }
            final int cd = code;
            a.ui.post(() -> { if (cd >= 200 && cd < 300) { box.setText(""); box.setHint("⚑ Kept for " + ag[1] + " ✓  (in its stash)"); } else box.setHint("Not kept (" + cd + "): Doctor → Harness → Fix"); });
        });
    }
    /** The entry of the Messages tab the next send belongs to (a spoken message has one from the moment it was heard). */
    long pendingHid, draftHid;
    void send() {
        final String msg = box.getText().toString().trim(); if (msg.isEmpty()) return;
        if (!onPhone() && a.desktopShowing) { a.typeToPc(msg, false); box.setText(""); return; }
        final long hid = pendingHid != 0 ? pendingHid : a.hist.add(msg, "typed"); pendingHid = 0;
        final String kind; final String[] t;
        if (goalNow() != null) { kind = "goal"; t = goalNow(); }
        else if (!onPhone() && archTarget) { kind = "arch"; t = new String[] { "", "the arch agent" }; }
        else if (current() == null) { a.hist.status(hid, "NOT SENT: no agent was picked", false); box.setHint((onPhone() ? "Pick an agent on the Babysitter sub-tab first" : "Swipe the green area to an agent first") + " (kept on the Messages tab)"); return; }
        else { kind = "agent"; t = current(); }
        deliver(kind, t, msg, hid);
    }
    /** Sends one message to one target and writes what became of it into its entry on the Messages tab. kind: "agent" (t = the
     *  agent's record), "arch" (the arch agent's standing conversation), "goal" (t = { id, title }). */
    void deliver(final String kind, final String[] t, final String msg, final long hid) {
        final String base = a.addr(), label = labelOf(kind, t);
        a.hist.aim(hid, kind, t, label); sendBtn.setEnabled(false); sendBtn.setText("…");
        a.work.execute(() -> {
            int code = 0; boolean queued = false; String err = "";
            try {
                if ("arch".equals(kind)) code = a.post(base + "/api/arch/send", base, new org.json.JSONObject().put("text", msg).toString());
                else if ("goal".equals(kind)) {
                    final String body = new org.json.JSONObject().put("text", msg).toString(), id = java.net.URLEncoder.encode(t[0], "UTF-8");
                    code = a.post(base + "/api/arch/send?conv=" + id, base, body);
                    if (code == 409) { code = a.post(base + "/api/arch/goals/" + id + "/message", base, body); queued = code == 200; }
                } else {
                    java.net.HttpURLConnection h = (java.net.HttpURLConnection) new java.net.URL(base + ("self".equals(t[3]) ? "/api/chat" : "/api/remote/relay/" + java.net.URLEncoder.encode(t[3], "UTF-8") + "/chat")).openConnection();   /* another machine's agent is written to through the hub */
                    h.setRequestMethod("POST"); h.setConnectTimeout(6000); h.setReadTimeout(8000);
                    String c = android.webkit.CookieManager.getInstance().getCookie(base); if (c != null) h.setRequestProperty("Cookie", c);
                    h.setRequestProperty("Content-Type", "application/json"); h.setRequestProperty("X-Repo-Id", t[0]); h.setDoOutput(true);
                    org.json.JSONObject j = new org.json.JSONObject().put("message", msg).put("echo", true);   /* so the chat on the big screen draws the bubble too */
                    String sid = t[2];   /* the conversation the dock shows: without it the harness starts a NEW one (seen 2026-12-28) */
                    if ("self".equals(t[3]) && !t[4].isEmpty()) try {   /* read now, not from the list loaded earlier */
                        org.json.JSONArray dock = new org.json.JSONArray(a.body(base + "/api/dock", base));
                        for (int i = 0; i < dock.length(); i++) { org.json.JSONObject o = dock.getJSONObject(i); if (t[4].equals(o.optString("id")) && !o.optString("sessionId").isEmpty()) sid = o.optString("sessionId"); }
                    } catch (Throwable e) { android.util.Log.w("GlassesDesk", "tv send: dock not read, the listed conversation is used", e); }
                    if (!sid.isEmpty()) j.put("sessionId", sid);
                    h.getOutputStream().write(j.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8)); h.getOutputStream().close();
                    code = h.getResponseCode(); h.disconnect();   /* the answer is the run's stream; the run goes on at the harness without it */
                }
            } catch (Throwable e) { err = e.getClass().getSimpleName() + (e.getMessage() == null ? "" : ": " + e.getMessage()); android.util.Log.e("GlassesDesk", "tv send", e); }
            final int cd = code; final boolean ok = cd == 200, q = queued;
            final String why = ok ? (q ? "queued: it reads it at its next wake" : "sent") : cd == 0 ? "NOT SENT: the harness was not reached" + (err.isEmpty() ? "" : " (" + err + ")") : cd == 409 ? "NOT SENT: it is busy" : cd == 401 ? "NOT SENT: this app is not signed in" : cd == 403 ? "NOT SENT: refused (HTTP 403)" : "NOT SENT (HTTP " + cd + ")";
            a.hist.status(hid, why, ok);
            a.ui.post(() -> {
                sendBtn.setEnabled(true); sendBtn.setText("Send");
                if (ok) { if (box.getText().toString().trim().equals(msg)) box.setText(""); box.setHint((q ? "Queued for " : "Sent to ") + label + " ✓"); }
                else { if (box.getText().toString().trim().equals(msg)) box.setText(""); box.setHint(why + ". It is kept: Messages tab → Send again"); }
            });
        });
    }
    static String labelOf(String kind, String[] t) { return "arch".equals(kind) ? "the arch agent" : "goal".equals(kind) ? "goal conversation: " + t[1] : t[1] + ("self".equals(t[3]) ? "" : "  (another computer)"); }
    /** From the Messages tab: the entry's text once more, to its own target or to what is picked now. */
    void resend(org.json.JSONObject o, boolean same) {
        try {
            final String msg = o.optString("text"); final long hid = o.optLong("id"); if (msg.isEmpty()) return;
            if (same) { org.json.JSONArray ja = o.getJSONArray("t"); String[] t = new String[ja.length()]; for (int i = 0; i < t.length; i++) t[i] = ja.optString(i); deliver(o.optString("kind"), t, msg, hid); return; }
            if (goalNow() != null) deliver("goal", goalNow(), msg, hid); else if (!onPhone() && archTarget) deliver("arch", new String[] { "", "the arch agent" }, msg, hid);
            else if (current() != null) deliver("agent", current(), msg, hid); else note("Nothing is selected: pick an agent on the TV tab or the Phone tab first");
        } catch (Throwable e) { MainActivity.trace("messages: send again failed: " + e); }
    }
    /** A dashboard view is in the glasses: what was written or said goes to the arch agent (its standing conversation, @arch). */
    void sendArch(String msg) {
        final String base = a.addr(); sendBtn.setEnabled(false); sendBtn.setText("…");
        a.work.execute(() -> {
            int code = 0;
            try { code = a.post(base + "/api/arch/send", base, new org.json.JSONObject().put("text", msg).toString()); } catch (Throwable e) { android.util.Log.e("GlassesDesk", "tv send arch", e); }
            final int cd = code; android.util.Log.i("GlassesDesk", "tv: to the arch agent -> HTTP " + cd);
            a.ui.post(() -> {
                sendBtn.setEnabled(true); sendBtn.setText("Send");
                if (cd == 200) { box.setText(""); box.setHint("Sent to the arch agent ✓"); }
                else box.setHint(cd == 409 ? "The arch agent is busy: not sent" : cd == 401 ? "Not signed in: Doctor → Harness → Fix" : cd == 403 ? "The arch agent is switched off at the PC (autopilot): not sent" : "Not sent to the arch agent (" + cd + ")");
            });
        });
    }
    interface Swipe { void go(int dir); }

    // ---- which agents the green area surfs: a long press on it steps through the modes ----
    static final String[] MODES = { "All agents", "Working tasks", "Recurring tasks" };
    final List<String[]> allAgents = new ArrayList<>(); final java.util.Set<String> working = new java.util.HashSet<>(), recurring = new java.util.HashSet<>(); int mode = -1;
    final java.util.Map<String, List<String>> cards = new java.util.HashMap<>(), recurTitles = new java.util.HashMap<>(); final java.util.Map<String, String> rowState = new java.util.HashMap<>();
    static String key(String sourceId, String repoId) { return (sourceId == null || sourceId.isEmpty() || "self".equals(sourceId) ? "self" : sourceId) + "|" + repoId; }
    /** Rebuilds the surfed list for the mode; the agent that was showing stays the place in it when it is part of it. */
    void applyMode(String[] was) {
        if (mode < 0) mode = a.prefs.getInt("tvMode", 0);
        agents.clear();
        if (mode > 0 && pageMode == mode && !pageRows.isEmpty()) agents.addAll(pageRows);   // exactly the rows the banner shows, in its order
        else for (String[] x : allAgents) if (mode == 0 || (mode == 1 ? working : recurring).contains(key(x[3], x[0]))) agents.add(x);
        ai = -1; if (was != null) for (int i = 0; i < agents.size(); i++) if (agents.get(i)[0].equals(was[0]) && agents.get(i)[3].equals(was[3])) ai = i;
        agentLbl.setText(ai >= 0 ? "⌃\n" + agents.get(ai)[1] + "\n⌄" : "⌃\n" + MODES[mode] + " (" + agents.size() + ")\n⌄");
        if (archTarget) box.setHint(ARCH_HINT); else if (ai >= 0) box.setHint("Message " + agents.get(ai)[1] + "…");
    }
    void nextMode() {
        if (pending) { pending = false; a.ui.removeCallbacks(giveUp); }          // a choice that was waiting is dropped: the list under it changes
        final String[] was = ai >= 0 && ai < agents.size() ? agents.get(ai) : null;
        mode = ((mode < 0 ? 0 : mode) + 1) % MODES.length; a.prefs.edit().putInt("tvMode", mode).apply();
        applyMode(was);
        // said in the middle of the glasses, like a channel: the mode, its neighbours, how many agents it holds
        List<String[]> ms = new ArrayList<>(); for (String m : MODES) ms.add(new String[] { m, m });
        banner(ms, mode, true, false);
        if (bn != null) { bnKind.setText("AGENT CHANNELS: WHICH AGENTS"); bnPos.setText(agents.size() + (agents.size() == 1 ? " agent" : " agents") + (agents.isEmpty() ? "   ·   none right now" : "")); }
        a.ui.removeCallbacks(hide); a.ui.postDelayed(hide, 2500);
        final android.webkit.WebView keep = bw; if (keep != null) keep.setAlpha(0f); ensureRows();   // the rows page for the new mode loads behind the announcement
    }
    final Runnable hide = () -> { final MainActivity m = MainActivity.app; if (m != null && m.ph != null) m.ph.preview(null, null, null, null); if (!this.pending) hideBanner(); };
    void goHome() {
        int k = -1; for (int i = 0; i < agents.size(); i++) if (MainActivity.REPO.equals(agents.get(i)[0]) && "self".equals(agents.get(i)[3])) k = i;
        if (k < 0) { agentLbl.setText("⌃\nClaude Web\n⌄"); a.work.execute(() -> { load(); a.command(a.addr(), "open-agent", "{\"repoId\":\"" + MainActivity.REPO + "\"}"); }); return; }
        if (pending) { pending = false; a.ui.removeCallbacks(giveUp); hideBanner(); }
        ai = k - 1; step(agents, true, 1); commitNow();   // straight there: nothing to choose, so no waiting
    }
    TextView strip(LinearLayout root, int color, String label, Swipe s, Runnable onLong) {
        final TextView t = a.text("⌃\n" + label + "\n⌄", 16, 0xFFFFFFFF, true); t.setGravity(Gravity.CENTER); t.setMaxLines(6); t.setPadding(a.dp(6), 0, a.dp(6), 0); t.setBackground(a.box(color, 0, 16));
        t.setOnTouchListener(new View.OnTouchListener() { float y0, x0; public boolean onTouch(View v, MotionEvent e) {
            if (e.getActionMasked() == MotionEvent.ACTION_DOWN) { y0 = e.getY(); x0 = e.getX(); }
            else if (e.getActionMasked() == MotionEvent.ACTION_UP) {
                float dy = e.getY() - y0;
                if (onLong != null && Math.abs(dy) <= a.dp(28) && e.getEventTime() - e.getDownTime() > 450) { onLong.run(); return true; }   // held still: the mode
                float dx = e.getX() - x0;
                if (Math.abs(dx) > a.dp(40) && Math.abs(dx) > Math.abs(dy)) cancel();       // sideways: close the list, open nothing
                else if (Math.abs(dy) > a.dp(28)) s.go(dy < 0 ? 1 : -1);                    // swipe up = the next one, down = the one before
                else if (pending) commitNow();                                               // a tap = open what is picked. Nothing opens by itself.
                else s.go(0);                                                                // a tap with nothing waiting: show the list where it stands
            }
            return true; } });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1); lp.setMargins(a.dp(3), 0, a.dp(3), 0); root.addView(t, lp);
        return t;
    }

    /** Called when the tab is shown: the pointer, and the two lists (kept for a minute). */
    void show() { a.mouse.show(); a.ui.post(this::ensureRows); if (System.currentTimeMillis() - loadedAt > 60000) a.work.execute(this::load); }
    void load() {
        try {
            final String base = a.addr();
            org.json.JSONArray dock = new org.json.JSONArray(a.body(base + "/api/dock", base));
            org.json.JSONArray repos = new org.json.JSONArray(a.body(base + "/api/repos", base));
            java.util.Map<String, String> names = new java.util.HashMap<>();
            for (int i = 0; i < repos.length(); i++) names.put(repos.getJSONObject(i).optString("id"), repos.getJSONObject(i).optString("name"));
            List<String[]> ag = new ArrayList<>();
            for (int i = 0; i < dock.length(); i++) { org.json.JSONObject o = dock.getJSONObject(i); String id = o.optString("repoId"); if (id.isEmpty()) continue; String n = o.optString("repoName"); if (n.isEmpty()) n = names.containsKey(id) ? names.get(id) : id; ag.add(new String[] { id, n, o.optString("sessionId"), "self", o.optString("id") }); }
            // the agents of the other machines (through the hub; reachable in the glasses since the hub offers them over Tailscale)
            try {
                org.json.JSONArray ms = new org.json.JSONObject(a.body(base + "/api/arch/fleet/status", base)).optJSONArray("machines");
                for (int i = 0; ms != null && i < ms.length(); i++) {
                    org.json.JSONObject m = ms.getJSONObject(i); String src = m.optString("sourceId");
                    if (m.optBoolean("self") || src.isEmpty() || "self".equals(src) || !m.optBoolean("reachable", true)) continue;
                    String machine = m.optString("machine", src); org.json.JSONArray as = m.optJSONArray("agents"); synchronized (sources) { if (!sources.contains(src)) sources.add(src); }
                    for (int k = 0; as != null && k < as.length(); k++) { org.json.JSONObject x = as.getJSONObject(k); if (!x.optBoolean("docked", true) || !x.optBoolean("exists", true) || x.optString("repoId").isEmpty()) continue; ag.add(new String[] { x.optString("repoId"), x.optString("name", x.optString("repoId")) + "  @ " + machine, "", src, "" }); }
                }
            } catch (Throwable e) { android.util.Log.e("GlassesDesk", "tv fleet", e); }
            List<String[]> vw = new ArrayList<>();
            org.json.JSONArray ps = new org.json.JSONObject(a.body(base + "/api/settings/view-presets", base)).optJSONArray("presets");
            for (int i = 0; ps != null && i < ps.length(); i++) vw.add(new String[] { ps.getJSONObject(i).optString("id"), ps.getJSONObject(i).optString("name") });
            // (the Management page's own tabs are added by applyViews, depending on what the purple side is surfing for)
            // which agents the Babysitter shows with work on the board, and which carry a recurring task (the same sources its tab reads)
            final java.util.Set<String> wk = new java.util.HashSet<>(), rc = new java.util.HashSet<>();
            final java.util.Map<String, List<String>> cd = new java.util.HashMap<>(), rt = new java.util.HashMap<>(); final java.util.Map<String, String> st8 = new java.util.HashMap<>();
            try {
                org.json.JSONArray nodes = new org.json.JSONObject(a.body(base + "/api/taskgraph", base)).optJSONArray("nodes");
                for (int i = 0; nodes != null && i < nodes.length(); i++) {
                    org.json.JSONObject n = nodes.getJSONObject(i); String st = n.optString("status", "todo"); if (!(st.equals("doing") || st.equals("committed") || st.equals("pr-opened"))) continue;
                    org.json.JSONArray as = n.optJSONArray("assignees");
                    final String card = (st.equals("doing") ? "DOING" : st.equals("committed") ? "COMMITTED" : "PR OPEN") + "   " + n.optString("title", "(untitled)");
                    List<String> ks = new ArrayList<>();
                    if (as != null && as.length() > 0) for (int k = 0; k < as.length(); k++) ks.add(key(as.getJSONObject(k).optString("sourceId"), as.getJSONObject(k).optString("repoId")));
                    else if (!n.optString("repoId").isEmpty()) ks.add(key(n.optString("sourceId"), n.optString("repoId")));
                    for (String k2 : ks) { wk.add(k2); if (!cd.containsKey(k2)) cd.put(k2, new ArrayList<>()); cd.get(k2).add(card); }
                }
                org.json.JSONArray ts = new org.json.JSONObject(a.body(base + "/api/recurring", base)).optJSONArray("tasks");
                for (int i = 0; ts != null && i < ts.length(); i++) if (!ts.getJSONObject(i).optString("repoId").isEmpty()) { String k2 = key(ts.getJSONObject(i).optString("sourceId"), ts.getJSONObject(i).optString("repoId")); rc.add(k2); if (!rt.containsKey(k2)) rt.put(k2, new ArrayList<>()); rt.get(k2).add("↻   " + ts.getJSONObject(i).optString("title", "(untitled)")); }
                // the Babysitter's own row per agent: its state, its loop, when it last worked
                org.json.JSONArray rows = new org.json.JSONObject(a.body(base + "/api/babysitter", base)).optJSONArray("rows"); final long now = System.currentTimeMillis();
                for (int i = 0; rows != null && i < rows.length(); i++) {
                    org.json.JSONObject r = rows.getJSONObject(i); if (r.optString("repoId").isEmpty()) continue;
                    // at work without a card on the board still counts as working: the same list the Babysitter tab shows
                    final String state = r.optString("state"); if (!state.isEmpty() && !state.equals("idle") && !state.equals("unknown")) wk.add(key(r.optString("sourceId"), r.optString("repoId")));
                    StringBuilder b = new StringBuilder(r.optString("state").toUpperCase());
                    org.json.JSONObject lp = r.optJSONObject("loop"); if (lp != null && !lp.optString("kind").isEmpty()) b.append("   ·   ").append(lp.optString("kind")).append(" loop ").append(lp.optString("status")).append(lp.optInt("max") > 0 ? " " + lp.optInt("done") + "/" + lp.optInt("max") : "");
                    long lt = r.optLong("lastTurnAt"); if (lt > 0) { long m = Math.max(0, (now - lt) / 60000); b.append("   ·   last turn ").append(m < 60 ? m + " min" : m < 2880 ? (m / 60) + " h" : (m / 1440) + " d").append(" ago"); }
                    st8.put(key(r.optString("sourceId"), r.optString("repoId")), b.toString());
                }
            } catch (Throwable e) { android.util.Log.e("GlassesDesk", "tv modes", e); }
            // where the screen is now, so the first swipe goes to the neighbour of what is showing
            int cur = -1; boolean home = false;
            try { org.json.JSONArray sc = new org.json.JSONArray(a.body(base + "/api/remote/screens", base)); home = sc.length() > 0; for (int i = 0; i < sc.length(); i++) { String act = sc.getJSONObject(i).optString("activeAgent"); for (int k = 0; k < ag.size(); k++) if ("self".equals(ag.get(k)[3]) && (ag.get(k)[0].equals(act) || ag.get(k)[1].equals(act))) cur = k; } } catch (Throwable ignored) { }
            final int c = cur; screenOn = locate(base); android.util.Log.i("GlassesDesk", "tv: the screen is on " + screenOn);
            a.ui.post(() -> {
                final String[] was = c >= 0 ? ag.get(c) : ai >= 0 && ai < agents.size() ? agents.get(ai) : null;
                allAgents.clear(); allAgents.addAll(ag); working.clear(); working.addAll(wk); recurring.clear(); recurring.addAll(rc); cards.clear(); cards.putAll(cd); recurTitles.clear(); recurTitles.putAll(rt); rowState.clear(); rowState.putAll(st8); presets.clear(); presets.addAll(vw); applyViews(); loadedAt = System.currentTimeMillis();
                applyMode(was); ensureRows();   // the mode is known only now (after an app start it was not when the tab was shown): the rows page is built here
                if (allAgents.isEmpty()) agentLbl.setText("no agents (is the app signed in? Doctor → Harness → Fix)");
                viewLbl.setText(views.isEmpty() ? "no saved dashboard views" : vi >= 0 ? "⌃\n" + views.get(vi)[1] + "\n⌄" : "⌃\ndashboard views (" + views.size() + ")\n⌄");
            });
        } catch (Throwable e) { android.util.Log.e("GlassesDesk", "tv load", e); a.ui.post(() -> agentLbl.setText("could not read the harness: Doctor → Harness → Fix")); }
    }
    // ---- swipe first, open later: a swipe only moves the choice and names it in the middle of the glasses; after two
    // quiet seconds that one is opened. Seven swipes and a pause land on the seventh; the six in between are never loaded.
    static final int IDLE_MS = 30000;   // left alone this long, the list closes and nothing is opened (there is no timer that opens)
    /** The saved dashboard layouts (several panels each: made for the whole screen). */
    final List<String[]> presets = new ArrayList<>();
    /** The Management page's own tabs, one at a time. */
    static final String[][] DASH_TABS = { { "babysitter", "Babysitter" }, { "requests", "Agent requests" }, { "subagents", "Goal conversations" }, { "status", "Fleet status" }, { "kanban", "Kanban" }, { "tasks", "Tasks" }, { "arch", "Arch agent" }, { "events", "Events" }, { "ideas", "Ideas" }, { "graph", "Task graph" }, { "topology", "Topology" }, { "visualizations", "Visualizations" } };
    /**
     * What the purple side surfs. Beside the agent (the split) there is room for ONE tab, so only the single tabs are
     * offered there; on the whole screen it is the saved layouts, and on the app's own screen the single tabs after them.
     */
    void applyViews() {
        final String[] was = vi >= 0 && vi < views.size() ? views.get(vi) : null;
        views.clear();
        final boolean own = a.ownScreen(), beside = own && a.ownSplit();
        if (!beside) views.addAll(presets);
        if (own) for (String[] t : DASH_TABS) views.add(new String[] { "tab:" + t[0], beside ? t[1] : "▸ " + t[1] });
        vi = -1; if (was != null) for (int i = 0; i < views.size(); i++) if (views.get(i)[0].equals(was[0])) vi = i;
        if (viewLbl != null) viewLbl.setText(views.isEmpty() ? "no saved dashboard views" : vi >= 0 ? "⌃\n" + views.get(vi)[1] + "\n⌄" : "⌃\n" + (beside ? "beside the agent" : "dashboard views") + " (" + views.size() + ")\n⌄");
    }
    boolean pending, pendAgents; int pendFrom;
    /** What the glasses show was picked on the purple side (a dashboard view): the message box and the talk button then write to the arch agent. */
    volatile boolean archTarget;
    static final String ARCH_HINT = "Message the arch agent…";
    final Runnable commit = this::commitNow;
    /** Why the big letters are shown where the Babysitter rows were expected; "" when the rows can be shown. */
    String noRows(String[] it) {
        if (mode <= 0) return "";
        if (bw == null) return "there is no list page (" + rowsWhy + ")";
        if (pageMode != mode) return "the list page is still the other mode's";
        if (pageRows.isEmpty()) return "the list page has not delivered its rows yet (" + rowsWhy + ")";
        if (it.length <= 5) return "this entry is not one of the list's rows";
        return "";
    }
    void step(List<String[]> list, boolean isAgents, int dir) {
        if (list.isEmpty()) { a.work.execute(this::load); return; }
        if (isAgents) ensureRows();                                              // no page yet for this mode (app restarted, glasses plugged in again): build it now
        if (pending && pendAgents != isAgents) commitNow();                      // the other strip was still waiting: it goes first
        int cur = isAgents ? ai : vi;
        if (!pending) { pending = true; pendAgents = isAgents; pendFrom = cur; }
        int i = cur < 0 ? (dir >= 0 ? 0 : list.size() - 1) : ((cur + dir) % list.size() + list.size()) % list.size();
        if (isAgents) ai = i; else vi = i;
        final String[] it = list.get(i);
        (isAgents ? agentLbl : viewLbl).setText("⌃\n" + it[1] + "\n⌄"); box.setHint(isAgents ? "Message " + it[1] + "…" : a.ownScreen() && a.ownSplit() ? "Message " + who() + "…" : ARCH_HINT);
        final String why = isAgents ? noRows(it) : "";
        if (isAgents && mode > 0 && why.isEmpty()) { showRows(it[5]); rowsPicked = it[1]; if (!"rows".equals(lastBanner)) MainActivity.trace("tv banner: the Babysitter rows (" + pageRows.size() + ")"); lastBanner = "rows"; }
        else {
            banner(list, i, isAgents, i == pendFrom);
            if (isAgents && mode > 0) { final String k = "letters: " + why; if (!k.equals(lastBanner)) MainActivity.trace("tv banner: BIG LETTERS instead of the rows, because " + why); lastBanner = k; }
            else if (isAgents) lastBanner = "big name (All agents mode)";
        }
        a.ui.removeCallbacks(giveUp); a.ui.postDelayed(giveUp, IDLE_MS);
    }
    /** Opens what the choice stands on, now. Back where it started: nothing is opened. */
    final Runnable giveUp = this::cancel;
    /** The list is closed and the choice goes back to where it started: nothing is opened. */
    void cancel() {
        a.ui.removeCallbacks(giveUp); hideBanner();
        if (!pending) return; pending = false; MainActivity.trace("tv: choice closed without opening (" + (pendAgents ? "agents" : "views") + ")");
        final List<String[]> list = pendAgents ? agents : views;
        if (pendAgents) ai = pendFrom; else vi = pendFrom;
        final int i = pendFrom;
        (pendAgents ? agentLbl : viewLbl).setText(i >= 0 && i < list.size() ? "⌃\n" + list.get(i)[1] + "\n⌄" : "⌃\n" + (pendAgents ? MODES[Math.max(0, mode)] + " (" + list.size() + ")" : "dashboard views (" + list.size() + ")") + "\n⌄");
        if (archTarget) box.setHint(ARCH_HINT); else if (ai >= 0 && ai < agents.size()) box.setHint("Message " + agents.get(ai)[1] + "…");
    }
    void commitNow() {
        a.ui.removeCallbacks(giveUp); hideBanner();
        if (!pending) return; pending = false;
        final boolean isAgents = pendAgents; final List<String[]> list = isAgents ? agents : views; final int i = isAgents ? ai : vi;
        if (i < 0 || i >= list.size()) { MainActivity.trace("tv tap: nothing picked (" + (isAgents ? "agents" : "views") + ", index " + i + " of " + list.size() + ")"); return; }
        if (i == pendFrom && archTarget == !isAgents) { MainActivity.trace("tv tap: already showing " + list.get(i)[1]); return; }                    // already showing exactly this
        // with the split on, a view goes beside the agent, which stays on screen: what is written still goes to that agent
        final boolean besideAgent = !isAgents && a.ownScreen() && a.ownSplit();
        if (isAgents || !besideAgent) goalTarget = null;
        if (!besideAgent) { archTarget = !isAgents; box.setHint(isAgents ? "Message " + list.get(i)[1] + "…" : ARCH_HINT); }
        if (isAgents) opened = null;                                             // the green side picked: it decides again who is written to
        final String[] it = list.get(i); final String base = a.addr();
        if (a.ownScreen()) {
            // The app's own screen: no orders, no queue, no guessing where the screen is. The address is loaded.
            a.work.execute(() -> {
                if (isAgents) {
                    a.desktopShowing = false; desktopBtn();
                    final String err = a.ownOpenAgent(it[3], it[0], it[1]); a.ui.postDelayed(this::appBtn, 400);
                    if (err != null) a.ui.post(() -> agentLbl.setText(it[1] + "\n(" + err + ")"));
                } else a.ownOpenView(it[0], it[1]);
            });
            return;
        }
        a.work.execute(() -> {
            // the glasses show the PC's desktop: that page listens to nothing, so the harness page is brought back first
            if (a.desktopShowing) {
                MainActivity.trace("tv: the PC's desktop was showing, bringing the harness back first");
                a.post(base + MainActivity.MIRROR + "leave", base, "{}");
                boolean back = a.listening(base, 8); a.desktopShowing = !back; desktopBtn(); if (back) { moved("self"); Phone.pause(1500); }
            }
            boolean ok; screenOn = locate(base);
            if (!lastFound) {
                MainActivity.trace("tv open: NOT sent, no page is listening in the glasses (" + it[1] + ")");
                a.ui.post(() -> (isAgents ? agentLbl : viewLbl).setText(it[1] + "\n(nothing is listening in the glasses: State tab → Complete reset)"));
                return;
            }
            if (isAgents) {
                final boolean peer = !"self".equals(it[3]);
                // one of this harness's own agents while the screen is on another machine: the screen comes home first, then is told the agent
                // (asked in one step it came home to the dashboard and stayed there, seen 28 Dec). The returning page catches the second command up.
                if (!peer && !"self".equals(screenOn)) comeHome(base);
                // the command goes to wherever the screen is listening now; the hub turns "another machine's agent" into the hop there
                ok = a.command(base, "open-agent", peer ? "{\"repoId\":\"" + it[0] + "\",\"sourceId\":\"" + it[3] + "\"}" : "{\"repoId\":\"" + it[0] + "\"}", screenOn);
                if (ok && !it[3].equals(screenOn)) moved(it[3]);
            } else {
                // the dashboard is this harness's: a screen that is on another machine comes home first
                if (!"self".equals(screenOn)) comeHome(base);
                ok = a.command(base, "open-view", "{\"view\":\"status\",\"preset\":\"" + it[0] + "\"}", "self");
            }
            final boolean sent = ok;
            MainActivity.trace("tv open: " + (isAgents ? "agent" : "view") + " \"" + it[1] + "\" id " + it[0] + (isAgents ? " on " + it[3] : "") + ", screen was on " + screenOn + " -> " + (sent ? "sent" : "NOT sent"));
            if (!sent) a.ui.post(() -> (isAgents ? agentLbl : viewLbl).setText(it[1] + "\n(not sent: Doctor → Harness → Fix)"));
        });
    }
    /** Where the screen in the glasses is listening: "self" (this harness) or the machine it was sent to. Never assumed:
     *  seen 28 Dec, the screen was on another machine's harness while a freshly installed app took it to be home, and
     *  every swipe went to a harness nobody was listening on. So it is looked up (the hub's list of listening screens,
     *  then each machine's through the hub) before a command is sent, unless this app moved it itself a moment ago. */
    volatile String screenOn = "self"; volatile long movedAt; final List<String> sources = new ArrayList<>();
    boolean listens(String json) { return json.contains("\"name\":\"glasses\""); }
    String locate(String base) {
        lastFound = true;
        if (System.currentTimeMillis() - movedAt < 30000) return screenOn;       // the old harness still lists a screen for 20 s after it left
        try {
            if (listens(a.body(base + "/api/remote/screens", base))) return "self";
            List<String> order = new ArrayList<>(); if (!"self".equals(screenOn)) order.add(screenOn); synchronized (sources) { for (String x : sources) if (!order.contains(x)) order.add(x); }
            for (String src : order) if (listens(a.body(base + "/api/remote/relay/" + java.net.URLEncoder.encode(src, "UTF-8") + "/remote/screens", base))) return src;
        } catch (Throwable e) { android.util.Log.e("GlassesDesk", "tv locate", e); }
        lastFound = false;   // no page is listening anywhere: a command sent now would only wait in a queue and run later, out of the blue
        return screenOn;
    }
    volatile boolean lastFound = true;
    /** The newest sign of life of a screen named "glasses" on this harness (its own clock), 0 when none is listed. */
    long homeSeen(String base) {
        long best = 0;
        try { org.json.JSONArray arr = new org.json.JSONArray(a.body(base + "/api/remote/screens", base)); for (int i = 0; i < arr.length(); i++) { org.json.JSONObject o = arr.getJSONObject(i); if ("glasses".equals(o.optString("name"))) best = Math.max(best, o.optLong("seenAt")); } } catch (Throwable ignored) { }
        return best;
    }
    /**
     * Brings the screen back from another machine's harness to this one and WAITS until its page is listening here.
     * A page that has just loaded starts from "now": a command sent while it was still loading is never run (seen
     * 2026-12-29: from another computer's agent to a dashboard view, the screen came home and stayed on the plain page).
     */
    void comeHome(String base) {
        final long before = homeSeen(base);
        a.command(base, "navigate", "{}", screenOn); moved("self");
        for (int i = 0; i < 20; i++) { Phone.pause(1000); if (homeSeen(base) > before) { Phone.pause(1500); MainActivity.trace("tv: the screen is home after " + (i + 1) + " s"); return; } }
        MainActivity.trace("tv: the screen did not come home within 20 s");
    }
    android.widget.Button pcBtn, appFullBtn;
    void appBtn() { a.ui.post(() -> { if (appFullBtn != null) { final ScreenActivity sc = ScreenActivity.on; final int m = sc == null ? 0 : sc.modeNow(); appFullBtn.setText(m == 0 ? "⛶ App full screen" : m == 1 ? "◫ Chat 25 | App 75" : m == 2 ? "💬 Chat only" : "⤺ Normal view"); appFullBtn.setBackground(a.box(m == 0 ? 0xFF1F4F7D : 0xFF238636, 0, 12)); } }); }
    void desktopBtn() { if (a.pc != null) a.pc.button(); if (a.state != null) a.state.button(); a.ui.post(() -> { if (pcBtn != null) { pcBtn.setText(a.desktopShowing ? "⬅ Harness" : "🖥 PC"); pcBtn.setBackground(a.box(a.desktopShowing ? 0xFF238636 : 0xFF1F4F7D, 0, 12)); } }); }
    /** A short word to the user, where the eye already is on this tab: the message box's hint. */
    void note(String s) { a.ui.post(() -> { if (box != null) box.setHint(s); }); }
    void moved(String to) { screenOn = to; movedAt = System.currentTimeMillis(); }

    // ---- the name in the middle of the glasses: a small window this app puts on the glasses' screen (as it does the pointer) ----
    LinearLayout bn; TextView bnKind, bnPrev, bnName, bnNext, bnPos, bnInfo; android.view.WindowManager bwm; int bnDisplay = -1;
    void banner(List<String[]> list, int i, boolean isAgents, boolean back) {
        try {
            final int id = a.glassesDisplay(); if (id < 0) return;
            if (bn != null && id != bnDisplay) hideText();
            if (bn == null) {
                android.view.Display d = a.getSystemService(android.hardware.display.DisplayManager.class).getDisplay(id); if (d == null) return;
                final boolean acc = Touch.on != null && !android.provider.Settings.canDrawOverlays(a); /* the touch service only when Android gives no other way: its windows are refused on a screen that appeared after the service started (seen 2026-12-30) */ final int type = acc ? android.view.WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY : android.view.WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY;
                android.content.Context c = (acc ? (android.content.Context) Touch.on : a).createDisplayContext(d); if (android.os.Build.VERSION.SDK_INT >= 30) c = c.createWindowContext(type, null);
                final float H = d.getMode().getPhysicalHeight();
                bn = new LinearLayout(c); bn.setOrientation(LinearLayout.VERTICAL); bn.setGravity(Gravity.CENTER_HORIZONTAL); int pad = Math.round(H / 28); bn.setPadding(pad * 2, pad, pad * 2, pad);
                bnKind = line(c, H / 34, 0xFFFFFFFF, true); bnPrev = line(c, H / 26, 0xFF9AA7B8, false); bnName = line(c, H / 11, 0xFFFFFFFF, true); bnNext = line(c, H / 26, 0xFF9AA7B8, false); bnPos = line(c, H / 34, 0xFFCDD6E0, false);
                // a fixed, wide box: a window sized to its first (empty) text stayed that narrow and cut every name to its first letters
                final int boxW = Math.round(d.getMode().getPhysicalWidth() * 0.72f);
                bnInfo = line(c, H / 30, 0xFFE6EBF1, false); bnInfo.setMaxLines(7); bnInfo.setEllipsize(android.text.TextUtils.TruncateAt.END); bnInfo.setLineSpacing(H / 110, 1f);
                for (TextView t : new TextView[] { bnKind, bnPrev, bnName, bnInfo, bnNext, bnPos }) bn.addView(t, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
                bnName.setMaxLines(2); bnName.setAutoSizeTextTypeUniformWithConfiguration(Math.round(H / 24), Math.round(H / 11), 2, android.util.TypedValue.COMPLEX_UNIT_PX);
                for (TextView t : new TextView[] { bnPrev, bnNext }) t.setEllipsize(android.text.TextUtils.TruncateAt.END);
                android.view.WindowManager.LayoutParams lp = new android.view.WindowManager.LayoutParams(boxW, ViewGroup.LayoutParams.WRAP_CONTENT, type,
                    android.view.WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE | android.view.WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, android.graphics.PixelFormat.TRANSLUCENT);
                lp.gravity = Gravity.CENTER;
                bwm = (android.view.WindowManager) c.getSystemService(android.content.Context.WINDOW_SERVICE); bwm.addView(bn, lp); bnDisplay = id;
            }
            final int col = isAgents ? AGENTS : VIEWS, n = list.size();
            android.graphics.drawable.GradientDrawable bg = new android.graphics.drawable.GradientDrawable(); bg.setColor(0xF0121820); bg.setCornerRadius(36); bg.setStroke(6, col); bn.setBackground(bg);
            bnKind.setText(isAgents ? "AGENT" : "DASHBOARD VIEW"); bnKind.setTextColor(col | 0xFF000000);
            bnPrev.setText(n > 1 ? list.get(((i - 1) % n + n) % n)[1] : ""); bnName.setText(list.get(i)[1]); bnNext.setText(n > 1 ? list.get((i + 1) % n)[1] : "");
            // in the two Babysitter modes: the agent's row as the Babysitter tab has it (state, loop, last turn) and its cards or recurring tasks
            String info = "";
            if (isAgents && mode > 0 && list.get(i).length > 3) {
                String k = key(list.get(i)[3], list.get(i)[0]); StringBuilder b = new StringBuilder();
                if (rowState.containsKey(k)) b.append(rowState.get(k));
                List<String> more = mode == 1 ? cards.get(k) : recurTitles.get(k);
                if (more != null) for (int q = 0; q < more.size() && q < 5; q++) b.append(b.length() > 0 ? "\n" : "").append(more.get(q));
                if (more != null && more.size() > 5) b.append("\n… and ").append(more.size() - 5).append(" more");
                info = b.toString();
            }
            bnInfo.setText(info); bnInfo.setVisibility(info.isEmpty() ? View.GONE : View.VISIBLE);
            bnPos.setText((i + 1) + " of " + n + (back ? "   ·   where you are now" : "") + "   ·   tap: open   ·   swipe sideways: close");
        } catch (Throwable e) { MainActivity.trace("tv banner: the big name could not be put over the glasses: " + e.getClass().getSimpleName() + " " + e.getMessage()); bn = null; }
    }
    TextView line(android.content.Context c, float px, int color, boolean bold) { TextView t = new TextView(c); t.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, px); t.setTextColor(color); t.setGravity(Gravity.CENTER); t.setMaxLines(1); if (bold) t.setTypeface(android.graphics.Typeface.DEFAULT_BOLD); t.setPadding(0, Math.round(px / 6), 0, Math.round(px / 6)); return t; }
    // ---- the channel banner in the two Babysitter modes: the dashboard's own rows (its ?banner= page), laid over the glasses.
    // Loaded once per mode and kept hidden; a swipe only tells it which row is picked, so it is instant.
    android.webkit.WebView bw; android.view.WindowManager bww; int bwDisplay = -1, pageMode = 0, misses = 0; final List<String[]> pageRows = new ArrayList<>();
    // the health of that list, for the State tab and the Surfing doctor
    volatile long rowsReadAt, rowsBuiltAt; volatile String rowsWhy = "not built yet", rowsPicked = "", lastBanner = "nothing shown yet"; volatile boolean rowsOnScreen;
    void ensureRows() {
        try {
            if (mode < 0) mode = a.prefs.getInt("tvMode", 0);
            final int id = a.glassesDisplay();
            if (mode <= 0 || id < 0) { rowsWhy = mode <= 0 ? "All agents mode needs none" : "the glasses' screen is off or unplugged"; dropRows(); return; }
            if (bw != null && id == bwDisplay && pageMode == mode) return;
            dropRows();
            android.view.Display d = a.getSystemService(android.hardware.display.DisplayManager.class).getDisplay(id); if (d == null) return;
            final boolean acc = Touch.on != null && !android.provider.Settings.canDrawOverlays(a); /* the touch service only when Android gives no other way: its windows are refused on a screen that appeared after the service started (seen 2026-12-30) */ final int type = acc ? android.view.WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY : android.view.WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY;
            android.content.Context c = (acc ? (android.content.Context) Touch.on : a).createDisplayContext(d); if (android.os.Build.VERSION.SDK_INT >= 30) c = c.createWindowContext(type, null);
            bw = new android.webkit.WebView(c); bw.setBackgroundColor(0); bw.getSettings().setJavaScriptEnabled(true); bw.getSettings().setDomStorageEnabled(true); bw.setAlpha(0f);
            bw.setWebViewClient(new android.webkit.WebViewClient());
            android.view.WindowManager.LayoutParams lp = new android.view.WindowManager.LayoutParams(Math.round(d.getMode().getPhysicalWidth() * 0.9f), Math.round(d.getMode().getPhysicalHeight() * 0.74f), type,
                android.view.WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE | android.view.WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | android.view.WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED, android.graphics.PixelFormat.TRANSLUCENT);
            lp.gravity = Gravity.CENTER;
            bww = (android.view.WindowManager) c.getSystemService(android.content.Context.WINDOW_SERVICE); bww.addView(bw, lp); bwDisplay = id; pageMode = mode; pageRows.clear(); lastRowCount = -1;
            rowsBuiltAt = System.currentTimeMillis(); rowsReadAt = 0; rowsWhy = "loading"; MainActivity.trace("tv rows: list page being loaded for " + MODES[mode] + " on display " + id);
            bw.loadUrl(a.addr() + "/api/localview/" + MainActivity.REPO + "/app/events-feed/manage/index.html?tab=babysitter&banner=" + (mode == 1 ? "working" : "recurring"));
            a.ui.removeCallbacks(readRows); a.ui.postDelayed(readRows, 2500);
        } catch (Throwable e) { rowsWhy = "could not be put over the glasses: " + e.getClass().getSimpleName() + " " + e.getMessage(); MainActivity.trace("tv rows: " + rowsWhy); dropRows(); }
    }
    void dropRows() { final android.webkit.WebView v = bw; final android.view.WindowManager w = bww; bw = null; pageRows.clear(); a.ui.removeCallbacks(readRows); if (v != null && w != null) try { w.removeView(v); v.destroy(); } catch (Exception ignored) { } }
    /** Asks the page which rows it shows (and again from time to time: the Babysitter's list moves). */
    int lastRowCount = -1; boolean soon;
    final Runnable readRows = new Runnable() { public void run() {
        final android.webkit.WebView v = bw; if (v == null) return; final int forMode = pageMode;
        v.evaluateJavascript("window.__bannerKeys ? window.__bannerKeys() : ''", r -> {
            try {
                Object o = new org.json.JSONTokener(r == null ? "\"\"" : r).nextValue(); String js = o instanceof String ? (String) o : "";
                if (!js.isEmpty() && forMode == pageMode && bw == v) {
                    org.json.JSONArray arr = new org.json.JSONArray(js); List<String[]> rows = new ArrayList<>();
                    for (int i = 0; i < arr.length(); i++) {
                        org.json.JSONObject x = arr.getJSONObject(i); String src = x.optString("sourceId"); if (src.isEmpty()) src = "self"; String repo = x.optString("repoId");
                        String[] known = null; for (String[] g : allAgents) if (g[0].equals(repo) && g[3].equals(src)) known = g;
                        rows.add(new String[] { repo, known != null ? known[1] : x.optString("name", repo) + ("self".equals(src) ? "" : "  @ " + x.optString("machine", src)), known != null ? known[2] : "", src, known != null ? known[4] : "", x.optString("key") });
                    }
                    boolean changed = rows.size() != pageRows.size(); for (int i = 0; !changed && i < rows.size(); i++) changed = !rows.get(i)[5].equals(pageRows.get(i)[5]);
                    // The page fills up in steps (this harness's rows first, the other machines' a moment later): a list is taken
                    // only when two readings in a row agree (seen 2026-12-30: 7 rows, then 24 twenty seconds later).
                    final boolean settled = rows.size() == lastRowCount; lastRowCount = rows.size(); soon = !settled;
                    // And never under an open choice: the entry under the finger does not move. One exception: the choice was opened
                    // on the plain list (the rows were not there yet) and the picked agent is one of the rows: the rows take over.
                    final String[] pick = ai >= 0 && ai < agents.size() ? agents.get(ai) : null; boolean pickIn = false;
                    if (pick != null) for (String[] x : rows) if (x[0].equals(pick[0]) && x[3].equals(pick[3])) pickIn = true;
                    final boolean plain = agents.isEmpty() || agents.get(0).length <= 5, hold = pending && !(pendAgents && plain && pickIn);
                    if (changed && settled && hold) { soon = true; rowsWhy = "a new list is ready; it waits until the open choice is closed"; }
                    if (changed && settled && !hold) {
                        final String[] was = ai >= 0 && ai < agents.size() ? agents.get(ai) : null, from = pending && pendFrom >= 0 && pendFrom < agents.size() ? agents.get(pendFrom) : null;
                        pageRows.clear(); pageRows.addAll(rows); applyMode(was); MainActivity.trace("tv rows: " + rows.size() + " for mode " + forMode);
                        if (pending) {   // a choice is waiting (it no longer ends by itself): the list under it becomes the page's rows now, and the page takes over from the large letters
                            pendFrom = -1; if (from != null) for (int i = 0; i < agents.size(); i++) if (agents.get(i)[0].equals(from[0]) && agents.get(i)[3].equals(from[3])) pendFrom = i;
                            if (ai >= 0 && agents.get(ai).length > 5) { showRows(agents.get(ai)[5]); rowsPicked = agents.get(ai)[1]; lastBanner = "rows"; MainActivity.trace("tv banner: the rows arrived and took over from the big letters"); }
                        }
                    }
                    misses = 0; rowsReadAt = System.currentTimeMillis(); if (!soon) rowsWhy = "ok"; else if (!settled) rowsWhy = "the list is still filling up (" + rows.size() + " rows so far)";
                } else if (js.isEmpty() && forMode == pageMode && bw == v) rowsWhy = "loading: the page has not answered yet, " + (System.currentTimeMillis() - rowsBuiltAt) / 1000 + " s after it was opened";
                if (js.isEmpty() && forMode == pageMode && bw == v && ++misses >= 6) { misses = 0; android.util.Log.w("GlassesDesk", "tv rows: the page did not come up, loading it again"); v.reload(); }   // 15 s without the page: it failed to load
            } catch (Throwable e) { android.util.Log.e("GlassesDesk", "tv rows read", e); }
            a.ui.postDelayed(this, pageRows.isEmpty() || soon ? 2500 : 20000);
        });
    } };
    void showRows(String key) { final android.webkit.WebView v = bw; if (v == null) return; rowsOnScreen = true; hideText();
        // the window is fitted to the glasses' screen as it is NOW (it may have changed since the list was loaded), and drawn again
        try {
            android.view.Display d = a.getSystemService(android.hardware.display.DisplayManager.class).getDisplay(bwDisplay);
            if (d != null && bww != null && v.getLayoutParams() instanceof android.view.WindowManager.LayoutParams) {
                android.view.WindowManager.LayoutParams lp = (android.view.WindowManager.LayoutParams) v.getLayoutParams();
                int w = Math.round(d.getMode().getPhysicalWidth() * 0.9f), h = Math.round(d.getMode().getPhysicalHeight() * 0.74f);
                if (lp.width != w || lp.height != h) { MainActivity.trace("tv rows: window refitted " + lp.width + "x" + lp.height + " -> " + w + "x" + h); lp.width = w; lp.height = h; bww.updateViewLayout(v, lp); }
            }
            v.invalidate();
        } catch (Throwable e) { MainActivity.trace("tv rows: refit failed " + e); } v.evaluateJavascript("window.__bannerSelect && window.__bannerSelect(" + org.json.JSONObject.quote(key) + ")", null); v.setAlpha(1f); }
    void hideBanner() { rowsOnScreen = false; hideText(); final android.webkit.WebView v = bw; if (v != null) v.setAlpha(0f); }
    void hideText() { final View v = bn; final android.view.WindowManager w = bwm; bn = null; if (v != null && w != null) try { w.removeView(v); } catch (Exception ignored) { } }
}
