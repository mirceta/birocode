package desk.glasses;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognizerIntent;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** One screen: is everything ready, set it up, recentre, text size, dictation. */
public class MainActivity extends Activity {
    static final String REPO = "c7a98bafdf4d433d990f870a0eda8725";
    static final int BG = 0xFF0F1318, PANEL = 0xFF181E26, LINE = 0xFF2A3340, TX = 0xFFE6EBF1, MUT = 0xFF93A0B0, OK = 0xFF3FB97A, BAD = 0xFFD9605A, AMB = 0xFFE0A23A, BLUE = 0xFF4DA3FF;
    final ExecutorService work = Executors.newSingleThreadExecutor();
    final Handler ui = new Handler(Looper.getMainLooper());
    Adb adb; Phone phone; SharedPreferences prefs;
    LinearLayout checks, awayChecks, log; TextView banner; EditText baseField, awayField; volatile String picked; boolean busy; boolean sendEnter;

    /** The app's own diary (the phone no longer shows this app's lines in its system log): one line per event, in a file
     *  that can be read from the PC: Android/data/desk.glasses/files/trace.txt. Kept short: started again above 200 KB. */
    static java.io.File traceFile;
    static synchronized void trace(String s) {
        android.util.Log.i("GlassesDesk", s);
        try {
            if (traceFile == null) return;
            if (traceFile.length() > 200000) traceFile.delete();
            try (java.io.FileWriter w = new java.io.FileWriter(traceFile, true)) { w.write(new java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.US).format(new java.util.Date()) + "  " + s + "\n"); }
        } catch (Throwable ignored) { }
    }
    int dp(int v) { return (int) (v * getResources().getDisplayMetrics().density); }
    GradientDrawable box(int fill, int stroke, int r) { GradientDrawable g = new GradientDrawable(); g.setColor(fill); g.setCornerRadius(dp(r)); if (stroke != 0) g.setStroke(dp(1), stroke); return g; }
    TextView text(String s, int sp, int color, boolean bold) { TextView t = new TextView(this); t.setText(s); t.setTextSize(sp); t.setTextColor(color); if (bold) t.setTypeface(Typeface.DEFAULT_BOLD); return t; }
    Button button(String s, int fill, View.OnClickListener l) { Button b = new Button(this); b.setText(s); b.setAllCaps(false); b.setTextSize(16); b.setTextColor(Color.WHITE); b.setBackground(box(fill, 0, 12)); b.setOnClickListener(l); b.setPadding(dp(10), dp(12), dp(10), dp(12)); return b; }
    LinearLayout row(View... vs) { LinearLayout r = new LinearLayout(this); r.setOrientation(LinearLayout.HORIZONTAL); for (View v : vs) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1); p.setMargins(dp(3), dp(3), dp(3), dp(3)); r.addView(v, p); } return r; }
    LinearLayout card(String title) { LinearLayout c = new LinearLayout(this); c.setOrientation(LinearLayout.VERTICAL); c.setBackground(box(PANEL, LINE, 14)); c.setPadding(dp(12), dp(10), dp(12), dp(12)); if (title != null) { TextView t = text(title, 13, MUT, true); t.setPadding(0, 0, 0, dp(6)); c.addView(t); } return c; }
    void add(LinearLayout parent, View v) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT); p.setMargins(0, dp(6), 0, dp(6)); parent.addView(v, p); }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        try { java.io.File d = getExternalFilesDir(null); if (d != null) traceFile = new java.io.File(d, "trace.txt"); } catch (Throwable ignored) { }
        app = this;
        trace("app started");
        try { android.webkit.WebView.setWebContentsDebuggingEnabled(true); } catch (Throwable ignored) { }   // the pages this app shows can be looked into from the PC (the phone's debugging must be on for that anyway)
        try { startForegroundService(new android.content.Intent(this, KeepAlive.class)); } catch (Throwable e) { android.util.Log.e("GlassesDesk", "keep-alive failed", e); }
        prefs = getSharedPreferences("desk", MODE_PRIVATE);
        adb = new Adb(getFilesDir(), "127.0.0.1", 5555); phone = new Phone(adb);
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setPadding(dp(14), dp(6), dp(14), dp(30)); root.setBackgroundColor(BG);
        root.addView(text("Glasses Desk", 26, TX, true));
        root.addView(text("The harness on two screens in the glasses", 14, MUT, false));

        banner = text("", 15, Color.WHITE, true); banner.setPadding(dp(12), dp(10), dp(12), dp(10)); banner.setVisibility(View.GONE); add(root, banner);

        LinearLayout c1 = card("IS IT READY"); checks = new LinearLayout(this); checks.setOrientation(LinearLayout.VERTICAL); c1.addView(checks);
        c1.addView(row(button("Check again", 0xFF24303D, v -> refresh()))); add(root, c1);

        LinearLayout c0 = card("MOUSE AND SCROLL");
        c0.addView(row(button("🖱  Open the trackpad", 0xFF1F4F7D, v -> worker("trackpad"))));
        c0.addView(text("pocket-xr's trackpad. Come back here from the notification \"Glasses Desk\" or the app switcher: the windows stay.", 12, MUT, false)); add(root, c0);

        LinearLayout c2 = card("SET UP");
        c2.addView(text("Glasses plugged in, lying as on a face or on your head. Keep them still while it runs.", 13, AMB, false));
        c2.addView(row(button("▶  Set up the two screens", 0xFF238636, v -> runSetup())));
        c2.addView(row(button("◎  Recentre", 0xFF1F4F7D, v -> worker("recentre")), button("Fix pocket-xr settings", 0xFF24303D, v -> worker("settings"))));
        log = new LinearLayout(this); log.setOrientation(LinearLayout.VERTICAL); c2.addView(log); add(root, c2);

        LinearLayout c3 = card("TEXT SIZE IN THE WINDOWS");
        c3.addView(row(button("A −   smaller", 0xFF24303D, v -> ownZoom(-1)), button("A +   bigger", 0xFF24303D, v -> ownZoom(1))));
        c3.addView(text("Both windows. Smaller text shows more of the page.", 12, MUT, false)); add(root, c3);

        LinearLayout c4 = card("DICTATE INSTEAD OF TYPING");
        c4.addView(text("Click into a text box in the glasses first. What you say is put there.", 13, MUT, false));
        c4.addView(row(button("🎤  Speak", 0xFF8B5CF6, v -> speak(false)), button("🎤  Speak + Enter", 0xFF6D28D9, v -> speak(true)))); add(root, c4);

        // the Away tab: working from anywhere (4G, another country) through Tailscale: one button, then the checks
        LinearLayout awayRoot = new LinearLayout(this); awayRoot.setOrientation(LinearLayout.VERTICAL); awayRoot.setPadding(dp(14), dp(6), dp(14), dp(30)); awayRoot.setBackgroundColor(BG);
        awayRoot.addView(text("Away from home", 26, TX, true));
        awayRoot.addView(text("The harness from anywhere, through Tailscale. Press the button; it does what it can and tells you the one thing it cannot.", 14, MUT, false));
        LinearLayout c7 = card("MAKE IT WORK");
        c7.addView(row(button("▶  Make it work away from home", 0xFF238636, v -> awayFix())));
        awayLog = new LinearLayout(this); awayLog.setOrientation(LinearLayout.VERTICAL); c7.addView(awayLog); add(awayRoot, c7);
        awayView = new ScrollView(this); awayView.setBackgroundColor(BG); awayView.addView(awayRoot);
        LinearLayout c6 = card("READY FOR AWAY FROM HOME (4G)");
        c6.addView(text("Checked through Tailscale even while you are at home. A row with Fix: press it.", 12, MUT, false));
        awayChecks = new LinearLayout(this); awayChecks.setOrientation(LinearLayout.VERTICAL); c6.addView(awayChecks);
        c6.addView(row(button("Check away readiness", 0xFF24303D, v -> refreshAway()))); add(awayRoot, c6);

        LinearLayout c5 = card("HARNESS ADDRESS");
        c5.addView(text("At home (same Wi-Fi)", 12, MUT, false));
        baseField = new EditText(this); baseField.setText(prefs.getString("base", "http://192.168.1.101:5099")); baseField.setTextColor(TX); baseField.setTextSize(15); baseField.setSingleLine(true); c5.addView(baseField);
        c5.addView(text("Away (4G): the PC's Tailscale address, e.g. http://100.x.y.z:5099. Used by itself when the home one does not answer.", 12, MUT, false));
        awayField = new EditText(this); awayField.setText(prefs.getString("away", "http://desktop-poappp3:5099")); awayField.setTextColor(TX); awayField.setTextSize(15); awayField.setSingleLine(true); awayField.setHint("http://100.…:5099"); awayField.setHintTextColor(MUT); c5.addView(awayField);
        c5.addView(row(button("Save", 0xFF24303D, v -> { prefs.edit().putString("base", base()).putString("away", away()).apply(); refresh(); }))); add(awayRoot, c5);

        ScrollView sv = new ScrollView(this); sv.setBackgroundColor(BG); sv.addView(root);

        // two tabs in one app: the harness's own phone remote (sofa mode's /remote), and the glasses desk
        web = new android.webkit.WebView(this); web.setBackgroundColor(BG);
        web.getSettings().setJavaScriptEnabled(true); web.getSettings().setDomStorageEnabled(true); web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        android.webkit.CookieManager.getInstance().setAcceptCookie(true);
        web.addJavascriptInterface(new Bridge(), "GlassesDesk");   // the remote page's Dictate button: the phone's own speech recognition
        web.setWebViewClient(new android.webkit.WebViewClient() { @Override public void onPageFinished(android.webkit.WebView v, String u) { android.webkit.CookieManager.getInstance().flush(); } });
        tabRemote = button("Remote", 0xFF24303D, v -> tab(0)); tabMouse = button("Mouse", 0xFF24303D, v -> tab(3)); tabOne = button("Screens", 0xFF24303D, v -> tab(1)); tabHarness = button("Harness", 0xFF24303D, v -> tab(5)); tabDisplay = button("Display", 0xFF24303D, v -> tab(6)); tabGlasses = button("Two", 0xFF24303D, v -> tab(2)); tabAway = button("Away", 0xFF24303D, v -> tab(4));
        mouse = new Mouse(this); mouseView = mouse.build();
        for (Button tb : new Button[] { tabRemote, tabMouse, tabOne, tabGlasses, tabAway, tabHarness, tabDisplay }) { tb.setTextSize(12); tb.setPadding(dp(2), dp(12), dp(2), dp(12)); }
        LinearLayout one = new LinearLayout(this); one.setOrientation(LinearLayout.VERTICAL); one.setPadding(dp(14), dp(6), dp(14), dp(30)); one.setBackgroundColor(BG);
        one.addView(text("Screens", 26, TX, true));
        one.addView(text("The harness on one big screen, held by the glasses themselves. No pocket-xr. Drive it from the TV tab.", 14, MUT, false));
        LinearLayout o1 = card("SHOW IT");
        o1.addView(row(button("▶  Show the harness in the glasses", 0xFF238636, v -> { tab(5); harnessFix(); })));
        oneLog = new LinearLayout(this); oneLog.setOrientation(LinearLayout.VERTICAL); o1.addView(oneLog); add(one, o1);
        LinearLayout o2 = card("TEXT SIZE");
        o2.addView(row(button("A −   smaller", 0xFF24303D, v -> { log = oneLog; ownZoom(-1); }), button("A +   bigger", 0xFF24303D, v -> { log = oneLog; ownZoom(1); }))); add(one, o2);
        // The PC's own desktop in the glasses: our mirror on the PC, shown as a page in the same Chrome as the harness.
        // The Mouse tab and the TV tab's pad drive it; the TV tab's message box types on it.
        LinearLayout o4 = card("THE PC'S DESKTOP IN THE GLASSES");
        deskChecks = new LinearLayout(this); deskChecks.setOrientation(LinearLayout.VERTICAL); o4.addView(deskChecks);
        o4.addView(row(button("▶  Show the PC's desktop", 0xFF238636, v -> showDesktop(true)), button("Back to the harness", 0xFF1F4F7D, v -> showDesktop(false))));
        o4.addView(row(button("Check", 0xFF24303D, v -> desktopCheck())));
        add(one, o4);
        LinearLayout o3 = card("ON THE GLASSES");
        o3.addView(text("Red button once: Anchor (the screen stays in place) / Follow (it moves with your head).\nRocker + / −: brightness.\nRed button twice: the glasses' menu (screen size and distance are there).", 14, TX, false)); add(one, o3);
        oneView = new ScrollView(this); oneView.setBackgroundColor(BG); oneView.addView(one);
        // the Harness tab: is the Remote really connected to the harness and to the screen in the glasses; one button repairs it
        LinearLayout hr = new LinearLayout(this); hr.setOrientation(LinearLayout.VERTICAL); hr.setPadding(dp(14), dp(6), dp(14), dp(30)); hr.setBackgroundColor(BG);
        hr.addView(text("Harness connection", 26, TX, true));
        hr.addView(text("Remote pressed and nothing happens in the glasses? Press this. It checks every link and repairs the ones it can.", 14, MUT, false));
        LinearLayout h1 = card("CHECK AND REPAIR");
        Button fixB = button("▶  Fix the harness connection", 0xFF238636, v -> { forceNoHold = false; harnessFix(); });
        fixB.setOnLongClickListener(v -> { forceNoHold = true; harnessFix(); return true; });   // long press: rehearse the after-a-phone-restart path
        h1.addView(row(fixB));
        h1.addView(text("Harness answers → this app signed in → the page in the glasses signed in and listening → Mouse connected.", 12, MUT, false));
        harnessLog = new LinearLayout(this); harnessLog.setOrientation(LinearLayout.VERTICAL); h1.addView(harnessLog); add(hr, h1);
        LinearLayout h2 = card("APP UPDATE");
        h2.addView(text("This app: build " + myVersionName() + ". A fix made at the PC reaches the phone through the harness: no cable, no one's hold on the phone needed.", 13, MUT, false));
        h2.addView(row(button("Check for a newer app", 0xFF24303D, v -> updateApp())));
        add(hr, h2);
        // the OpenAI key for the TV tab's hold-to-talk: pasted here by the user, kept in this app only, sent to OpenAI only
        LinearLayout h3 = card("SPEECH TO TEXT (OpenAI)");
        final TextView keyState = text("", 13, MUT, false);
        final Runnable showKey = () -> { boolean has = !prefs.getString("openaiKey", "").isEmpty(); keyState.setText(has ? "✓ A key is saved. Hold-to-talk on the TV tab uses OpenAI." : "No key saved: hold-to-talk uses the phone's own recogniser."); keyState.setTextColor(has ? OK : MUT); };
        showKey.run(); h3.addView(keyState);
        final EditText keyBox = new EditText(this); keyBox.setHint("Paste the key here (sk-…)"); keyBox.setHintTextColor(MUT); keyBox.setTextColor(TX); keyBox.setTextSize(15); keyBox.setSingleLine(true);
        keyBox.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD); h3.addView(keyBox);
        h3.addView(row(button("Save key", 0xFF238636, v -> { String k = keyBox.getText().toString().trim(); if (k.isEmpty()) return; prefs.edit().putString("openaiKey", k).apply(); keyBox.setText(""); showKey.run(); }),
            button("Paste + save", 0xFF1F4F7D, v -> { android.content.ClipData cd = ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).getPrimaryClip(); String k = cd != null && cd.getItemCount() > 0 && cd.getItemAt(0).getText() != null ? cd.getItemAt(0).getText().toString().trim() : ""; if (k.isEmpty()) { keyState.setText("The clipboard is empty: copy the key first."); return; } prefs.edit().putString("openaiKey", k).apply(); showKey.run(); }),
            button("Remove", 0xFF24303D, v -> { prefs.edit().remove("openaiKey").apply(); showKey.run(); })));
        add(hr, h3);
        harnessView = new ScrollView(this); harnessView.setBackgroundColor(BG); harnessView.addView(hr);
        // the Display tab: does the harness in the glasses look like it does on the desktop; one button puts it right
        LinearLayout dr = new LinearLayout(this); dr.setOrientation(LinearLayout.VERTICAL); dr.setPadding(dp(14), dp(6), dp(14), dp(30)); dr.setBackgroundColor(BG);
        dr.addView(text("Display", 26, TX, true));
        dr.addView(text("The harness in the glasses should look like on the desktop: the same room for the chat and the app, no empty band, no oversized bars. One button measures it and puts it right.", 14, MUT, false));
        LinearLayout d1 = card("CHECK AND REPAIR");
        d1.addView(row(button("▶  Make it look like the desktop", 0xFF238636, v -> displayFix(prefs.getInt("vw", 1920)))));
        displayLog = new LinearLayout(this); displayLog.setOrientation(LinearLayout.VERTICAL); d1.addView(displayLog); add(dr, d1);
        LinearLayout d2 = card("HOW MUCH FITS");
        final int[] sizes = { 1600, 1920, 2240, 2560, 2880 }; final String[] names = { "Bigger text", "Desktop", "More room", "Even more", "Most" };
        for (int k = 0; k < sizes.length; k++) { final int w = sizes[k]; sizeBtn[k] = button(names[k] + "\n" + w + " wide", 0xFF24303D, v -> displayFix(w)); }
        d2.addView(row(sizeBtn[0], sizeBtn[1], sizeBtn[2])); d2.addView(row(sizeBtn[3], sizeBtn[4])); markSize(prefs.getInt("vw", 1920));
        d2.addView(text("Your choice is remembered: the button above brings it back whenever something changed it.", 12, MUT, false)); add(dr, d2);
        displayView = new ScrollView(this); displayView.setBackgroundColor(BG); displayView.addView(dr);
        // the Claude tab: only the conversation with this repo's agent (the one that builds this app), on the phone
        // itself: the harness's one-agent chat page (/remote?chat=) in a second web view, sharing the Remote tab's sign-in
        chat = new android.webkit.WebView(this); chat.setBackgroundColor(BG);
        chat.getSettings().setJavaScriptEnabled(true); chat.getSettings().setDomStorageEnabled(true);
        chat.setWebViewClient(new android.webkit.WebViewClient() { @Override public void onPageFinished(android.webkit.WebView v, String u) { v.evaluateJavascript(Ph.CHAT_FIRST, null); } });
        // loaded in the background as soon as the app starts, so the tab shows the chat the moment it is opened
        ui.postDelayed(() -> { try { final String cb = addr(); if (chatLoaded == null && signedIn(cb)) { chatLoaded = cb + "/studio?agent=" + REPO; chat.loadUrl(chatLoaded); trace("claude tab: chat page loading in the background"); } } catch (Throwable ignored) { } }, 1500);
        chat.addJavascriptInterface(new Bridge(), "GlassesDesk");   // its Dictate button
        tabChat = button("Claude", 0xFF24303D, v -> tab(7));
        ui.postDelayed(() -> doExtra(getIntent()), 1500);
        tv = new Tv(this); tvView = tv.build(); tabTv = button("TV", 0xFF24303D, v -> tab(8));
        pc = new Pc(this); pcView = pc.build(); tabPc = button("PC", 0xFF24303D, v -> tab(9));
        state = new State(this); stateView = state.build(); tabState = button("State", 0xFF24303D, v -> tab(10));
        surf = new Surf(this); surfView = surf.build(); tabSurf = button("Surfing", 0xFF24303D, v -> tab(12));
        tabDoctor = button("Doctor", 0xFF24303D, v -> tab(prefs.getInt("doctor", 5)));
        hist = new Hist(this); histView = hist.build(); tabHist = button("Messages", 0xFF24303D, v -> tab(15));
        ph = new Ph(this); tabPhone = button("Phone", 0xFF24303D, v -> tab(prefs.getInt("phone", 13))); tabBs = button("Babysitter", 0xFF24303D, v -> tab(13)); tabAg = button("Chat", 0xFF24303D, v -> tab(14));
        ui.postDelayed(() -> { if (tv != null) tv.ensureRows(); ownRestore(); }, 3000);   // the surfing list is made ready at start, whichever tab is open
        // Five tabs, one job each. The checks and repairs are the Doctor's, as sub-tabs in a second row that only shows there.
        // (The Remote and the Mouse tab are gone: the TV tab does both jobs. Their views stay, unshown: signing in still uses the first.)
        for (Button tb : new Button[] { tabHist, tabPhone, tabBs, tabAg, tabRemote, tabTv, tabState, tabPc, tabMouse, tabChat, tabHarness, tabDisplay, tabOne, tabAway, tabSurf, tabDoctor }) {
            tb.setPadding(dp(1), dp(9), dp(1), dp(9)); tb.setMinHeight(0); tb.setMinimumHeight(0); tb.setMinWidth(0); tb.setMinimumWidth(0); tb.setMaxLines(1);
            tb.setAutoSizeTextTypeUniformWithConfiguration(8, 13, 1, android.util.TypedValue.COMPLEX_UNIT_SP);
        }
        LinearLayout tabs = new LinearLayout(this); tabs.setOrientation(LinearLayout.HORIZONTAL);
        for (Button tb : new Button[] { tabTv, tabPhone, tabHist, tabState, tabPc, tabDoctor }) { LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1); tp.setMargins(dp(2), dp(2), dp(2), dp(2)); tabs.addView(tb, tp); }
        doctorRow = new LinearLayout(this); doctorRow.setOrientation(LinearLayout.HORIZONTAL); doctorRow.setBackgroundColor(BG); doctorRow.setPadding(dp(8), 0, dp(8), dp(2));
        for (Button tb : new Button[] { tabHarness, tabDisplay, tabOne, tabAway, tabSurf }) { LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1); tp.setMargins(dp(2), dp(2), dp(2), dp(2)); doctorRow.addView(tb, tp); } tabs.setPadding(dp(8), android.os.Build.VERSION.SDK_INT >= 30 ? dp(4) : dp(34), dp(8), dp(2)); tabs.setBackgroundColor(BG);
        phoneRow = new LinearLayout(this); phoneRow.setOrientation(LinearLayout.HORIZONTAL); phoneRow.setBackgroundColor(BG); phoneRow.setPadding(dp(8), 0, dp(8), dp(2));
        for (Button tb : new Button[] { tabBs, tabAg, tabChat }) { LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1); tp.setMargins(dp(2), dp(2), dp(2), dp(2)); phoneRow.addView(tb, tp); }
        android.widget.FrameLayout body = new android.widget.FrameLayout(this); body.addView(sv); body.addView(oneView); body.addView(mouseView); body.addView(awayView); body.addView(harnessView); body.addView(displayView); body.addView(chat); body.addView(tvView); body.addView(pcView); body.addView(stateView); body.addView(surfView); body.addView(histView); body.addView(ph.bs); body.addView(ph.ag); body.addView(web); body.addView(ph.dock(), new android.widget.FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM)); deskView = sv; deskLog = log;
        LinearLayout all = new LinearLayout(this); all.setOrientation(LinearLayout.VERTICAL); all.setBackgroundColor(BG); all.addView(tabs); all.addView(doctorRow); all.addView(phoneRow);
        all.addView(body, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        // One swiping surface, always in the same place on every tab, big enough to hit without looking:
        // up = Remote <-> Mouse (from One / Two: to the Remote); sideways = the Remote's previous / next slide.
        swipeBar = text("", 14, BLUE, true); swipeBar.setGravity(Gravity.CENTER); swipeBar.setBackground(box(PANEL, LINE, 0));
        swipeBar.setOnTouchListener(new View.OnTouchListener() { float x0, y0; public boolean onTouch(View v, android.view.MotionEvent e) {
            if (e.getActionMasked() == android.view.MotionEvent.ACTION_DOWN) { x0 = e.getRawX(); y0 = e.getRawY(); }
            else if (e.getActionMasked() == android.view.MotionEvent.ACTION_UP) {
                float dx = e.getRawX() - x0, dy = e.getRawY() - y0;
                if (dy < -dp(24) && Math.abs(dy) > Math.abs(dx)) tab(cur == 0 ? 3 : 0);
                else if (Math.abs(dx) > dp(36) && Math.abs(dx) > Math.abs(dy)) { if (cur != 0) tab(0); else web.evaluateJavascript("window.__remoteSlide && window.__remoteSlide(" + (dx < 0 ? 1 : -1) + ")", null); }
            }
            return true; } });
        all.addView(swipeBar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(150)));
        setContentView(all); allView = all;
        // This app places itself around the system bars and the keyboard by hand, so each tab can choose: every tab shrinks
        // for the keyboard as usual, except the TV tab, where nothing moves and only its message bar rides on top of the keyboard.
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            all.setOnApplyWindowInsetsListener((v, ins) -> {
                android.graphics.Insets sb = ins.getInsets(android.view.WindowInsets.Type.systemBars());
                topH = sb.top; navH = sb.bottom; imeH = ins.getInsets(android.view.WindowInsets.Type.ime()).bottom; applyInsets(); return ins;
            });
        }
        tab(8);   // the app opens on the TV tab
    }
    android.webkit.WebView web; View deskView; ScrollView oneView; LinearLayout oneLog, deskLog; Button tabRemote, tabOne, tabGlasses, tabMouse, tabAway, tabHarness; ScrollView harnessView, displayView; LinearLayout harnessLog, displayLog; Button tabDisplay, tabChat, tabTv, tabPc; Tv tv; View tvView; Pc pc; View pcView; State state; View stateView; Button tabState; Surf surf; View surfView; Button tabSurf, tabDoctor; Ph ph; Button tabPhone, tabBs, tabAg; LinearLayout phoneRow; Hist hist; View histView; Button tabHist; LinearLayout doctorRow; android.webkit.WebView chat; String chatLoaded; ScrollView awayView; LinearLayout awayLog; TextView swipeBar; int cur; String remoteLoaded; Mouse mouse; View mouseView;
    /** Signing in to the harness (Doctor → Harness): its own page, in this app, where the password is typed once. The page
     *  is left again by itself the moment the sign-in is there. */
    void signIn() { remoteLoaded = null; tab(0); }
    final Runnable signedInWatch = new Runnable() { public void run() {
        if (cur != 0) return;
        final String b = addr(); final Runnable me = this;
        // the same two things the Harness check asks for, so it cannot send the user back here in a circle
        work.execute(() -> { final boolean in = signedIn(b) && get(b + "/api/dock", b) == 200; ui.post(() -> { if (cur != 0) return; if (in) { trace("signed in: back to the Harness doctor"); tab(5); harnessFix(); } else ui.postDelayed(me, 1500); }); });
    } };
    /** Remote = the harness's /remote page (it pairs once with the PIN a signed-in harness window shows; this app never sees a password). */
    void tab(int which) {
        final boolean remote = which == 0; cur = which; prefs.edit().putInt("tab", which).apply();
        swipeBar.setText(which == 0 ? "⌃  swipe up: Mouse\n←  →  swipe sideways: slides" : which == 3 ? "⌃  swipe up: Remote" : "⌃  swipe up: Remote");
        web.setVisibility(remote ? View.VISIBLE : View.GONE); oneView.setVisibility(which == 1 ? View.VISIBLE : View.GONE); if (which == 1) desktopCheck(); deskView.setVisibility(which == 2 ? View.VISIBLE : View.GONE); mouseView.setVisibility(which == 3 ? View.VISIBLE : View.GONE); awayView.setVisibility(which == 4 ? View.VISIBLE : View.GONE); tabAway.setBackground(box(which == 4 ? 0xFF1F4F7D : 0xFF24303D, 0, 12)); if (which == 4) refreshAway(); tabMouse.setBackground(box(which == 3 ? 0xFF1F4F7D : 0xFF24303D, 0, 12)); if (which == 3) mouse.show();
        if (!busy) log = which == 1 ? oneLog : which == 4 ? awayLog : which == 5 ? harnessLog : which == 6 ? displayLog : deskLog;
        tabRemote.setBackground(box(remote ? 0xFF1F4F7D : 0xFF24303D, 0, 12)); tabOne.setBackground(box(which == 1 ? 0xFF1F4F7D : 0xFF24303D, 0, 12)); tabHarness.setBackground(box(which == 5 ? 0xFF1F4F7D : 0xFF24303D, 0, 12)); harnessView.setVisibility(which == 5 ? View.VISIBLE : View.GONE); displayView.setVisibility(which == 6 ? View.VISIBLE : View.GONE); tabDisplay.setBackground(box(which == 6 ? 0xFF1F4F7D : 0xFF24303D, 0, 12));
        tvView.setVisibility(which == 8 ? View.VISIBLE : View.GONE); tabTv.setBackground(box(which == 8 ? 0xFF1F4F7D : 0xFF24303D, 0, 12)); applyInsets();
        final boolean doc = which == 5 || which == 6 || which == 1 || which == 4 || which == 12 || which == 0;   // 0: the sign-in page, opened from the Harness doctor
        doctorRow.setVisibility(doc ? View.VISIBLE : View.GONE); tabDoctor.setBackground(box(doc ? 0xFF1F4F7D : 0xFF24303D, 0, 12)); if (doc && which != 0) prefs.edit().putInt("doctor", which).apply();
        surfView.setVisibility(which == 12 ? View.VISIBLE : View.GONE); tabSurf.setBackground(box(which == 12 ? 0xFF1F4F7D : 0xFF24303D, 0, 12)); if (which == 12) surf.show(); else surf.hide();
        ui.removeCallbacks(signedInWatch); if (which == 0) ui.postDelayed(signedInWatch, 1500);
        hist.show(which == 15); tabHist.setBackground(box(which == 15 ? 0xFF1F4F7D : 0xFF24303D, 0, 12));
        final boolean phone = which == 13 || which == 14 || which == 7;   /* the Phone tab: the Babysitter, the picked agent's chat, and this app's own agent (Claude) */
        phoneRow.setVisibility(phone ? View.VISIBLE : View.GONE); tabPhone.setBackground(box(phone ? 0xFF1F4F7D : 0xFF24303D, 0, 12)); if (phone) prefs.edit().putInt("phone", which).apply();
        tabBs.setBackground(box(which == 13 ? 0xFF1F4F7D : 0xFF24303D, 0, 12)); tabAg.setBackground(box(which == 14 ? 0xFF1F4F7D : 0xFF24303D, 0, 12)); ph.show(which);
        stateView.setVisibility(which == 10 ? View.VISIBLE : View.GONE); tabState.setBackground(box(which == 10 ? 0xFF1F4F7D : 0xFF24303D, 0, 12)); if (which == 10) state.show(); else state.hide();
        pcView.setVisibility(which == 9 ? View.VISIBLE : View.GONE); tabPc.setBackground(box(which == 9 ? 0xFF1F4F7D : 0xFF24303D, 0, 12)); if (which == 9) pc.show();
        if (which == 8) tv.show(); swipeBar.setVisibility(View.GONE);   // the swipe bar led to the Remote tab, which is gone   // the TV tab uses that room for its message box
        chat.setVisibility(which == 7 ? View.VISIBLE : View.GONE); tabChat.setBackground(box(which == 7 ? 0xFF1F4F7D : 0xFF24303D, 0, 12));
        if (which == 7) { final String cb = addr(); final String want = cb + (signedIn(cb) ? "/studio?agent=" + REPO : "/studio"); if (!want.equals(chatLoaded)) { chatLoaded = want; chat.loadUrl(want); } } tabGlasses.setBackground(box(which == 2 ? 0xFF1F4F7D : 0xFF24303D, 0, 12));
        if (remote) {
            // no PIN: signed out, the harness's ordinary password page comes first (typed once, the cookie keeps), then the remote
            final String b = addr(); String want = b + (signedIn(b) ? "/remote" : "/studio");
            if (!want.equals(remoteLoaded)) { remoteLoaded = want; web.loadUrl(want); }
            ui.removeCallbacks(toRemote); if (!signedIn(b)) ui.postDelayed(toRemote, 1000);
        }
    }
    boolean signedIn(String b) { String c = android.webkit.CookieManager.getInstance().getCookie(b); return c != null && c.contains("claudeweb_session="); }
    final Runnable toRemote = new Runnable() { public void run() {
        if (web.getVisibility() != View.VISIBLE) return; String b = addr();
        if (signedIn(b)) { android.webkit.CookieManager.getInstance().flush(); remoteLoaded = b + "/remote"; web.loadUrl(remoteLoaded); } else ui.postDelayed(this, 1000);
    } };
    @Override public void onBackPressed() { if (cur == 14) tab(13); else if (chat.getVisibility() == View.VISIBLE && chat.canGoBack()) chat.goBack(); else if (web.getVisibility() == View.VISIBLE && web.canGoBack()) web.goBack(); else super.onBackPressed(); }

    LinearLayout allView; int topH, navH, imeH;
    void applyInsets() {
        if (allView == null || android.os.Build.VERSION.SDK_INT < 30) return;
        allView.setPadding(0, topH, 0, cur == 8 ? navH : Math.max(navH, imeH));
        if (tv != null) tv.lift(cur == 8 ? Math.max(0, imeH - navH) : 0);
    }
    /** The harness address in use. Before the first check has run: the Tailscale one (it works at home and away; the home Wi-Fi one only at home). */
    String addr() { return picked != null ? picked : !away().isEmpty() ? away() : base(); }
    String away() { String s = awayField.getText().toString().trim(); while (s.endsWith("/")) s = s.substring(0, s.length() - 1); return s; }
    String base() { String s = baseField.getText().toString().trim(); while (s.endsWith("/")) s = s.substring(0, s.length() - 1); return s; }

    @Override protected void onResume() { super.onResume(); refresh(); refreshAway(); ui.removeCallbacks(tick); ui.postDelayed(tick, 15000); }
    @Override protected void onPause() { super.onPause(); ui.removeCallbacks(tick); }
    final Runnable tick = new Runnable() { public void run() { if (!busy) refresh(); ui.postDelayed(this, 15000); } };

    void check(List<String[]> out, String state, String label, String note) { out.add(new String[] { state, label, note }); }
    /** The checks: read only, nothing is changed. */
    void refresh() {
        final String home = base(), away = away();
        work.execute(() -> { try {
            List<String[]> c = new ArrayList<>(); String alarm = null;
            String err = adb.connected() ? null : adb.connect();
            if (err != null) { check(c, "fail", "This app can reach the phone's controls", err); show(c, null); return; }
            check(c, "ok", "This app can reach the phone's controls", "connected");
            if (!granted) { granted = true; adb.sh("pm grant desk.glasses android.permission.RECORD_AUDIO; pm grant desk.glasses android.permission.POST_NOTIFICATIONS; appops set desk.glasses REQUEST_INSTALL_PACKAGES allow", 8000); }
            int bat = phone.battery(); check(c, bat < 20 ? "fail" : bat < 40 ? "warn" : "ok", "Battery", bat + " %" + (bat < 40 ? " — the glasses draw from the phone" : ""));
            Phone.Disp g = phone.glasses();
            if (g == null) check(c, "warn", "Glasses", "not plugged in");
            else if (g.w > 1920) { check(c, "fail", "Glasses", g.w + "×" + g.h + ": 3D or UltraWide is ON"); alarm = "⚠ The glasses are in 3D or UltraWide. That doubles the picture or makes it run away.\nOn the glasses: red button twice → Spatial Screen → UltraWide Mode off, and 3D Mode off."; }
            else check(c, "ok", "Glasses", g.w + "×" + g.h + " (2D)");
            // The Tailscale address first, wherever the phone is: one address at home and away keeps one sign-in
            // (a browser keeps its sign-in per address). The home address only while Tailscale is not ready.
            String use = away; int code = away.isEmpty() ? 0 : http(away + "/api/health");
            if (code != 200) { int c2 = http(home + "/api/health"); if (c2 == 200 || code == 0) { use = home; code = c2; } }
            final boolean moved = !use.equals(picked); picked = use; if (moved) ui.post(() -> { if (cur == 0 || cur == 7) tab(cur); });   // a web tab opened on the other address follows
            final String base = use + (use.equals(home) ? "  (home Wi-Fi only)" : "  (through Tailscale: works anywhere)");
            check(c, code == 200 ? "ok" : "fail", "Harness reachable", code == 200 ? base : code == 403 ? "refused: this phone's address is not on the harness's guest list (harness → Guests)" : code == 0 ? "no answer from " + home + (away.isEmpty() ? ". Away from home: Tailscale on the PC and this phone, and the PC's Tailscale address below" : " nor from " + away + ": is Tailscale switched on on this phone?") : "answered " + code);
            boolean sp = phone.spaceOpen(); List<Phone.Disp> ps = phone.panels();
            check(c, sp ? "ok" : "warn", "pocket-xr Space", sp ? "open, " + ps.size() + " window(s)" : "closed" + (ps.isEmpty() ? "" : " (" + ps.size() + " window(s) kept)"));
            show(c, alarm);
        } catch (Throwable e) { android.util.Log.e("GlassesDesk", "checks failed", e); } });
    }
    // ---- away from home: every row is a check; a row that can be repaired from here carries a Fix button ----
    void refreshAway() {
        final String away = away();
        work.execute(() -> { try {
            if (!adb.connected() && adb.connect() != null) return;
            List<String[]> c = new ArrayList<>();
            boolean inst = phone.sh("pm list packages com.tailscale.ipn").contains("com.tailscale.ipn");
            String ip = inst ? phone.tailscaleIp() : "";
            c.add(new String[] { inst ? "ok" : "fail", "Tailscale installed on this phone", inst ? "yes" : "not installed. Fix opens it in the Play Store: install, open, sign in.", inst ? null : "tsInstall" });
            c.add(new String[] { !ip.isEmpty() ? "ok" : "fail", "Tailscale switched on", !ip.isEmpty() ? "this phone is " + ip : inst ? "off, or not signed in yet" : "needs the row above", inst && ip.isEmpty() ? "tsOn" : null });
            int code = ip.isEmpty() || away.isEmpty() ? 0 : http(away + "/api/health");
            c.add(new String[] { code != 0 ? "ok" : "fail", "The PC answers over Tailscale", code != 0 ? away : ip.isEmpty() ? "needs the rows above" : "no answer from " + away + ". On the PC: Tailscale installed, signed in with the same account, switched on (the PC cockpit's Harness desk tab has the Fix).", null });
            c.add(new String[] { code == 200 ? "ok" : "fail", "The harness lets this phone in", code == 200 ? "yes: you can work from anywhere" : code == 403 ? "refused. On the PC: harness → Guests → add " + ip : code == 0 ? "needs the row above" : "answered " + code, null });
            ui.post(() -> {
                awayChecks.removeAllViews();
                for (String[] x : c) {
                    TextView t = text(("ok".equals(x[0]) ? "✓  " : "✗  ") + x[1] + "\n     " + x[2], 14, "ok".equals(x[0]) ? OK : BAD, false); t.setPadding(0, dp(3), 0, dp(3));
                    if (x[3] == null) { awayChecks.addView(t); continue; }
                    LinearLayout r = new LinearLayout(this); r.setOrientation(LinearLayout.HORIZONTAL); r.setGravity(Gravity.CENTER_VERTICAL);
                    r.addView(t, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
                    final String fix = x[3]; r.addView(button("Fix", 0xFF238636, v -> fix(fix)), new LinearLayout.LayoutParams(dp(84), ViewGroup.LayoutParams.WRAP_CONTENT));
                    awayChecks.addView(r);
                }
            });
        } catch (Throwable e) { android.util.Log.e("GlassesDesk", "away checks failed", e); } });
    }
    /** The Away tab's one button: each step is checked, repaired where this app can, and the run stops at the first thing only a human can do. */
    boolean keepLog; Runnable after;
    /** The Tailscale steps, each checked and repaired where this app can. True = the harness lets this phone in through Tailscale. */
    boolean awaySteps(String away) {
        if (!phone.sh("pm list packages com.tailscale.ipn").contains("com.tailscale.ipn")) {
            phone.sh("am start -a android.intent.action.VIEW -d 'market://details?id=com.tailscale.ipn' >/dev/null 2>&1");
            line("fail", "Tailscale is not on this phone. Its Play Store page is open: Install, open it, sign in. Then press the button again."); return false;
        }
        line("ok", "Tailscale is installed");
        String ip = phone.tailscaleIp();
        if (ip.isEmpty()) {
            line("run", "Switching Tailscale on…");
            phone.sh("am broadcast -a com.tailscale.ipn.CONNECT_VPN -n com.tailscale.ipn/.IPNReceiver >/dev/null 2>&1");
            for (int i = 0; i < 6 && ip.isEmpty(); i++) { Phone.pause(1500); ip = phone.tailscaleIp(); }
        }
        if (ip.isEmpty()) {
            phone.sh("monkey -p com.tailscale.ipn -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1");
            line("fail", "Tailscale would not switch on. It is open now: sign in (same account as the PC) and allow the VPN. Then press the button again."); return false;
        }
        line("ok", "Tailscale is on: this phone is " + ip + " (always the same address)");
        int code = away.isEmpty() ? 0 : http(away + "/api/health");
        for (int i = 0; i < 3 && code == 0; i++) { Phone.pause(2500); code = http(away + "/api/health"); }
        if (code == 0) { line("fail", "The PC does not answer at " + away + ". The PC must be on, with Tailscale signed in to the same account (its tray icon). Nothing to fix on the phone."); return false; }
        line("ok", "The PC answers through Tailscale");
        if (code == 403) { line("fail", "The harness refuses this phone. Once, at the PC: the harness window → IP filter → approve " + ip + ". Then press the button again."); return false; }
        if (code != 200) { line("fail", "The harness answered " + code + " at " + away); return false; }
        line("ok", "The harness lets this phone in");
        return true;
    }
    /** The button on Doctor → Away: only the Tailscale part. */
    void awayFix() {
        if (busy) return; busy = true; log = awayLog; log.removeAllViews(); final String away = away();
        work.execute(() -> { try {
            if (!adb.connected() && adb.connect() != null) { line("fail", "This app cannot reach the phone's controls: " + adb.state); return; }
            if (!awaySteps(away)) return;
            picked = away;
            final boolean in = signedIn(away);
            if (in) line("ok", "This app is signed in at this address");
            else line("warn", "One thing left: Doctor → Harness → Fix opens the sign-in; type the harness password there once. It is kept after that.");
            line("info", in ? "Ready. This works from anywhere with internet, as long as the PC is on." : "Tailscale is ready. After that one sign-in this works from anywhere, as long as the PC is on.");
            ui.post(() -> { remoteLoaded = null; });
        } catch (Throwable e) { android.util.Log.e("GlassesDesk", "away", e); line("fail", String.valueOf(e)); } finally { busy = false; refresh(); refreshAway(); } });
    }

    /**
     * The Harness tab's one button: every link between the Remote and the screen in the glasses, checked, and repaired
     * where it is broken. Safe to press again at any time: a link that is fine is left alone.
     */
    void harnessFix() {
        if (busy) return; busy = true; log = harnessLog; log.removeAllViews(); final String away = away(), home = base();
        work.execute(() -> { boolean handed = false; try {
            // 1. the harness answers, and at which address
            int ca = away.isEmpty() ? 0 : http(away + "/api/health"), ch = ca == 200 ? 0 : http(home + "/api/health");
            final String base = ca == 200 ? away : ch == 200 ? home : null;
            if (base == null) {
                line("fail", ca == 403 || ch == 403 ? "The harness refuses this phone's address (its guest list). The button on Doctor → Away says which address to approve at the PC."
                    : "The harness does not answer, not through Tailscale (" + away + ") and not at home (" + home + "). Is Tailscale on (Doctor → Away)? Is the PC on?"); return;
            }
            picked = base; line("ok", "The harness answers at " + base + (base.equals(away) ? " (Tailscale: works anywhere)" : " (home Wi-Fi only)"));
            // 2. this app is signed in there
            if (!signedIn(base) || get(base + "/api/dock", base) != 200) {
                line("fail", "This app is not signed in to the harness at that address. The sign-in page is open now: type the harness password once. The check then goes on by itself.");
                ui.post(() -> { remoteLoaded = null; tab(0); }); return;
            }
            line("ok", "This app is signed in: it can send");
            ui.post(() -> { if (!(base + "/remote").equals(remoteLoaded)) remoteLoaded = null; });   // the Remote page follows the address
            // 3. our own screen is on the glasses and shows the harness
            if (ownScreen()) {
                if (glassesDisplay() < 0) { line("fail", "The glasses are not plugged in, or their screen is off. Plug them in (or put them on) and press this button again."); return; }
                line("run", "Putting our own screen on the glasses, freshly…");
                final ScreenActivity old = ScreenActivity.on; if (old != null) { old.runOnUiThread(old::finish); Phone.pause(1200); }
                ScreenActivity.wantUrl = null; final String err = ownOpenAgent("self", REPO, "Claude Web (this app)");
                if (err != null) { line("fail", err); return; }
                String st = "not started";
                for (int i = 0; i < 25; i++) { Phone.pause(1000); final ScreenActivity sc = ScreenActivity.on; st = sc == null ? "not started" : sc.state; if ("showing".equals(st) || st.startsWith("failed")) break; }
                final boolean ok = "showing".equals(st);
                line(ok ? "ok" : "fail", ok ? "Our own screen is on the glasses and shows the harness" : "Our own screen did not come up: " + st);
                line("info", ok ? "Connected. What you pick on the TV tab is shown in the glasses." : "Not complete: see the red line above.");
                if (ok && mouse != null) ui.post(() -> mouse.show());
                return;
            }
            if (listening(base, 1)) { line("ok", "The page in the glasses is listening to this app"); finishHarness(true); return; }
            if (forceNoHold || (!adb.connected() && adb.connect() != null)) {
                // After a phone restart this app has no hold on the phone (its debugging port is shut until the phone is next on
                // the PC's cable). Android itself lets any app open a page on a plugged-in screen, so the Remote and the glasses
                // still come up; only the Mouse, the text size and the Two-screens set-up need the hold.
                final int id = glassesDisplay();
                if (id < 0) { line("fail", "Nothing is listening because the glasses are not plugged in. Plug them in and press this button again."); return; }
                line("run", "Opening the harness in the glasses, signed in (without this app's hold on the phone)…");
                final String pin = mintPin(base); phone.pin = pin.length() == 6 ? pin : ""; final String url = phone.studio(base);
                ui.post(() -> { try {
                    Intent i = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url)).setPackage(Phone.CHROME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_MULTIPLE_TASK);
                    startActivity(i, android.app.ActivityOptions.makeBasic().setLaunchDisplayId(id).toBundle());
                } catch (Throwable e) { android.util.Log.e("GlassesDesk", "open on glasses", e); line("fail", "Android refused to open Chrome on the glasses: " + e.getMessage()); } });
                boolean ok = listening(base, 12);
                line(ok ? "ok" : "fail", ok ? "The page in the glasses is listening to this app" : "Chrome was sent to the glasses but the page is not listening. Look at it in the glasses, then press this button again.");
                line("warn", "The Mouse is off until the phone has been on the PC's cable once: a phone restart shuts the door it uses. The Remote works without it (its A− / A+ change the text size).");
                line("info", ok ? "Connected. What you press on the TV tab happens in the glasses." : "Not complete: see the red line above.");
                return;
            }
            if (phone.glasses() == null) { line("fail", "Nothing is listening because the glasses are not plugged in. Plug them in and press this button again."); return; }
            line("run", "Nothing in the glasses is listening: opening the harness there again, signed in…");
            final List<Phone.Disp> ps = phone.panels();
            if (!ps.isEmpty()) {   // the two-screen Space is up: only its left window is opened again, the Space stays
                final String pin = mintPin(base); phone.pin = pin.length() == 6 ? pin : "";
                phone.sh("am start --display " + ps.get(ps.size() - 1).id + " -a android.intent.action.VIEW -d '" + phone.studio(base) + "' -p " + Phone.CHROME + " >/dev/null 2>&1");
                boolean ok = listening(base, 10);
                line(ok ? "ok" : "fail", ok ? "The left window in the glasses is listening to this app" : "The left window was opened again but is still not listening. Look at it in the glasses: a sign-in box means the hand-over did not take.");
                finishHarness(ok); return;
            }
            handed = true;
            ui.post(() -> { busy = false; keepLog = true; after = () -> verifyScreen(base); withPin(pin -> worker("onescreen", base, pin)); });
        } catch (Throwable e) { android.util.Log.e("GlassesDesk", "harness fix", e); line("fail", String.valueOf(e)); } finally { if (!handed) { busy = false; refresh(); } } });
    }
    /** What the page in the glasses says about itself (the #vp= part of its heartbeat): css width, height, pixel ratio, page zoom, desktop site. Null = no page is listening, or it runs an older build. */
    static final class Vp { int w, h; float dpr, zoom; boolean desktop; String url = ""; }
    Vp viewport(String base) {
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(base + "/api/remote/screens").openConnection(); h.setConnectTimeout(4000); h.setReadTimeout(4000);
            String c = android.webkit.CookieManager.getInstance().getCookie(base); if (c != null) h.setRequestProperty("Cookie", c);
            if (h.getResponseCode() != 200) { h.disconnect(); return null; }
            java.util.Scanner sc = new java.util.Scanner(h.getInputStream(), "UTF-8").useDelimiter("\\A"); String body = sc.hasNext() ? sc.next() : ""; h.disconnect();
            org.json.JSONArray a = new org.json.JSONArray(body);
            for (int i = 0; i < a.length(); i++) {
                org.json.JSONObject o = a.getJSONObject(i); if (!"glasses".equals(o.optString("name"))) continue;
                Vp v = new Vp(); v.url = o.optString("url");
                java.util.regex.Matcher m = java.util.regex.Pattern.compile("#vp=(\\d+)x(\\d+)@([0-9.]+)z([0-9.]+)([dm])").matcher(v.url);
                if (m.find()) { v.w = Integer.parseInt(m.group(1)); v.h = Integer.parseInt(m.group(2)); v.dpr = Float.parseFloat(m.group(3)); v.zoom = Float.parseFloat(m.group(4)); v.desktop = "d".equals(m.group(5)); }
                return v;
            }
        } catch (Throwable e) { android.util.Log.e("GlassesDesk", "viewport", e); }
        return null;
    }
    boolean command(String base, String type, String args) { return command(base, type, args, "self"); }
    boolean command(String base, String type, String args, String screenOn) {
        // over a mobile line one request in a while is lost: a command that did not get through is tried once more
        if (commandOnce(base, type, args, screenOn)) return true;
        Phone.pause(700); trace("command " + type + " did not get through, trying once more");
        return commandOnce(base, type, args, screenOn);
    }
    boolean commandOnce(String base, String type, String args, String screenOn) {
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(base + "/api/remote/commands").openConnection(); h.setRequestMethod("POST"); h.setConnectTimeout(4000); h.setReadTimeout(4000);
            String c = android.webkit.CookieManager.getInstance().getCookie(base); if (c != null) h.setRequestProperty("Cookie", c);
            h.setRequestProperty("Content-Type", "application/json"); h.setDoOutput(true);
            h.getOutputStream().write(("{\"type\":\"" + type + "\",\"args\":" + args + ",\"screenOn\":\"" + screenOn + "\",\"screen\":\"glasses\"}").getBytes(java.nio.charset.StandardCharsets.UTF_8)); h.getOutputStream().close();
            int code = h.getResponseCode(); h.disconnect(); return code == 200;
        } catch (Throwable e) { return false; }
    }
    /**
     * The Display tab's button. The page in the glasses is measured through the harness (its own report), then put right:
     * the page zoom back to 100 % (a zoomed page leaves an empty band under it), and the glasses' screen scale set so the
     * page is `target` css pixels wide, as on the desktop. Safe to press again: what is right is left alone.
     */
    final Button[] sizeBtn = new Button[5];
    /** The chosen size is the blue one. */
    void markSize(int w) { final int[] sizes = { 1600, 1920, 2240, 2560, 2880 }; for (int k = 0; k < 5; k++) if (sizeBtn[k] != null) sizeBtn[k].setBackground(box(sizes[k] == w ? 0xFF1F4F7D : 0xFF24303D, 0, 12)); }
    void displayFix(int target) {
        if (ownScreen()) {
            // our own screen: the width is the app's own setting; the screen is opened again with it, showing what it showed
            prefs.edit().putInt("vw", target).apply(); markSize(target); log = displayLog; log.removeAllViews();
            if (ScreenActivity.on != null) ScreenActivity.refit(); else ownRestore();
            line("ok", "Our own screen now shows its pages " + target + " wide"); return;
        }
        if (busy) return; busy = true; log = displayLog; log.removeAllViews(); prefs.edit().putInt("vw", target).apply(); markSize(target);
        work.execute(() -> { try {
            final String base = picked != null ? picked : away();
            if (!signedIn(base)) { line("fail", "This app is not signed in to the harness. Press Fix on Doctor → Harness first."); return; }
            Vp v = viewport(base);
            if (v == null) { line("fail", "No page in the glasses is listening. Press Fix on Doctor → Harness first, then this button."); return; }
            if (v.w == 0) {   // a page loaded before this check existed: load it again
                line("run", "The page in the glasses is an older load: loading it again…");
                command(base, "navigate", "{\"url\":\"" + v.url.split("#")[0].replace("\"", "") + "\"}");
                for (int i = 0; i < 8 && (v == null || v.w == 0); i++) { Phone.pause(2000); v = viewport(base); }
                if (v == null || v.w == 0) { line("fail", "The page in the glasses does not report its size. Press Fix on Doctor → Harness, then this button again."); return; }
            }
            line("ok", "The page in the glasses reports: " + v.w + " × " + v.h + " (page zoom " + Math.round(v.zoom * 100) + " %)");
            if (!v.desktop) line("fail", "Chrome in the glasses is on the mobile site. In the glasses: Chrome's ⋮ menu → Desktop site. Then press this button again.");
            else line("ok", "Chrome is on the desktop site");
            if (Math.abs(v.zoom - 1f) > 0.01f) {
                command(base, "zoom", "{\"dir\":\"reset\"}");
                for (int i = 0; i < 6 && Math.abs(v.zoom - 1f) > 0.01f; i++) { Phone.pause(1500); Vp n = viewport(base); if (n != null && n.w > 0) v = n; }
                line(Math.abs(v.zoom - 1f) <= 0.01f ? "ok" : "fail", Math.abs(v.zoom - 1f) <= 0.01f ? "Page zoom put back to 100 % (it was leaving an empty band under the page)" : "The page zoom would not go back to 100 %.");
            } else line("ok", "Page zoom is 100 %: no empty band");
            if (Math.abs(v.w - target) <= target * 0.03f) { line("ok", "The page is " + v.w + " wide: as asked (" + target + ")"); line("info", "It looks like the desktop."); return; }
            if (!adb.connected() && adb.connect() != null) { line("fail", "The page is " + v.w + " wide, not " + target + ". Changing the screen's scale needs this app's hold on the phone, lost since the phone restarted (the PC's cable brings it back)."); return; }
            final int id = phone.hdmiId(); if (id < 0) { line("fail", "The glasses are not plugged in."); return; }
            for (int round = 0; round < 3 && Math.abs(v.w - target) > target * 0.03f; round++) {
                String d = phone.sh("wm density -d " + id); java.util.regex.Matcher o = java.util.regex.Pattern.compile("Override density: (\\d+)").matcher(d), ph = java.util.regex.Pattern.compile("Physical density: (\\d+)").matcher(d);
                int cur = o.find() ? Integer.parseInt(o.group(1)) : ph.find() ? Integer.parseInt(ph.group(1)) : 160;
                int next = Math.max(72, Math.min(320, Math.round(cur * (float) v.w / target)));
                if (next == cur) break;
                line("run", "Screen scale " + cur + " → " + next + " (the page is " + v.w + " wide, " + target + " wanted)…");
                phone.sh("wm density " + next + " -d " + id); final int before = v.w;
                for (int i = 0; i < 8; i++) { Phone.pause(1500); Vp n = viewport(base); if (n != null && n.w > 0 && n.w != before) { v = n; break; } }
            }
            boolean ok = Math.abs(v.w - target) <= target * 0.03f;
            line(ok ? "ok" : "fail", ok ? "The page is now " + v.w + " × " + v.h : "The page is " + v.w + " wide; " + target + " could not be reached.");
            line("info", ok ? "It looks like the desktop. The scale is kept for this screen; press this button if anything changes it." : "Not complete: see the red line above.");
        } catch (Throwable e) { android.util.Log.e("GlassesDesk", "display fix", e); line("fail", String.valueOf(e)); } finally { busy = false; } });
    }
    long myVersion() { try { return getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode(); } catch (Exception e) { return 0; } }
    String myVersionName() { try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "?"; } }
    /** The app updates itself from the harness (the copy glasses-app/build.sh leaves in a harness-served folder); Android asks once to confirm. */
    void updateApp() {
        if (busy) return; busy = true; log = harnessLog; log.removeAllViews();
        work.execute(() -> { try {
            final String base = picked != null ? picked : away(), dir = base + "/api/localview/" + REPO + "/app/events-feed/glasses-desk/", cookie = android.webkit.CookieManager.getInstance().getCookie(base);
            HttpURLConnection h = (HttpURLConnection) new URL(dir + "glasses-desk.json?t=" + System.currentTimeMillis()).openConnection(); h.setConnectTimeout(6000); h.setReadTimeout(6000); if (cookie != null) h.setRequestProperty("Cookie", cookie);
            int code = h.getResponseCode();
            if (code != 200) { line("fail", code == 401 || code == 403 ? "Not signed in to the harness: press Fix above first." : "The harness has no app build to offer (answered " + code + ")."); return; }
            java.util.Scanner sc = new java.util.Scanner(h.getInputStream(), "UTF-8").useDelimiter("\\A"); org.json.JSONObject j = new org.json.JSONObject(sc.hasNext() ? sc.next() : "{}"); h.disconnect();
            long theirs = j.optLong("versionCode"), mine = myVersion();
            if (theirs <= mine) { line("ok", "This app is the newest build (" + myVersionName() + ")"); return; }
            line("run", "Newer build " + j.optString("versionName") + " (this is " + myVersionName() + "): downloading…");
            h = (HttpURLConnection) new URL(dir + "glasses-desk.apk?t=" + theirs).openConnection(); h.setConnectTimeout(8000); h.setReadTimeout(20000); if (cookie != null) h.setRequestProperty("Cookie", cookie);
            if (h.getResponseCode() != 200) { line("fail", "The download answered " + h.getResponseCode()); return; }
            android.content.pm.PackageInstaller pi = getPackageManager().getPackageInstaller();
            android.content.pm.PackageInstaller.SessionParams sp = new android.content.pm.PackageInstaller.SessionParams(android.content.pm.PackageInstaller.SessionParams.MODE_FULL_INSTALL); sp.setAppPackageName(getPackageName());
            int sid = pi.createSession(sp); long n = 0;
            try (android.content.pm.PackageInstaller.Session ses = pi.openSession(sid)) {
                try (java.io.InputStream in = h.getInputStream(); java.io.OutputStream out = ses.openWrite("base.apk", 0, -1)) {   // both closed before the commit, once
                    byte[] buf = new byte[65536]; int r; while ((r = in.read(buf)) > 0) { out.write(buf, 0, r); n += r; }
                    ses.fsync(out);
                }
                android.app.PendingIntent back = android.app.PendingIntent.getActivity(this, 9, new Intent(this, MainActivity.class).setAction("desk.glasses.INSTALL"), android.app.PendingIntent.FLAG_MUTABLE | android.app.PendingIntent.FLAG_UPDATE_CURRENT);
                ses.commit(back.getIntentSender());
            }
            line("ok", "Downloaded (" + (n / 1024) + " KB). Android asks to confirm: press Update. The app closes; open it again.");
        } catch (Throwable e) { android.util.Log.e("GlassesDesk", "update", e); line("fail", "Update failed: " + e); } finally { busy = false; } });
    }
    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        doExtra(i);
        if (!"desk.glasses.INSTALL".equals(i.getAction())) return;
        int st = i.getIntExtra(android.content.pm.PackageInstaller.EXTRA_STATUS, -99);
        if (st == android.content.pm.PackageInstaller.STATUS_PENDING_USER_ACTION) { Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT); if (ask != null) startActivity(ask); }
        else if (st != android.content.pm.PackageInstaller.STATUS_SUCCESS) { log = harnessLog; line("fail", "Android did not install it: " + i.getStringExtra(android.content.pm.PackageInstaller.EXTRA_STATUS_MESSAGE)); }
    }
    // ---- the PC's desktop in the glasses ----
    // Our own mirror (desk-mirror on the PC), served by the harness as one of its local apps: a page in the same Chrome
    // that shows the harness. The harness sign-in is its gate and Tailscale its road: no other app, no Windows password.
    static final String MIRROR = "/api/localview/" + REPO + "/app/pc-desktop/";
    LinearLayout deskChecks; volatile boolean desktopShowing; long restartAsked;
    int post(String url, String base, String json) {
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection(); h.setRequestMethod("POST"); h.setConnectTimeout(5000); h.setReadTimeout(8000);
            String c = android.webkit.CookieManager.getInstance().getCookie(base); if (c != null) h.setRequestProperty("Cookie", c);
            h.setRequestProperty("Content-Type", "application/json"); h.setRequestProperty("X-Repo-Id", REPO); h.setDoOutput(true);
            h.getOutputStream().write(json.getBytes(java.nio.charset.StandardCharsets.UTF_8)); h.getOutputStream().close();
            int code = h.getResponseCode(); h.disconnect(); return code;
        } catch (Throwable e) { return 0; }
    }
    /** What the mirror on the PC says about itself, through the harness. null when it does not answer. Started once when it is down. */
    org.json.JSONObject mirrorInfo(String base, boolean start) {
        for (int i = 0; i < 2; i++) {
            try { String t = body(base + MIRROR + "info", base); if (!t.isEmpty()) return new org.json.JSONObject(t); } catch (Exception ignored) { }
            if (!start || i > 0) break;
            post(base + "/api/local-apps/run", base, "{\"port\":5340}");
            Phone.pause(5000);
        }
        return null;
    }
    void deskNote(String s) { android.util.Log.i("GlassesDesk", "desktop: " + s); if (tv != null) tv.note(s); if (pc != null) pc.say(s); ui.post(() -> { if (deskChecks != null) { TextView t = text("→  " + s, 14, BLUE, true); t.setPadding(0, dp(3), 0, dp(3)); deskChecks.addView(t); } }); }
    void desktopCheck() {
        work.execute(() -> {
            final String base = addr(); final List<String[]> c = new ArrayList<>();
            boolean in = signedIn(base) && get(base + "/api/dock", base) == 200;
            c.add(new String[] { in ? "ok" : "fail", "This app is signed in to the harness", in ? base : "no: Doctor → Harness → Fix", null });
            org.json.JSONObject info = in ? mirrorInfo(base, false) : null;
            c.add(new String[] { info != null ? "ok" : "fail", "The PC hands out its screen", info != null ? "its mirror answers through the harness" : "the mirror on the PC does not answer. Fix starts it.", info != null || !in ? null : "start" });
            if (info != null) {
                boolean locked = info.optBoolean("locked"), saver = info.optBoolean("saverLocks");
                c.add(new String[] { locked ? "fail" : "ok", "The PC is unlocked", locked ? "it shows its Windows sign-in screen, so there is no desktop to show. Someone has to unlock it at the PC. Do NOT restart it from afar: on 2026-12-29 it did not sign itself in after a restart (the stored sign-in password was wrong)." : info.optJSONArray("monitors").length() + " screen(s)", null });
                c.add(new String[] { saver ? "warn" : "ok", "The PC does not lock itself", saver ? "its screen saver locks it after some idle minutes. Fix turns that off." : "screen saver lock is off", saver ? "nolock" : null });
            }
            boolean g = glassesDisplay() >= 0, l = in && listening(base, 1);
            c.add(new String[] { g ? "ok" : "fail", "Glasses plugged in", g ? "yes" : "no", null });
            c.add(new String[] { l || desktopShowing ? "ok" : "warn", "A page in the glasses to show it on", l ? "the harness page is listening" : desktopShowing ? "the desktop is showing" : "the harness page is not listening: Doctor → Harness → Fix", null });
            ui.post(() -> {
                deskChecks.removeAllViews();
                for (String[] x : c) {
                    TextView t = text(("ok".equals(x[0]) ? "✓  " : "fail".equals(x[0]) ? "✗  " : "!  ") + x[1] + "\n     " + x[2], 14, "ok".equals(x[0]) ? OK : "fail".equals(x[0]) ? BAD : AMB, false); t.setPadding(0, dp(3), 0, dp(3));
                    if (x[3] == null) { deskChecks.addView(t); continue; }
                    final String fix = x[3];
                    LinearLayout r = new LinearLayout(this); r.setOrientation(LinearLayout.HORIZONTAL); r.setGravity(Gravity.CENTER_VERTICAL);
                    r.addView(t, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
                    r.addView(button("Fix", 0xFF238636, v -> desktopFix(fix)), new LinearLayout.LayoutParams(dp(84), ViewGroup.LayoutParams.WRAP_CONTENT));
                    deskChecks.addView(r);
                }
            });
        });
    }
    void desktopFix(String what) {
        final String base = addr();
        if ("restart".equals(what)) {
            if (System.currentTimeMillis() - restartAsked > 8000) { restartAsked = System.currentTimeMillis(); deskNote("Restart the PC? Everything running on it stops, and the harness is away for a few minutes. Press Fix again within 8 seconds to do it."); return; }
            restartAsked = 0;
            work.execute(() -> deskNote(post(base + MIRROR + "restart-pc", base, "{}") == 200 ? "The PC restarts in 20 seconds. Give it about three minutes, then press Check." : "The PC did not take the restart."));
            return;
        }
        work.execute(() -> {
            if ("start".equals(what)) mirrorInfo(base, true);
            else if ("nolock".equals(what)) post(base + MIRROR + "nolock", base, "{}");
            desktopCheck();
        });
    }
    /** Started with an instruction (a shortcut, or the PC's own check after it restarted): "pc" or "harness". */
    void doExtra(Intent i) { String d = i == null ? null : i.getStringExtra("do");
        // a test of the own screen without the glasses, on the phone's own screen: "own <machine> <agent>", "ownclose"
        if (d != null && d.startsWith("own ")) { final String[] p = d.split(" "); ScreenActivity.allowPhone = true; work.execute(() -> { String e = ownOpenAgent(p[1], p[2], "test " + p[1]); if (e != null) trace("own screen test: " + e); }); return; }
        if (d != null && d.startsWith("ownmouse ")) { ScreenActivity.mouse(d.substring(9)); return; }   // one line of the mouse, for the same test
        if ("app".equals(d)) { ownToggleApp(); return; }
        if ("understanding".equals(d)) { ownUnderstanding(); return; }
        if ("refreshapp".equals(d)) { ownRefreshApp(); return; }
        if ("refreshpage".equals(d)) { ownRefreshPage(); return; }
        if ("nextapp".equals(d)) { ownNextApp(); return; }
        if (d != null && d.startsWith("saytest ")) { tv.parts.add(d.substring(8)); tv.settled = true; tv.showDraft(null); return; }   /* a message as if it had just been spoken: it waits for the swipe */
        if ("sayno".equals(d)) { tv.decide(-1); return; }
        if ("rectest".equals(d)) { work.execute(() -> { try {   /* a two-second recording kept as if the speech service had failed */
            java.io.File dir = new java.io.File(getExternalFilesDir(null), "recordings"); dir.mkdirs(); final java.io.File f = new java.io.File(dir, "rec-" + System.currentTimeMillis() + ".m4a");
            android.media.MediaRecorder r = new android.media.MediaRecorder(); r.setAudioSource(android.media.MediaRecorder.AudioSource.MIC); r.setOutputFormat(android.media.MediaRecorder.OutputFormat.MPEG_4); r.setAudioEncoder(android.media.MediaRecorder.AudioEncoder.AAC); r.setAudioSamplingRate(16000); r.setAudioEncodingBitRate(48000); r.setOutputFile(f.getAbsolutePath()); r.prepare(); r.start(); Thread.sleep(2000); r.stop(); r.release();
            hist.recording(f.getPath(), "test: the service was treated as not reachable"); } catch (Throwable e) { trace("rectest: " + e); } }); return; }
        if (d != null && d.startsWith("tab ")) { tab(Integer.parseInt(d.substring(4).trim())); return; }
        if (d != null && d.startsWith("phonepick ")) { final String[] q = d.split(" ", 3); ph.pick(q[1], q.length > 2 ? q[2] : ""); return; }
        if (d != null && d.startsWith("air ")) { final String[] q = d.split(" ");   /* air on | air off | air feed <yaw> <pitch> <seconds>: a turn as the gyroscope would report it, thumb on the pad */
            if (q[1].equals("feed") && q.length > 4) { final float yw = Float.parseFloat(q[2]), pt = Float.parseFloat(q[3]); final int nn = Math.round(Float.parseFloat(q[4]) * 50); mouse.padDown = true; mouse.padDownAt = 0;
                for (int fi = 0; fi < nn; fi++) ui.postDelayed(() -> mouse.airTurn(pt, 0, yw, 0.02f), fi * 20L); ui.postDelayed(() -> { mouse.padDown = false; trace("air mouse: fed turn ended at " + mouse.pos()); }, nn * 20L + 60); }
            else mouse.setAir(q[1].equals("on")); return; }
        if ("split on".equals(d) || "split off".equals(d)) { setOwnSplit("split on".equals(d)); return; }
        if (d != null && d.startsWith("view ")) { final String id = d.substring(5); work.execute(() -> ownOpenView(id, id)); return; }
        if ("trial on".equals(d) || "restore".equals(d)) { ScreenActivity.allowPhone = false; ownRestore(); return; }
        if ("ownclose".equals(d)) { ScreenActivity.allowPhone = false; final ScreenActivity sc = ScreenActivity.on; if (sc != null) sc.runOnUiThread(sc::finish); return; } if ("pc".equals(d)) showDesktop(true); else if ("harness".equals(d)) showDesktop(false); }
    // ---- the app's own screen in the glasses (trial): a switch is "load that address", nothing else ----
    /** The app's own screen is the only way the glasses are used (Chrome there, and the remote-command chain that drove it, are gone since 2026-12-30). */
    boolean ownScreen() { return true; }
    /** Puts the app's own screen on the glasses when it is not there yet. False when the glasses give no screen. */
    boolean ownStart() {
        final int id = glassesDisplay();
        if (id < 0 && ScreenActivity.allowPhone) { if (ScreenActivity.on == null) ui.post(() -> { try { startActivity(new Intent(this, ScreenActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Throwable e) { trace("own screen: could not be started: " + e); } }); return true; }
        if (id < 0) { trace("own screen: the glasses give no screen"); return false; }
        final ScreenActivity cur0 = ScreenActivity.on;
        if (cur0 != null && cur0.displayId() == id && cur0.onGlasses()) return true;
        if (cur0 != null) { trace("own screen: it sits on another screen (" + cur0.displayId() + "), closing that one first"); cur0.runOnUiThread(cur0::finish); Phone.pause(700); }   // never moved: its pages would keep the other screen's density
        ui.post(() -> { try {
            Intent i = new Intent(this, ScreenActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i, android.app.ActivityOptions.makeBasic().setLaunchDisplayId(id).toBundle());
        } catch (Throwable e) { trace("own screen: could not be started: " + e); } });
        return true;
    }
    /** The glasses are (back) there and the trial is on: the app's own screen is put on them again, showing what it last showed. */
    void ownRestore() {
        if (!ownScreen() || glassesDisplay() < 0) return;
        if (ScreenActivity.on != null && ScreenActivity.on.displayId() == glassesDisplay()) return;
        trace("own screen: putting it (back) on the glasses");
        if (ScreenActivity.wantUrl != null) { ownStart(); if (mouse != null) ui.postDelayed(() -> mouse.show(), 2500); }
        else work.execute(() -> { String e = ownOpenAgent("self", REPO, "Claude Web (this app)"); if (e != null) trace("own screen: " + e); });
    }
    /** Text size on our own screen: the pages are laid out narrower (bigger letters) or wider (more fits). Nothing of the phone or the display is changed. */
    void ownZoom(int dir) {
        final int w = Math.max(1280, Math.min(3520, prefs.getInt("vw", 2240) + (dir > 0 ? -320 : 320)));
        prefs.edit().putInt("vw", w).apply(); markSize(w); ScreenActivity.refit(); log.removeAllViews(); line("ok", "Pages on our own screen are now laid out " + w + " wide" + (dir > 0 ? " (bigger letters)" : " (more fits)"));
    }
    /** Where a machine's harness is: this one's own address, or the other machine's as the hub knows it. */
    String originOf(String base, String src) {
        if (src == null || src.isEmpty() || "self".equals(src)) return base;
        try {
            org.json.JSONArray ms = new org.json.JSONObject(body(base + "/api/arch/fleet/status", base)).optJSONArray("machines");
            for (int i = 0; ms != null && i < ms.length(); i++) { org.json.JSONObject m = ms.getJSONObject(i); if (src.equals(m.optString("sourceId"))) { String a = m.optString("address"); while (a.endsWith("/")) a = a.substring(0, a.length() - 1); return a; } }
        } catch (Throwable e) { trace("own screen: the machine's address could not be read: " + e); }
        return null;
    }
    /**
     * Shows an agent on the app's own screen: its machine's page is loaded (or, when that machine's page is already
     * loaded, told to switch in place). The first visit to another machine goes through the one-time hand-over code the
     * hub obtains from that machine, so nothing has to be typed there. Call from a background thread.
     */
    String ownOpenAgent(String src, String repoId, String label) {
        final String base = addr(), key = src == null || src.isEmpty() ? "self" : src, origin = originOf(base, key);
        if (origin == null || origin.isEmpty()) return "the hub does not know that machine's address";
        if (!ownStart()) return "the glasses give no screen";
        final String path = "/studio?agent=" + repoId;
        String url = origin + path;
        final String cookie = android.webkit.CookieManager.getInstance().getCookie(origin);
        if (!"self".equals(key) && (cookie == null || !cookie.contains("claudeweb_session="))) {
            String pin = "";
            try {
                HttpURLConnection h = (HttpURLConnection) new URL(base + "/api/remote/relay/" + java.net.URLEncoder.encode(key, "UTF-8") + "/remote/pair/new").openConnection();
                h.setRequestMethod("POST"); h.setConnectTimeout(6000); h.setReadTimeout(8000); String c = android.webkit.CookieManager.getInstance().getCookie(base); if (c != null) h.setRequestProperty("Cookie", c);
                h.setDoOutput(true); h.setFixedLengthStreamingMode(0); h.getOutputStream().close();
                if (h.getResponseCode() == 200) { java.util.Scanner sc = new java.util.Scanner(h.getInputStream(), "UTF-8").useDelimiter("\\A"); java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"pin\":\"(\\d{6})\"").matcher(sc.hasNext() ? sc.next() : ""); if (m.find()) pin = m.group(1); }
                h.disconnect();
            } catch (Throwable e) { trace("own screen: no hand-over code from that machine: " + e); }
            if (pin.length() == 6) url = origin + "/remote?pin=" + pin + "&then=" + android.net.Uri.encode(path);
            else trace("own screen: no hand-over code for " + label + ": its sign-in page will show");
        }
        trace("own screen: open " + label + " -> " + ScreenActivity.brief(url));
        ScreenActivity.request(key, url, "window.postMessage({type:'birocode:open-agent',agent:'" + repoId + "'}, window.location.origin)");
        return null;
    }
    /** The address that shows <path> on another machine: straight there when this app is signed in on it, else through the
     *  one-time hand-over code the hub obtains from that machine (nothing is typed). Call from a background thread. */
    String handOver(String base, String key, String origin, String path) {
        final String cookie = android.webkit.CookieManager.getInstance().getCookie(origin);
        if (cookie != null && cookie.contains("claudeweb_session=")) return origin + path;
        String pin = "";
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(base + "/api/remote/relay/" + java.net.URLEncoder.encode(key, "UTF-8") + "/remote/pair/new").openConnection();
            h.setRequestMethod("POST"); h.setConnectTimeout(6000); h.setReadTimeout(8000); String c = android.webkit.CookieManager.getInstance().getCookie(base); if (c != null) h.setRequestProperty("Cookie", c);
            h.setDoOutput(true); h.setFixedLengthStreamingMode(0); h.getOutputStream().close();
            if (h.getResponseCode() == 200) { java.util.Scanner sc = new java.util.Scanner(h.getInputStream(), "UTF-8").useDelimiter("\\A"); java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"pin\":\"(\\d{6})\"").matcher(sc.hasNext() ? sc.next() : ""); if (m.find()) pin = m.group(1); }
            h.disconnect();
        } catch (Throwable e) { trace("no hand-over code from that machine: " + e); }
        return pin.length() == 6 ? origin + "/remote?pin=" + pin + "&then=" + android.net.Uri.encode(path) : origin + path;
    }
    static volatile MainActivity app;
    /**
     * A page on the app's own screen asked the browser to open an address (an agent button on a dashboard tab): when
     * the address names an agent, that agent is shown in the main pane, on whichever machine the address points at.
     * Anything else is left alone: this screen does not wander off to pages nobody picked.
     */
    void ownOpenUrl(String url) {
        try {
            // The dashboard asks through its "launcher" page, with what is really wanted folded into the address:
            // …?launcher=1#open={"name":…,"url":"<the agent's address>",…}. That inner address is the request.
            final String frag = android.net.Uri.parse(url).getEncodedFragment();
            if (frag != null && frag.startsWith("open=")) {
                final String inner = new org.json.JSONObject(android.net.Uri.decode(frag.substring(5))).optString("url");
                if (!inner.isEmpty()) { ownOpenUrl(new java.net.URL(new java.net.URL(url), inner).toString()); return; }
            }
            final android.net.Uri u = android.net.Uri.parse(url); final String agent = u.getQueryParameter("agent");
            final String dtab = u.getQueryParameter("tab");
            if (dtab != null && dtab.startsWith("arch:") && u.getHost() != null && ownScreen()) {   /* a goal conversation picked on the dashboard: it goes where the agents go */
                trace("own screen: goal conversation picked on the dashboard -> " + ScreenActivity.brief(url)); desktopShowing = false; if (tv != null) { tv.archTarget = false; tv.goalOpened(dtab.substring(5), ""); }
                if (!ownStart()) return; ScreenActivity.request("self-dash", url, null); return;
            }
            if (agent == null || agent.isEmpty() || u.getHost() == null) { trace("own screen: not an agent's address, left alone: " + ScreenActivity.brief(url)); return; }
            final String base = addr(), origin = u.getScheme() + "://" + u.getHost() + (u.getPort() > 0 ? ":" + u.getPort() : "");
            String key = null;
            if (android.net.Uri.parse(base).getHost().equalsIgnoreCase(u.getHost())) key = "self";
            else try {
                org.json.JSONArray ms = new org.json.JSONObject(body(base + "/api/arch/fleet/status", base)).optJSONArray("machines");
                for (int i = 0; ms != null && i < ms.length(); i++) { org.json.JSONObject m = ms.getJSONObject(i); final String a0 = m.optString("address"); if (a0.isEmpty()) { if (m.optBoolean("self") && u.getPort() == android.net.Uri.parse(base).getPort() && isOwnAddress(u.getHost())) key = "self"; continue; } if (origin.equalsIgnoreCase(a0.replaceAll("/+$", ""))) key = m.optString("sourceId"); }
            } catch (Throwable ignored) { }
            if (key == null && isOwnAddress(u.getHost())) key = "self";
            if (key == null) { trace("own screen: that address is no machine of the fleet, left alone: " + ScreenActivity.brief(url)); if (tv != null) tv.note("That agent's machine is not in the fleet list"); return; }
            desktopShowing = false; if (tv != null) tv.desktopBtn();
            final String err = ownOpenAgent(key, agent, "agent picked on the dashboard");
            if (tv != null) { if (err == null) tv.showing(key, agent); else tv.note(err); tv.appBtn(); }
        } catch (Throwable e) { trace("own screen: could not open " + ScreenActivity.brief(url) + ": " + e); }
    }
    /** This harness's other names: the home Wi-Fi address and the Tailscale one typed on the Away tab. */
    boolean isOwnAddress(String host) {
        try { for (String b : new String[] { base(), away() }) if (b != null && !b.isEmpty() && host.equalsIgnoreCase(android.net.Uri.parse(b).getHost())) return true; } catch (Throwable ignored) { }
        return false;
    }
    /** The local app the agent's page renders, on the whole screen of the glasses, and back to the normal view. */
    void ownToggleApp() {
        if (!ownScreen()) { if (tv != null) tv.note("That needs our own screen: State tab"); return; }
        ScreenActivity.nextView(s -> { if (tv != null) { tv.note(s); tv.appBtn(); } });
    }
    void ownUnderstanding() { if (!ownScreen()) { if (tv != null) tv.note("That needs our own screen: State tab"); return; } ScreenActivity.understanding(s -> { if (tv != null) { tv.note(s); tv.appBtn(); } }); }
    void ownNextApp() { ScreenActivity.nextApp(s -> { if (tv != null) { tv.note(s); tv.appBtn(); } }); }
    void ownRefreshPage() { ScreenActivity.refreshPage(s -> { if (tv != null) { tv.note(s); tv.appBtn(); } }); }
    void ownRefreshApp() { if (!ownScreen()) { if (tv != null) tv.note("That needs our own screen: State tab"); return; } ScreenActivity.refreshApp(s -> { if (tv != null) tv.note(s); }); }
    boolean ownSplit() { return prefs.getBoolean("ownSplit", false); }
    /** The address of a dashboard view: a saved preset (its id), or one tab of the Management page ("tab:<name>"). */
    String viewUrl(String id) {
        final String m = addr() + "/api/localview/" + REPO + "/app/events-feed/manage/index.html";
        // layout=tabs: ONE tab. Without it the page keeps the several-panel layout a saved view left behind (seen 2026-12-30:
        // whatever tab was picked, the pane showed Arch and Status).
        return id.startsWith("tab:") ? m + "?layout=tabs&tab=" + android.net.Uri.encode(id.substring(4)) : m + "?tab=status&preset=" + android.net.Uri.encode(id);
    }
    /** A dashboard view on the app's own screen: beside the agent when the split is on, else on the whole screen. */
    void ownOpenView(String id, String label) {
        if (!ownStart()) return;
        final String url = viewUrl(id);
        if (ownSplit()) { prefs.edit().putString("ownSideUrl", url).putString("ownSideName", label).apply(); trace("own screen: side pane shows " + label); ScreenActivity.requestSide(url); }
        else { trace("own screen: open view " + label); ScreenActivity.request("self-dash", url, null); }
    }
    /** Agent 80 % and one dashboard view 20 %, or the agent alone. */
    void setOwnSplit(boolean on) {
        prefs.edit().putBoolean("ownSplit", on).apply(); trace("own screen: split " + (on ? "ON" : "off"));
        if (on) { String url = prefs.getString("ownSideUrl", ""); if (url.isEmpty() || !url.contains("layout=tabs")) { url = viewUrl("tab:babysitter"); prefs.edit().putString("ownSideUrl", url).putString("ownSideName", "Babysitter").apply(); } if (ownStart()) ScreenActivity.requestSide(url); }
        else ScreenActivity.requestSide("");
        if (tv != null) ui.post(() -> { if (tv.pending && !tv.pendAgents) tv.cancel(); tv.applyViews(); });   // the purple side's list follows: single tabs beside the agent, layouts on the whole screen
        if (state != null) state.button();
    }
    /** Switches between Chrome and the app's own screen in the glasses. */
    void setOwnScreen(boolean on) {
        prefs.edit().putBoolean("ownScreen", on).apply(); trace("own screen: " + (on ? "switched ON (trial)" : "switched off, back to Chrome"));
        if (on) work.execute(() -> { String e = ownOpenAgent("self", REPO, "Claude Web (this app)"); if (e != null) deskNote(e); });
        if (tv != null) ui.post(() -> tv.applyViews());
        else { final ScreenActivity s = ScreenActivity.on; if (s != null) s.runOnUiThread(s::finish); }
        if (state != null) state.button();
    }
    /** One tap: a call to the office PC, which answers by itself (Linphone on this phone, straight to the PC over Tailscale). It is ended in Linphone. */
    void callOffice() {
        try { startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("sip:office@100.121.47.16")).setPackage("org.linphone").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); trace("office: call started"); }
        catch (Throwable e) { deskNote("Linphone is not on this phone, or it refused the call"); }
    }
    /** Brings the PC's desktop, or the harness again, to the front of the glasses: the same Chrome page goes there and comes back. */
    void showDesktop(boolean desktop) {
        work.execute(() -> {
            final String base = addr();
            if (ownScreen()) {
                if (!ownStart()) { deskNote("The glasses give no screen"); return; }
                if (desktop) ScreenActivity.request("pc", base + MIRROR, null);
                else { String e = ownOpenAgent("self", REPO, "Claude Web (this app)"); if (e != null) deskNote(e); }
                desktopShowing = desktop; if (tv != null) tv.desktopBtn();
                deskNote(desktop ? "The PC's desktop is in the glasses" : "Back on the harness ✓");
                return;
            }
            if (!signedIn(base)) { deskNote("Not signed in to the harness: Doctor → Harness → Fix"); return; }
            if (!desktop) {
                post(base + MIRROR + "leave", base, "{}");
                boolean ok = listening(base, 6);
                desktopShowing = !ok; if (tv != null) { if (ok) tv.moved("self"); tv.desktopBtn(); }
                deskNote(ok ? "Back on the harness ✓" : "The harness page did not come back: State tab → Complete reset");
                return;
            }
            org.json.JSONObject info = mirrorInfo(base, true);
            if (info == null) { deskNote("The PC's mirror does not answer: Doctor → Screens → Check"); return; }
            final boolean locked = info.optBoolean("locked");
            final String url = base + MIRROR;
            boolean sent = listening(base, 1) && command(base, "navigate", "{\"url\":\"" + url + "\"}", tv != null && tv.screenOn != null ? tv.screenOn : "self");
            if (!sent) {
                final int id = glassesDisplay();
                if (id < 0) { deskNote("The glasses are not plugged in"); return; }
                // a link opened from outside does not carry Chrome's harness sign-in (its cookie is same-site only), so the page
                // is entered through the one-time hand-over code, exactly as the harness page itself is
                final String pin = mintPin(base);
                final String open = pin.length() == 6 ? base + "/remote?pin=" + pin + "&then=" + android.net.Uri.encode(MIRROR) : url;
                ui.post(() -> { try {
                    Intent i = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(open)).setPackage(Phone.CHROME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    i.putExtra("com.android.browser.application_id", "desk.glasses.pc");
                    startActivity(i, android.app.ActivityOptions.makeBasic().setLaunchDisplayId(id).toBundle());
                } catch (Throwable e) { deskNote("Android refused to open Chrome on the glasses"); } });
            }
            desktopShowing = true; if (tv != null) tv.desktopBtn();
            deskNote(locked ? "The PC is on its Windows sign-in screen: Doctor → Screens → Check" : "The PC's desktop is in the glasses. Mouse: the pad. Text: the message box types on the PC.");
            if (locked) ui.post(this::desktopCheck);
        });
    }
    /** What was written or said, typed on the PC where its cursor is. */
    void typeToPc(String text, boolean enter) {
        final String base = addr();
        work.execute(() -> { try {
            int code = post(base + MIRROR + "input", base, new org.json.JSONObject().put("t", "text").put("s", text).toString());
            if (enter && code == 200) { post(base + MIRROR + "input", base, "{\"t\":\"k\",\"vk\":13,\"down\":true}"); post(base + MIRROR + "input", base, "{\"t\":\"k\",\"vk\":13,\"down\":false}"); }
            if (tv != null) tv.note(code == 200 ? "Typed on the PC ✓" : "The PC did not take the text");
        } catch (Exception e) { android.util.Log.e("GlassesDesk", "type to pc", e); } });
    }
    volatile boolean forceNoHold;
    /** The glasses as an ordinary app sees them (no hold on the phone needed): the plugged-in screen's id, or -1. */
    int glassesDisplay() {
        for (android.view.Display d : getSystemService(android.hardware.display.DisplayManager.class).getDisplays())
            if (d.getDisplayId() != android.view.Display.DEFAULT_DISPLAY && String.valueOf(d.getName()).contains("HDMI")) return d.getDisplayId();
        return -1;
    }
    /**
     * The TV tab's Reset: whatever state the page in the glasses is in, Chrome there is closed and the harness is opened
     * again on this harness, signed in. With this app's hold on the phone it is the full restart (the One-screen job);
     * without it (after a phone restart) the page is opened afresh over the broken one.
     */
    void resetScreen() {
        if (busy) { tv.note("Busy: wait a moment, then Reset again"); return; }
        tv.note("Resetting the screen in the glasses…"); log = harnessLog; log.removeAllViews();
        work.execute(() -> {
            final String base = addr();
            if (!signedIn(base)) { tv.note("Not signed in: Doctor → Harness → Fix"); return; }
            final Runnable verify = () -> work.execute(() -> { boolean ok = listening(base, 10); tv.moved("self"); tv.note(ok ? "Screen reset ✓  (back on this PC's harness)" : "Reset done, but the page is not listening: Doctor → Harness → Fix"); if (ok) mouse.show(); });
            if (adb.connected() || adb.connect() == null) {
                if (phone.glasses() == null) { tv.note("The glasses are not plugged in"); return; }
                ui.post(() -> { after = verify; withPin(pin -> worker("onescreen", base, pin)); });
                return;
            }
            final int id = glassesDisplay(); if (id < 0) { tv.note("The glasses are not plugged in"); return; }
            final String pin = mintPin(base); phone.pin = pin.length() == 6 ? pin : ""; final String url = phone.studio(base);
            ui.post(() -> { try {
                Intent i = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url)).setPackage(Phone.CHROME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_MULTIPLE_TASK);
                startActivity(i, android.app.ActivityOptions.makeBasic().setLaunchDisplayId(id).toBundle());
            } catch (Throwable e) { tv.note("Android refused to open Chrome on the glasses"); } });
            verify.run();
        });
    }
    void finishHarness(boolean ok) {
        if (ok && adb.connected() && phone.panels().isEmpty() && phone.hdmiId() >= 0) { mouse.show(); line("ok", "Mouse: its pointer is connected to the glasses"); }
        line("info", ok ? "Connected. What you press on the TV tab happens in the glasses." : "Not complete: see the red line above.");
    }
    /** A page of the harness's API as text, with this app's sign-in. "" when it did not answer 200. */
    String body(String url, String base) {
        try { HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection(); h.setConnectTimeout(5000); h.setReadTimeout(8000); String c = android.webkit.CookieManager.getInstance().getCookie(base); if (c != null) h.setRequestProperty("Cookie", c);
            if (h.getResponseCode() != 200) { h.disconnect(); return ""; }
            java.util.Scanner sc = new java.util.Scanner(h.getInputStream(), "UTF-8").useDelimiter("\\A"); String r = sc.hasNext() ? sc.next() : ""; h.disconnect(); return r;
        } catch (Exception e) { return ""; }
    }
    int get(String url, String base) {
        try { HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection(); h.setConnectTimeout(4000); h.setReadTimeout(4000); String c = android.webkit.CookieManager.getInstance().getCookie(base); if (c != null) h.setRequestProperty("Cookie", c); int code = h.getResponseCode(); h.disconnect(); return code; } catch (Exception e) { return 0; }
    }
    /** The harness's own word on it: is a screen named "glasses" listening right now. Tried for up to `tries` x 2 s. */
    boolean listening(String base, int tries) {
        final String cookie = android.webkit.CookieManager.getInstance().getCookie(base);
        for (int i = 0; i < tries; i++) {
            try {
                HttpURLConnection h = (HttpURLConnection) new URL(base + "/api/remote/screens").openConnection(); h.setConnectTimeout(4000); h.setReadTimeout(4000); if (cookie != null) h.setRequestProperty("Cookie", cookie);
                if (h.getResponseCode() == 200) { java.util.Scanner sc = new java.util.Scanner(h.getInputStream(), "UTF-8").useDelimiter("\\A"); if ((sc.hasNext() ? sc.next() : "").contains("\"name\":\"glasses\"")) { h.disconnect(); return true; } }
                h.disconnect();
            } catch (Throwable ignored) { }
            if (i + 1 < tries) Phone.pause(2000);
        }
        return false;
    }
    /** After the page was opened again in the glasses: the proof, from the harness itself. */
    void verifyScreen(String base) {
        work.execute(() -> {
            boolean ok = listening(base, 8);
            line(ok ? "ok" : "fail", ok ? "The page in the glasses is listening to this app" : "The page in the glasses was opened again but is not listening. Press the button again; if it stays, look at the page in the glasses (a sign-in box?).");
            finishHarness(ok);
        });
    }

    void fix(String id) {
        work.execute(() -> {
            if ("tsInstall".equals(id)) phone.sh("am start -a android.intent.action.VIEW -d 'market://details?id=com.tailscale.ipn' >/dev/null 2>&1");
            else if ("tsOn".equals(id)) {
                phone.sh("am broadcast -a com.tailscale.ipn.CONNECT_VPN -n com.tailscale.ipn/.IPNReceiver >/dev/null 2>&1; sleep 5");
                if (phone.tailscaleIp().isEmpty()) phone.sh("monkey -p com.tailscale.ipn -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1");   // not signed in, or Android wants the VPN allowed once: that is on its own screen
            }
            refreshAway();
        });
    }

    int http(String u) { try { HttpURLConnection h = (HttpURLConnection) new URL(u).openConnection(); h.setConnectTimeout(3500); h.setReadTimeout(3500); int code = h.getResponseCode(); h.disconnect(); return code; } catch (Exception e) { return 0; } }
    void show(List<String[]> c, String alarm) {
        ui.post(() -> {
            checks.removeAllViews();
            for (String[] x : c) { TextView t = text(("ok".equals(x[0]) ? "✓  " : "fail".equals(x[0]) ? "✗  " : "!  ") + x[1] + "\n     " + x[2], 14, "ok".equals(x[0]) ? OK : "fail".equals(x[0]) ? BAD : AMB, false); t.setPadding(0, dp(3), 0, dp(3)); checks.addView(t); }
            if (alarm == null) banner.setVisibility(View.GONE); else { banner.setText(alarm); banner.setBackground(box(0xFF7F1D1D, BAD, 12)); banner.setVisibility(View.VISIBLE); }
        });
    }
    void line(String state, String s) { android.util.Log.i("GlassesDesk", state + ": " + s); ui.post(() -> { TextView t = text(("ok".equals(state) ? "✓  " : "fail".equals(state) ? "✗  " : "warn".equals(state) ? "!  " : "run".equals(state) ? "…  " : "→  ") + s, 14, "ok".equals(state) ? OK : "fail".equals(state) ? BAD : "warn".equals(state) ? AMB : "info".equals(state) ? BLUE : MUT, "info".equals(state) || "fail".equals(state)); t.setPadding(0, dp(3), 0, dp(3)); log.addView(t); }); }

    interface Job { String run(); }
    void job(String name, Job j) { if (busy) return; busy = true; ui.post(() -> log.removeAllViews()); line("run", name + "…"); work.execute(() -> { String r; android.util.Log.i("GlassesDesk", "job start: " + name); try { r = j.run(); } catch (Throwable e) { android.util.Log.e("GlassesDesk", "job failed", e); r = "!" + e; } android.util.Log.i("GlassesDesk", "job end: " + name + " -> " + r); if (r == null) r = "done"; line(r.startsWith("!") ? "fail" : "ok", r.replace("!", "")); busy = false; }); }
    void runSetup() { withPin(pin -> worker("setup", addr(), REPO, pin)); }
    interface PinUse { void go(String pin); }
    /** Asks the harness, with this app's own sign-in, for a one-time hand-over code, so the glasses' Chrome is signed in
     *  without the password being typed in the glasses. "-" when this app is not signed in: the page then opens plainly. */
    void withPin(PinUse use) { final String b = addr(); work.execute(() -> { final String p = mintPin(b); ui.post(() -> use.go(p)); }); }
    String mintPin(String b) {
        String pin = "-"; final String cookie = android.webkit.CookieManager.getInstance().getCookie(b);
        try {
            if (cookie != null && cookie.contains("claudeweb_session=")) {
                HttpURLConnection h = (HttpURLConnection) new URL(b + "/api/remote/pair/new").openConnection();
                h.setRequestMethod("POST"); h.setConnectTimeout(5000); h.setReadTimeout(5000); h.setRequestProperty("Cookie", cookie); h.setDoOutput(true); h.setFixedLengthStreamingMode(0); h.getOutputStream().close();
                if (h.getResponseCode() == 200) { java.util.Scanner sc = new java.util.Scanner(h.getInputStream(), "UTF-8").useDelimiter("\\A"); java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"pin\":\"(\\d{6})\"").matcher(sc.hasNext() ? sc.next() : ""); if (m.find()) pin = m.group(1); }
                h.disconnect();
            }
        } catch (Throwable e) { android.util.Log.e("GlassesDesk", "hand-over code", e); }
        android.util.Log.i("GlassesDesk", "hand-over code: " + (pin.length() == 6 ? "got one" : "none (this app is not signed in at " + b + ")"));
        return pin;
    }

    // ---- jobs that put another app in front run outside this app (see Worker): the phone freezes this app while it is covered ----
    static final String WLOG = "/data/local/tmp/glassesdesk.log";
    int shown; boolean granted;
    void worker(String... args) {
        if (busy) return; busy = true; if (!keepLog) log.removeAllViews(); keepLog = false; shown = 0;
        StringBuilder a = new StringBuilder(); for (String x : args) a.append(" '").append(x.replace("'", "")).append("'");
        work.execute(() -> {
            String r = adb.sh("APK=$(pm path desk.glasses | head -1 | cut -d: -f2); pkill -f '^glassesdesk_worker'; : >" + WLOG + "; nohup setsid app_process -Djava.class.path=$APK /system/bin --nice-name=glassesdesk_worker desk.glasses.Worker" + a + " </dev/null >" + WLOG + " 2>&1 & echo $! >" + WLOG + ".pid; i=0; while [ $i -lt 60 ] && [ ! -s " + WLOG + " ]; do sleep 0.1; i=$((i+1)); done; echo started", 15000);
            android.util.Log.i("GlassesDesk", "worker" + a + " -> " + r);
            if (!r.contains("started")) { line("fail", "Could not start: " + adb.state); busy = false; return; }
            ui.postDelayed(this::tail, 800);
        });
    }
    void tail() {
        work.execute(() -> {
            String s = adb.sh("cat " + WLOG + "; kill -0 $(cat " + WLOG + ".pid) 2>/dev/null || printf '\\ndead\\t\\n'", 8000);
            String[] ls = s.isEmpty() ? new String[0] : s.split("\n"); boolean done = false; String junk = "";
            for (int i = 0; i < ls.length; i++) {
                String[] p = ls[i].split("\t", 2);
                if (p.length < 2 && !ls[i].startsWith("dead")) { if (!ls[i].trim().isEmpty()) junk = ls[i].trim(); continue; }
                if ("end".equals(p[0])) { done = true; break; }
                if ("dead".equals(p[0])) { if (i >= shown) line("fail", "It stopped before it finished" + (junk.isEmpty() ? "." : ": " + junk)); done = true; break; }
                if (i >= shown) line(p[0], p[1]);
            }
            shown = ls.length;
            if (done) { busy = false; refresh(); final Runnable a = after; after = null; if (a != null) a.run(); } else ui.postDelayed(this::tail, 1000);
        });
    }

    /** What the harness's remote page may ask of this app. */
    final class Bridge { @android.webkit.JavascriptInterface public void openMouse() { ui.post(() -> tab(3)); }
        @android.webkit.JavascriptInterface public void dictate() { ui.post(() -> {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH); i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        try { startActivityForResult(i, 8); } catch (Exception e) { heard(""); }
    }); } }
    void heard(String said) { (cur == 14 ? ph.ag : chat.getVisibility() == View.VISIBLE ? chat : web).evaluateJavascript("window.__remoteDictated && window.__remoteDictated(" + org.json.JSONObject.quote(said) + ")", null); }

    void tvDictate() { Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH); i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM); try { startActivityForResult(i, 10); } catch (Exception e) { tv.box.setHint("No speech recognition on this phone"); } }
    void speak(boolean enter) {
        sendEnter = enter;
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH); i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM); i.putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak. It goes into the window in the glasses.");
        try { startActivityForResult(i, 7); } catch (Exception e) { log.removeAllViews(); line("fail", "No speech recognition on this phone (the Google app provides it)."); }
    }
    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == 10) { ArrayList<String> h = res == RESULT_OK && data != null ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null; tv.heard(h == null || h.isEmpty() ? "" : h.get(0)); return; }
        if (req == 8) { ArrayList<String> h = res == RESULT_OK && data != null ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null; heard(h == null || h.isEmpty() ? "" : h.get(0)); return; }
        if (req != 7 || res != RESULT_OK || data == null) return;
        ArrayList<String> r = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS); if (r == null || r.isEmpty()) return;
        final String said = r.get(0); final boolean enter = sendEnter;
        boolean plain = said.matches("[\\x20-\\x7E]*");
        if (!plain) ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("dictated", said));
        log.removeAllViews(); line("info", "“" + said + "”");
        job("Typing it", () -> phone.type(said, enter, !plain));
    }
}
