package desk.glasses;

import android.app.Activity;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.TextView;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The app's OWN screen in the glasses (the trial that replaces Chrome there). It is a page holder and nothing more:
 * one page per machine, kept loaded, and showing something means LOADING AN ADDRESS, the same thing a person does in a
 * browser's address bar. There is no list of orders, nothing listens for commands, and what is showing is simply what
 * this object holds, so the phone side never has to guess.
 *
 *   show(key, url, js)   key: which page (one per machine);  url: what to load when the page is new or shows another address;
 *                        js: instead of a load, when the page is already on that machine (the harness switches agents in place)
 */
public class ScreenActivity extends Activity {
    static volatile ScreenActivity on;
    static volatile boolean allowPhone;                               // a test without the glasses: the screen may stay on the phone's own
    static volatile String wantKey, wantUrl, wantJs;                  // what to show as soon as the screen exists
    final Map<String, WebView> pages = new LinkedHashMap<>();
    volatile String shownKey = "", shownUrl = "", state = "starting"; volatile long shownAt;
    // Two panes when the split is on: the agent's page in the main one (80 %), one dashboard view beside it (20 %).
    FrameLayout root, side; android.widget.LinearLayout row; TextView note; WebView sidePage; volatile String sideUrl = ""; volatile boolean split;
    static final int MAIN_SHARE = 80;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        root = new FrameLayout(this); root.setBackgroundColor(0xFF0F1318);
        note = new TextView(this); note.setTextColor(0xFF93A0B0); note.setTextSize(22); note.setGravity(android.view.Gravity.CENTER); note.setText("Glasses Desk");
        root.addView(note, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        side = new FrameLayout(this); side.setBackgroundColor(0xFF0F1318); side.setPadding(3, 0, 0, 0); side.setVisibility(View.GONE);
        row = new android.widget.LinearLayout(this); row.setOrientation(android.widget.LinearLayout.HORIZONTAL); row.setBackgroundColor(0xFF2A3340);
        row.addView(root, new android.widget.LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, MAIN_SHARE));
        row.addView(side, new android.widget.LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 100 - MAIN_SHARE));
        setContentView(row);
        final android.content.SharedPreferences pf = getSharedPreferences("desk", MODE_PRIVATE);
        if (pf.getBoolean("ownSplit", false) && pf.getString("ownSideUrl", "").contains("layout=tabs")) showSide(pf.getString("ownSideUrl", ""));   // only a single tab is ever shown beside the agent
        on = this; state = "ready"; madeFor = displayId(); madeDpi = getResources().getConfiguration().densityDpi; MainActivity.trace("own screen: started on display " + madeFor + " (" + madeDpi + " dpi)");
        if (wantKey != null) show(wantKey, wantUrl, wantJs);
    }
    int madeFor = -1, madeDpi;
    /** Is this the glasses' screen (and not one of the phone's own)? */
    boolean onGlasses() { try { return String.valueOf(getWindowManager().getDefaultDisplay().getName()).contains("HDMI"); } catch (Throwable e) { return false; } }
    /**
     * Android moved this screen to another display, or the display changed its density. Pages keep the pixel density they
     * were made with (seen 2026-12-30: the glasses' screen came back as a new one, this activity had been parked on the
     * phone's inner display, and its pages then drew at a quarter of their size). So the pages are never carried over:
     * off the glasses the screen closes, and on a changed screen it builds itself again from what it was showing.
     */
    @Override public void onConfigurationChanged(android.content.res.Configuration c) {
        super.onConfigurationChanged(c);
        if (!allowPhone && !onGlasses()) { MainActivity.trace("own screen: it is no longer on the glasses: closing (it is opened again when they are back)"); finish(); return; }
        if (displayId() != madeFor || c.densityDpi != madeDpi) { MainActivity.trace("own screen: its screen changed (display " + madeFor + " -> " + displayId() + ", " + madeDpi + " -> " + c.densityDpi + " dpi): building its pages again"); recreate(); }
    }
    int displayId() { try { return getWindowManager().getDefaultDisplay().getDisplayId(); } catch (Throwable e) { return -1; } }
    @Override protected void onResume() {
        super.onResume();
        // the glasses went away and Android moved this screen onto the phone's own: it steps back, the phone keeps the app
        if (!allowPhone && !onGlasses()) { MainActivity.trace("own screen: the glasses are gone and it landed on the phone's screen: closing (it is opened again when they are back)"); finish(); }
    }
    @Override protected void onDestroy() { if (on == this) on = null; for (WebView w : pages.values()) try { w.destroy(); } catch (Throwable ignored) { } pages.clear(); if (sidePage != null) try { sidePage.destroy(); } catch (Throwable ignored) { } MainActivity.trace("own screen: closed"); super.onDestroy(); }

    /** The side pane: one dashboard view beside the agent. "" closes it and gives the agent the whole screen again. */
    static void requestSide(String url) { final ScreenActivity s = on; if (s != null) s.runOnUiThread(() -> { if (url == null || url.isEmpty()) s.hideSide(); else s.showSide(url); }); }
    void showSide(String url) {
        if (sidePage == null) { sidePage = newPage("the side pane"); side.addView(sidePage, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)); }
        final boolean was = split; split = true; side.setVisibility(View.VISIBLE);
        if (!url.equals(sideUrl)) { sideUrl = url; sidePage.loadUrl(url); MainActivity.trace("own screen: side pane loading " + brief(url)); }
        if (!was) { for (WebView w : pages.values()) fit(w); fit(sidePage); MainActivity.trace("own screen: split on (" + MAIN_SHARE + " / " + (100 - MAIN_SHARE) + ")"); }
    }
    void hideSide() { if (!split) return; split = false; side.setVisibility(View.GONE); for (WebView w : pages.values()) fit(w); MainActivity.trace("own screen: split off"); }
    // ---- the local app an agent's page renders, on the whole screen and back ----
    volatile boolean appFull; String beforeApp = "";
    interface Told { void say(String s); }
    /** Toggles between the agent's page as it is and the local app it renders (its Understanding app, a preview…) on the whole screen. */
    static void toggleApp(Told told) { final ScreenActivity s = on; if (s == null) { told.say("Our own screen is not on the glasses"); return; } s.runOnUiThread(() -> s.toggleAppNow(told)); }
    void toggleAppNow(Told told) {
        if (appFull) {
            // back: the agent's page was never unloaded, it is simply shown again, with the side pane if the split is on
            appFull = false; final String k = pages.containsKey(beforeApp) ? beforeApp : "self";
            for (Map.Entry<String, WebView> e : pages.entrySet()) e.getValue().setVisibility(e.getKey().equals(k) ? View.VISIBLE : View.GONE);
            shownKey = k; state = "showing"; final WebView w = pages.get(k); shownUrl = w == null ? "" : String.valueOf(w.getUrl());
            if (split) side.setVisibility(View.VISIBLE);
            MainActivity.trace("own screen: local app closed, back to the normal view"); told.say("Normal view"); return;
        }
        final WebView w = pages.get(shownKey); if (w == null) { told.say("No page is showing"); return; }
        // the app the page renders is a frame in it: the largest visible one is the one the Operator is looking at
        w.evaluateJavascript("(function(){var best='',a=0;document.querySelectorAll('iframe').forEach(function(f){var r=f.getBoundingClientRect(),s=f.src||'';if(s&&r.width>80&&r.height>80&&r.width*r.height>a){a=r.width*r.height;best=s;}});return best;})()", r -> {
            String url = ""; try { Object o = new org.json.JSONTokener(r == null ? "\"\"" : r).nextValue(); if (o instanceof String) url = (String) o; } catch (Throwable ignored) { }
            if (url.isEmpty() || url.startsWith("about:")) { MainActivity.trace("own screen: this page renders no local app right now"); told.say("This agent's page shows no local app right now"); return; }
            beforeApp = shownKey; appFull = true; side.setVisibility(View.GONE);
            show("app", url, null); MainActivity.trace("own screen: local app on the whole screen: " + brief(url)); told.say("Local app on the whole screen");
        });
    }
    // ---- how the agent's page is laid out: one button steps through it ----
    // 0 normal (the page as the harness shows it) -> 1 the local app on the whole screen -> 2 chat 25 % beside the app 75 %
    // -> 3 the chat alone -> 0. Kept per page (per machine). 2 and 3 are the page's own "chat in full view" with its two
    // columns given other shares by a style sheet put into the page; nothing of the harness is changed.
    final Map<String, Integer> viewMode = new java.util.HashMap<>();
    /** The address each page was last sent to (an in-place switch does not have to change the page's own address). */
    final Map<String, String> urlOf = new java.util.HashMap<>();
    /** Loads the agent's whole page again, at the agent it shows: the way out when the page stopped following the chat. */
    static void refreshPage(Told told) { final ScreenActivity s = on; if (s == null) { told.say("Our own screen is not on the glasses"); return; } s.runOnUiThread(() -> {
        final String k = s.appFull ? (s.pages.containsKey(s.beforeApp) ? s.beforeApp : "self") : s.shownKey; final WebView w = s.pages.get(k); if (w == null) { told.say("No page is showing"); return; }
        String u = s.urlOf.get(k); if (u == null || u.isEmpty()) u = String.valueOf(w.getUrl());
        try { final android.net.Uri x = android.net.Uri.parse(u); final String then = x.getQueryParameter("then");   /* a hand-over address works once: go to where it led */
            if (x.getPath() != null && x.getPath().equals("/remote") && then != null) u = x.getScheme() + "://" + x.getEncodedAuthority() + then; } catch (Throwable e) { }
        s.viewMode.remove(k); if (!s.appFull) s.state = "loading";
        w.loadUrl(u); if (s.appFull && s.pages.get("app") != null) s.pages.get("app").reload();
        MainActivity.trace("own screen: page " + k + " loaded again -> " + brief(u)); told.say("Page refreshed ✓");
    }); }
    static final String[] MODE_NAME = { "Normal view", "Local app on the whole screen", "Chat 25 % | app 75 %", "Chat only" };
    int modeNow() { if (appFull) return 1; final Integer m = viewMode.get(shownKey); return m == null ? 0 : m; }
    static String layoutJs(String mode) {
        return "(function(mode){var st=document.getElementById('gd-mode');if(!st){st=document.createElement('style');st.id='gd-mode';document.head.appendChild(st);}"
            + "var f=" + FRAME + ";var m=f&&/\\/api\\/localview\\/([^\\/]+)\\/app\\//.exec(f.src||'');if(m)window.__gdAgent=m[1];var agent=window.__gdAgent||null;"
            + "function lay(x){window.dispatchEvent(new CustomEvent('claudeweb:remote-layout',{detail:{mode:x,agent:agent}}));}"
            + "if(mode==='normal'){st.textContent='';lay('normal');if(window.__gdWasSplit)setTimeout(function(){var b=document.querySelector('.phone__split');if(b&&b.getAttribute('aria-pressed')!=='true')b.click();},350);return agent?'ok':'noagent';}"
            + "if(window.__gdWasSplit===undefined||!st.textContent)window.__gdWasSplit=!!document.querySelector('.phone__screen--split');"
            + "lay('sofa');"
            + "st.textContent=mode==='split'?'.phone__screen--split>.phone__main{flex:1 1 25%!important}.phone__screen--split>.phone__side{flex:1 1 75%!important}'"
            + ":'.phone__screen>.phone__side,.phone__screen>[class*=divider]{display:none!important}.phone__screen>.phone__main{flex:1 1 100%!important}';"
            + "return agent?'ok':'noagent';})('" + mode + "')";
    }
    /** The button on the TV tab: the next layout. */
    static void nextView(Told told) { final ScreenActivity s = on; if (s == null) { told.say("Our own screen is not on the glasses"); return; } s.runOnUiThread(() -> s.nextViewNow(told)); }
    void nextViewNow(Told told) {
        final int m = modeNow();
        if (m == 0) {                                                    // -> the app on the whole screen (when the page shows one)
            toggleAppNow(x -> { if (appFull) { told.say(MODE_NAME[1]); return; } viewMode.put(shownKey, 3); apply(shownKey, "chat", told, MODE_NAME[3] + " (this page shows no local app)"); });
            return;
        }
        if (m == 1) {                                                    // -> back onto the agent's page, chat beside the app
            toggleAppNow(x -> { viewMode.put(shownKey, 2); apply(shownKey, "split", told, MODE_NAME[2]); });
            return;
        }
        if (m == 2) { viewMode.put(shownKey, 3); apply(shownKey, "chat", told, MODE_NAME[3]); return; }
        viewMode.put(shownKey, 0); apply(shownKey, "normal", told, MODE_NAME[0]);
    }
    void apply(String key, String mode, Told told, String say) {
        final WebView w = pages.get(key); if (w == null) { told.say("No page is showing"); return; }
        w.evaluateJavascript(layoutJs(mode), r -> { MainActivity.trace("own screen: layout " + mode + " on " + key + " -> " + r); told.say(r != null && r.contains("noagent") && !"normal".equals(mode) ? say + " (the page did not say which agent it shows: open an app on it once)" : say); });
    }
    /** The next of the agent's local apps: its own buttons for them are pressed in turn (or, where they are hidden, the page is asked by name). */
    static void nextApp(Told told) { final ScreenActivity s = on; if (s == null) { told.say("Our own screen is not on the glasses"); return; } s.runOnUiThread(() -> {
        final String k = s.appFull ? (s.pages.containsKey(s.beforeApp) ? s.beforeApp : "self") : s.shownKey; final WebView w = s.pages.get(k); if (w == null) { told.say("No agent's page is loaded"); return; }
        w.evaluateJavascript("(function(){function nm(b){return (b.getAttribute('aria-label')||b.innerText||'').replace(/^[^A-Za-z0-9]+/,'').replace(/\\s*:\\d+\\s*$/,'').trim();}"
            + "var tabs=[].slice.call(document.querySelectorAll('.phone__apps [role=tab],.phone__rail-btn[role=tab]')).filter(function(b){return b.offsetParent!==null;});"
            + "if(tabs.length){window.__gdApps=tabs.map(nm);var i=tabs.findIndex(function(b){return b.getAttribute('aria-selected')==='true';});var n=tabs[(i+1)%tabs.length];window.__gdAppIdx=(i+1)%tabs.length;n.click();return nm(n);}"
            + "var a=window.__gdApps||[];if(!a.length)return '';window.__gdAppIdx=((window.__gdAppIdx||0)+1)%a.length;"
            + "window.dispatchEvent(new CustomEvent('claudeweb:remote-push-app',{detail:{app:a[window.__gdAppIdx],agent:window.__gdAgent||null}}));return a[window.__gdAppIdx];})()", r -> {
            String name = ""; try { Object o = new org.json.JSONTokener(r == null ? "\"\"" : r).nextValue(); if (o instanceof String) name = (String) o; } catch (Throwable ignored) { }
            if (name.isEmpty()) { MainActivity.trace("own screen: the page offers no local apps"); told.say("This agent's page offers no local apps (go to the normal view once)"); return; }
            final String nm = name; MainActivity.trace("own screen: local app -> " + nm);
            if (!s.appFull) { told.say("Local app: " + nm); return; }
            w.postDelayed(() -> w.evaluateJavascript("(function(){var f=" + FRAME + ";return f?f.src:'';})()", u -> {
                String url = ""; try { Object o = new org.json.JSONTokener(u == null ? "\"\"" : u).nextValue(); if (o instanceof String) url = (String) o; } catch (Throwable ignored) { }
                if (!url.isEmpty()) { s.appFull = true; s.show("app", url, null); }
                told.say("Local app: " + nm);
            }), 1200);
        });
    }); }
    static final String FRAME = "(function(){var best=null,a=0;document.querySelectorAll('iframe').forEach(function(f){var r=f.getBoundingClientRect(),s=f.src||'';if(s&&r.width>80&&r.height>80&&r.width*r.height>a){a=r.width*r.height;best=f;}});return best;})()";
    /** Loads the local app again: the one on the whole screen, or the one the agent's page renders. */
    static void refreshApp(Told told) { final ScreenActivity s = on; if (s == null) { told.say("Our own screen is not on the glasses"); return; } s.runOnUiThread(() -> {
        if (s.appFull && s.pages.get("app") != null) { s.pages.get("app").reload(); MainActivity.trace("own screen: local app (whole screen) loaded again"); told.say("Local app refreshed ✓"); return; }
        final WebView w = s.pages.get(s.shownKey); if (w == null) { told.say("No page is showing"); return; }
        w.evaluateJavascript("(function(){var f=" + FRAME + ";if(!f)return 'none';try{f.contentWindow.location.reload();}catch(e){var u=f.src;f.src=u;}return 'ok';})()", r -> {
            final boolean ok = r != null && r.contains("ok"); MainActivity.trace("own screen: local app in the page " + (ok ? "loaded again" : "not found")); told.say(ok ? "Local app refreshed ✓" : "This agent's page shows no local app right now");
        });
    }); }
    /** Shows the Understanding app of the agent on screen: in its page as usual, or on the whole screen when a local app has it. */
    static void understanding(Told told) { final ScreenActivity s = on; if (s == null) { told.say("Our own screen is not on the glasses"); return; } s.runOnUiThread(() -> {
        final String k = s.appFull ? (s.pages.containsKey(s.beforeApp) ? s.beforeApp : "self") : s.shownKey; final WebView w = s.pages.get(k); if (w == null) { told.say("No agent's page is loaded"); return; }
        // the agent's page has the app as a button of its own: it is pressed, the same as a person would
        w.evaluateJavascript("(function(){var b=[].slice.call(document.querySelectorAll('button,[role=tab],a')).filter(function(x){return (x.innerText||'').trim()==='Understanding';});if(!b.length)return 'none';b[0].click();return 'ok';})()", r -> {
            if (r == null || !r.contains("ok")) { MainActivity.trace("own screen: the page has no Understanding button"); told.say("This agent's page offers no Understanding app"); return; }
            MainActivity.trace("own screen: Understanding app opened in the agent's page");
            if (!s.appFull) { told.say("Understanding app ✓"); return; }
            // a local app has the whole screen: the Understanding app takes its place there
            w.postDelayed(() -> w.evaluateJavascript("(function(){var f=" + FRAME + ";return f?f.src:'';})()", u -> {
                String url = ""; try { Object o = new org.json.JSONTokener(u == null ? "\"\"" : u).nextValue(); if (o instanceof String) url = (String) o; } catch (Throwable ignored) { }
                if (url.isEmpty()) { told.say("The Understanding app did not come up"); return; }
                s.appFull = true; s.show("app", url, null); told.say("Understanding app on the whole screen ✓");
            }), 1200);
        });
    }); }
    /** The chosen page width changed: every loaded page is laid out again. */
    static void refit() { final ScreenActivity s = on; if (s != null) s.runOnUiThread(() -> { for (WebView w : s.pages.values()) s.fit(w); if (s.sidePage != null) s.fit(s.sidePage); }); }
    /** Called from the phone side (any thread). */
    static void request(String key, String url, String js) {
        wantKey = key; wantUrl = url; wantJs = js;
        final ScreenActivity s = on; if (s != null) s.runOnUiThread(() -> s.show(key, url, js));
    }
    /** A page as this screen wants it: light look, desk layout, full harness look, and telling the diary how its loads go. */
    WebView newPage(final String k) {
    // The light look, whatever the phone's own theme is. (How much fits is set in the page itself: see fit().)
    android.content.Context ctx = this;
    try {
        android.graphics.Point sz = new android.graphics.Point(); getWindowManager().getDefaultDisplay().getRealSize(sz);
        android.content.res.Configuration c = new android.content.res.Configuration(getResources().getConfiguration());
        c.uiMode = (c.uiMode & ~android.content.res.Configuration.UI_MODE_NIGHT_MASK) | android.content.res.Configuration.UI_MODE_NIGHT_NO;
        ctx = createConfigurationContext(c);
    } catch (Throwable e) { MainActivity.trace("own screen: could not set the page width: " + e); }
    final WebView w = new WebView(ctx); w.setBackgroundColor(0xFFFFFFFF);
    w.getSettings().setJavaScriptEnabled(true); w.getSettings().setDomStorageEnabled(true);
    w.getSettings().setUseWideViewPort(true); w.getSettings().setLoadWithOverviewMode(true); w.getSettings().setSupportZoom(true); w.getSettings().setBuiltInZoomControls(false);
    w.getSettings().setTextZoom(getSharedPreferences("desk", MODE_PRIVATE).getInt("ownZoom", 100));
    w.getSettings().setUserAgentString(w.getSettings().getUserAgentString().replace("Mobile ", "").replace("; wv", ""));   // the harness lays itself out for a desk, not a phone
    w.setWebViewClient(new android.webkit.WebViewClient() {
        @Override public void onPageCommitVisible(WebView v, String u) { fit(v); }
        @Override public void onPageFinished(WebView v, String u) { fit(v); if (k.equals(shownKey)) { state = "showing"; MainActivity.trace("own screen: loaded " + brief(u) + " in " + (System.currentTimeMillis() - shownAt) + " ms"); } }
        @Override public void onReceivedError(WebView v, android.webkit.WebResourceRequest rq, android.webkit.WebResourceError er) { if (rq.isForMainFrame()) { state = "failed: " + er.getDescription(); MainActivity.trace("own screen: FAILED to load " + brief(String.valueOf(rq.getUrl())) + ": " + er.getDescription()); } }
    });
    w.setWebChromeClient(new android.webkit.WebChromeClient());
    // "Open this agent" from a page (the dashboard's agent buttons, a Kanban chip…) asks the BROWSER for another tab or
    // window. This screen has no tabs: the request is handed to the app, which shows that agent in the main pane.
    w.addJavascriptInterface(new Object() {
        @android.webkit.JavascriptInterface public void open(String url) { final MainActivity m = MainActivity.app; MainActivity.trace("own screen: a page asked to open " + brief(url)); if (m != null) m.work.execute(() -> m.ownOpenUrl(url)); }
    }, "GlassesScreen");
    return w;
    }
    /** Put into every page: window.open no longer opens anything; what it was asked to open goes to the app. The stand-in
     *  it returns reads as an empty new tab, so the page's own code sets its address, which is what gets caught. */
    static final String OPEN_SHIM = "(function(){if(window.__gdOpen)return;window.__gdOpen=1;function tell(u){try{if(u&&!/^about:/.test(u))GlassesScreen.open(new URL(String(u),location.href).href);}catch(e){}}"
        + "window.open=function(url){var f={closed:false,focus:function(){},blur:function(){},close:function(){},postMessage:function(){}};"
        + "Object.defineProperty(f,'location',{get:function(){return{get href(){return 'about:blank';},set href(v){tell(v);},assign:function(v){tell(v);},replace:function(v){tell(v);}};},set:function(v){tell(v);}});"
        + "if(url)tell(url);return f;};})()";
    void show(String key, String url, String js) {
        if (appFull && !"app".equals(key)) { appFull = false; if (split) side.setVisibility(View.VISIBLE); }   // something else was asked for: the app's turn on the whole screen is over
        WebView w = pages.get(key);
        final boolean fresh = w == null;
        if (fresh) {
            w = newPage(key);
            pages.put(key, w); root.addView(w, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            // at most five machines stay loaded: the one unused longest goes
            if (pages.size() > 5) { String old = null; for (String x : pages.keySet()) if (!x.equals(key)) { old = x; break; } if (old != null) { WebView dead = pages.remove(old); root.removeView(dead); dead.destroy(); MainActivity.trace("own screen: let go of " + old); } }
        } else { pages.remove(key); pages.put(key, w); }                // used last = kept longest
        for (Map.Entry<String, WebView> e : pages.entrySet()) e.getValue().setVisibility(e.getKey().equals(key) ? View.VISIBLE : View.GONE);
        note.setVisibility(View.GONE);
        shownKey = key; shownAt = System.currentTimeMillis();
        if (!"app".equals(key)) urlOf.put(key, url);
        if (fresh || js == null) { state = "loading"; shownUrl = url; w.loadUrl(url); MainActivity.trace("own screen: loading " + brief(url) + (fresh ? " (new page for " + key + ")" : "")); }
        else { state = "showing"; shownUrl = url; w.evaluateJavascript(js, null); MainActivity.trace("own screen: " + key + " was already loaded, switched in place"); }
    }
    // ---- the mouse, inside this screen: the app clicks in its own pages, which needs no hold on the phone and no service ----
    long downAt; boolean down, dragSide; int button;
    /** One line of the app's mouse (the same lines its pointer helper takes): h/m x y (move), c (click), r (right click), d/u (button down/up), s x y n (wheel). */
    static void mouse(String line) { final ScreenActivity s = on; if (s != null) s.runOnUiThread(() -> { try { s.mouseNow(line); } catch (Throwable e) { MainActivity.trace("own screen: mouse " + line + " failed: " + e); } }); }
    void mouseNow(String line) {
        final String[] p = line.split(" "); if (p.length < 3) return;
        float px = Float.parseFloat(p[1]); final float y = Float.parseFloat(p[2]); final long now = android.os.SystemClock.uptimeMillis();
        // the pane under the pointer takes it (a drag stays with the pane it began in)
        final boolean overSide = split && sidePage != null && (down ? dragSide : px >= side.getLeft());
        if (!down) dragSide = overSide;
        final WebView w = overSide ? sidePage : pages.get(shownKey); if (w == null) return;
        final float x = overSide ? px - side.getLeft() - side.getPaddingLeft() : px;
        switch (p[0]) {
            case "h": w.dispatchGenericMotionEvent(ev(now, now, android.view.MotionEvent.ACTION_HOVER_MOVE, x, y, 0, 0)); break;
            case "m": if (down) w.dispatchTouchEvent(finger ? fingerEv(downAt, now, android.view.MotionEvent.ACTION_MOVE, x, y) : ev(downAt, now, android.view.MotionEvent.ACTION_MOVE, x, y, button, 0)); break;
            case "d": press(w, x, y, android.view.MotionEvent.BUTTON_PRIMARY); break;
            case "u": release(w, x, y); break;
            case "c": press(w, x, y, android.view.MotionEvent.BUTTON_PRIMARY); release(w, x, y); break;
            case "r": press(w, x, y, android.view.MotionEvent.BUTTON_SECONDARY); release(w, x, y); break;
            case "s": w.dispatchGenericMotionEvent(ev(now, now, android.view.MotionEvent.ACTION_SCROLL, x, y, 0, p.length > 3 ? Float.parseFloat(p[3]) : 1f)); break;
        }
    }
    // A page takes a mouse BUTTON only from Android's "button pressed / released" events, which name the button that
    // changed; a bare down / up from a mouse is ignored (seen 2026-12-30: hover and wheel arrived, clicks did not). Naming the
    // button is not in the public toolkit, so it is tried, and where the phone refuses it the click is done as a finger:
    // tap = click, long press = right click, press-move-release = drag.
    static java.lang.reflect.Method actionButton; static boolean triedActionButton;
    static boolean setButton(android.view.MotionEvent e, int b) {
        if (!triedActionButton) { triedActionButton = true; try { actionButton = android.view.MotionEvent.class.getMethod("setActionButton", int.class); } catch (Throwable t) { MainActivity.trace("own screen: this phone does not let the app name a mouse button; clicks are done as a finger"); } }
        if (actionButton == null) return false;
        try { actionButton.invoke(e, b); return true; } catch (Throwable t) { actionButton = null; MainActivity.trace("own screen: naming a mouse button was refused; clicks are done as a finger"); return false; }
    }
    boolean finger;
    void press(WebView w, float x, float y, int b) {
        downAt = android.os.SystemClock.uptimeMillis(); down = true; button = b;
        android.view.MotionEvent pr = ev(downAt, downAt, android.view.MotionEvent.ACTION_BUTTON_PRESS, x, y, b, 0);
        finger = !setButton(pr, b);
        if (finger) { w.dispatchTouchEvent(fingerEv(downAt, downAt, android.view.MotionEvent.ACTION_DOWN, x, y)); if (b == android.view.MotionEvent.BUTTON_SECONDARY) { final long at = downAt; final float fx = x, fy = y; w.postDelayed(() -> { if (down && downAt == at) { down = false; w.dispatchTouchEvent(fingerEv(at, android.os.SystemClock.uptimeMillis(), android.view.MotionEvent.ACTION_UP, fx, fy)); } }, 750); } return; }
        w.dispatchTouchEvent(ev(downAt, downAt, android.view.MotionEvent.ACTION_DOWN, x, y, b, 0));
        w.dispatchGenericMotionEvent(pr);
    }
    void release(WebView w, float x, float y) {
        if (!down) return; final long now = android.os.SystemClock.uptimeMillis();
        if (finger) { if (button == android.view.MotionEvent.BUTTON_SECONDARY) return; down = false; w.dispatchTouchEvent(fingerEv(downAt, now, android.view.MotionEvent.ACTION_UP, x, y)); return; }
        down = false;
        android.view.MotionEvent rl = ev(downAt, now, android.view.MotionEvent.ACTION_BUTTON_RELEASE, x, y, 0, 0); setButton(rl, button);
        w.dispatchGenericMotionEvent(rl);
        w.dispatchTouchEvent(ev(downAt, now, android.view.MotionEvent.ACTION_UP, x, y, 0, 0));
    }
    static android.view.MotionEvent fingerEv(long downTime, long time, int action, float x, float y) { android.view.MotionEvent e = android.view.MotionEvent.obtain(downTime, time, action, x, y, 0); e.setSource(android.view.InputDevice.SOURCE_TOUCHSCREEN); return e; }
    static android.view.MotionEvent ev(long downTime, long time, int action, float x, float y, int buttons, float wheel) {
        android.view.MotionEvent.PointerProperties pp = new android.view.MotionEvent.PointerProperties(); pp.id = 0; pp.toolType = android.view.MotionEvent.TOOL_TYPE_MOUSE;
        android.view.MotionEvent.PointerCoords pc = new android.view.MotionEvent.PointerCoords(); pc.x = x; pc.y = y; pc.pressure = buttons != 0 ? 1f : 0f; pc.size = 1f;
        if (wheel != 0) pc.setAxisValue(android.view.MotionEvent.AXIS_VSCROLL, wheel);
        return android.view.MotionEvent.obtain(downTime, time, action, 1, new android.view.MotionEvent.PointerProperties[] { pp }, new android.view.MotionEvent.PointerCoords[] { pc }, 0, buttons, 1f, 1f, 0, 0, android.view.InputDevice.SOURCE_MOUSE, 0);
    }
    /**
     * How much fits: the page is told to lay itself out as wide as the Operator chose on the Display doctor (default 2240)
     * and the screen shows that whole width. Chrome needed the display's density changed through the hold on the phone for
     * this; here it is one line in the page (measured 2026-12-30: 3451 wide by default, far too small to read).
     */
    void fit(WebView v) {
        v.evaluateJavascript(OPEN_SHIM, null);
        // with the split on, each pane gets its share of the chosen width, so the letters keep their size; the narrow side
        // pane gets a little more than its share, or a dashboard view has no room at all
        final int all = getSharedPreferences("desk", MODE_PRIVATE).getInt("vw", 2240);
        final int want = !split || (appFull && v == pages.get("app")) ? all : v == sidePage ? Math.round(all * (100 - MAIN_SHARE) / 100f * 1.35f) : Math.round(all * MAIN_SHARE / 100f);
        v.evaluateJavascript("(function(){var c='width=" + want + "';var m=document.querySelector('meta[name=viewport]');if(!m){m=document.createElement('meta');m.name='viewport';(document.head||document.documentElement).appendChild(m);}if(m.getAttribute('content')!==c)m.setAttribute('content',c);})()", null);
        // A harness shows its simple phone-style look to a browser it has never seen (the choice is kept per browser and per
        // machine; seen 2026-12-30 on razvoj2016: a narrow column saying "No projects"). This screen is a desk: the full
        // look is chosen once per machine, and the page loaded again with it.
        v.evaluateJavascript("(function(){try{if(/\\/(studio|remote)/.test(location.pathname)&&localStorage.getItem('claudeweb_ui_mode')!=='advanced'){localStorage.setItem('claudeweb_ui_mode','advanced');return 'reload';}}catch(e){}return '';})()",
            r -> { if (r != null && r.contains("reload")) { MainActivity.trace("own screen: full look chosen for " + brief(v.getUrl()) + ", loading it again"); v.reload(); } });
    }
    static String brief(String u) { return u == null ? "" : u.replaceAll("pin=\\d+", "pin=***").replaceAll("^https?://", ""); }
}
