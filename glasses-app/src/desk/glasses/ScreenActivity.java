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
    FrameLayout root; TextView note;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        root = new FrameLayout(this); root.setBackgroundColor(0xFF0F1318);
        note = new TextView(this); note.setTextColor(0xFF93A0B0); note.setTextSize(22); note.setGravity(android.view.Gravity.CENTER); note.setText("Glasses Desk");
        root.addView(note, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        on = this; state = "ready"; MainActivity.trace("own screen: started on display " + displayId());
        if (wantKey != null) show(wantKey, wantUrl, wantJs);
    }
    int displayId() { try { return getWindowManager().getDefaultDisplay().getDisplayId(); } catch (Throwable e) { return -1; } }
    @Override protected void onResume() {
        super.onResume();
        // the glasses went away and Android moved this screen onto the phone's own: it steps back, the phone keeps the app
        if (displayId() == android.view.Display.DEFAULT_DISPLAY && !allowPhone) { MainActivity.trace("own screen: landed on the phone's screen, stepping back"); moveTaskToBack(true); }
    }
    @Override protected void onDestroy() { if (on == this) on = null; for (WebView w : pages.values()) try { w.destroy(); } catch (Throwable ignored) { } pages.clear(); MainActivity.trace("own screen: closed"); super.onDestroy(); }

    /** Called from the phone side (any thread). */
    static void request(String key, String url, String js) {
        wantKey = key; wantUrl = url; wantJs = js;
        final ScreenActivity s = on; if (s != null) s.runOnUiThread(() -> s.show(key, url, js));
    }
    void show(String key, String url, String js) {
        WebView w = pages.get(key);
        final boolean fresh = w == null;
        if (fresh) {
            w = new WebView(this); w.setBackgroundColor(0xFFFFFFFF);
            w.getSettings().setJavaScriptEnabled(true); w.getSettings().setDomStorageEnabled(true);
            w.getSettings().setUseWideViewPort(true); w.getSettings().setLoadWithOverviewMode(true); w.getSettings().setSupportZoom(true); w.getSettings().setBuiltInZoomControls(false);
            w.getSettings().setTextZoom(getSharedPreferences("desk", MODE_PRIVATE).getInt("ownZoom", 100));
            w.getSettings().setUserAgentString(w.getSettings().getUserAgentString().replace("Mobile ", "").replace("; wv", ""));   // the harness lays itself out for a desk, not a phone
            final String k = key;
            w.setWebViewClient(new android.webkit.WebViewClient() {
                @Override public void onPageFinished(WebView v, String u) { if (k.equals(shownKey)) { state = "showing"; MainActivity.trace("own screen: loaded " + brief(u) + " in " + (System.currentTimeMillis() - shownAt) + " ms"); } }
                @Override public void onReceivedError(WebView v, android.webkit.WebResourceRequest rq, android.webkit.WebResourceError er) { if (rq.isForMainFrame()) { state = "failed: " + er.getDescription(); MainActivity.trace("own screen: FAILED to load " + brief(String.valueOf(rq.getUrl())) + ": " + er.getDescription()); } }
            });
            w.setWebChromeClient(new android.webkit.WebChromeClient());
            pages.put(key, w); root.addView(w, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            // at most five machines stay loaded: the one unused longest goes
            if (pages.size() > 5) { String old = null; for (String x : pages.keySet()) if (!x.equals(key)) { old = x; break; } if (old != null) { WebView dead = pages.remove(old); root.removeView(dead); dead.destroy(); MainActivity.trace("own screen: let go of " + old); } }
        } else { pages.remove(key); pages.put(key, w); }                // used last = kept longest
        for (Map.Entry<String, WebView> e : pages.entrySet()) e.getValue().setVisibility(e.getKey().equals(key) ? View.VISIBLE : View.GONE);
        note.setVisibility(View.GONE);
        shownKey = key; shownAt = System.currentTimeMillis();
        if (fresh || js == null) { state = "loading"; shownUrl = url; w.loadUrl(url); MainActivity.trace("own screen: loading " + brief(url) + (fresh ? " (new page for " + key + ")" : "")); }
        else { state = "showing"; shownUrl = url; w.evaluateJavascript(js, null); MainActivity.trace("own screen: " + key + " was already loaded, switched in place"); }
    }
    static String brief(String u) { return u == null ? "" : u.replaceAll("pin=\\d+", "pin=***").replaceAll("^https?://", ""); }
}
