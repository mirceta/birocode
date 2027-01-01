package desk.glasses;

import android.view.View;
import android.webkit.WebView;

/**
 * The Phone tab: work on the phone alone, without the glasses. Three sub-tabs: the Babysitter's list of agents at work
 * (tap a row), the chat with the agent that was tapped, and the chat with this app's own agent (the Claude sub-tab).
 * The pages are the harness's own: the Babysitter's rows-only page and the one-agent chat page (/remote?chat=).
 */
final class Ph {
    final MainActivity a; WebView bs, ag; String bsLoaded, agLoaded; volatile String agName = "";
    Ph(MainActivity a) { this.a = a; bs = page(); ag = page(); bs.addJavascriptInterface(this, "GlassesPhone"); ag.addJavascriptInterface(a.new Bridge(), "GlassesDesk");   /* the chat page's Dictate button */
        bs.setWebViewClient(new android.webkit.WebViewClient() { @Override public void onPageFinished(WebView v, String u) { v.evaluateJavascript(FIT, null); } });
        ag.setWebViewClient(new android.webkit.WebViewClient() { @Override public void onPageFinished(WebView v, String u) { android.webkit.CookieManager.getInstance().flush(); } });
    }
    WebView page() { WebView w = new WebView(a); w.getSettings().setUseWideViewPort(true); w.getSettings().setLoadWithOverviewMode(true); w.setBackgroundColor(MainActivity.BG); w.getSettings().setJavaScriptEnabled(true); w.getSettings().setDomStorageEnabled(true); w.setVisibility(View.GONE); return w; }
    /** The Babysitter's rows on a phone: the two widest columns go, the letters are phone-sized, and a tap on a row picks its agent. */
    static final String FIT = "(function(){if(window.__gdPh)return;window.__gdPh=1;var m=document.querySelector('meta[name=viewport]')||document.head.appendChild(document.createElement('meta'));m.name='viewport';m.content='width=1000';var s=document.createElement('style');"
        + "s.textContent='.bs--banner{padding:4px!important}.bs--banner .bs__agent,.bs--banner .bs__agent *{color:#fff!important}.bs--banner .bs__table{width:100%!important}.bs--banner th:nth-child(3),.bs--banner td:nth-child(3),.bs--banner th:nth-child(4),.bs--banner td:nth-child(4){display:none!important}.bs--banner td,.bs--banner th{padding:6px 4px!important}.bs--banner tr[data-bs-key]:active td{background:rgba(77,163,255,.25)!important}';"
        + "document.head.appendChild(s);document.addEventListener('click',function(e){var r=e.target.closest&&e.target.closest('[data-bs-key]');if(!r)return;var k=r.getAttribute('data-bs-key'),n='';"
        + "try{var h=JSON.parse(window.__bannerKeys()).find(function(x){return x.key===k});if(h)n=h.name+' @ '+h.machine;}catch(x){}GlassesPhone.pick(k,n);},true);})()";
    void show(int which) {
        bs.setVisibility(which == 13 ? View.VISIBLE : View.GONE); ag.setVisibility(which == 14 ? View.VISIBLE : View.GONE);
        final String b = a.addr();
        if (which == 13) { final String want = a.signedIn(b) ? b + "/api/localview/" + MainActivity.REPO + "/app/events-feed/manage/index.html?banner=working" : b + "/studio"; if (!want.equals(bsLoaded)) { bsLoaded = want; bs.loadUrl(want); } }
        if (which == 14 && agLoaded == null) { agLoaded = ""; ag.loadDataWithBaseURL(null, "<body style='background:#0d1117;color:#9aa7b4;font:18px sans-serif;padding:28px'>No agent picked yet.<br><br>Open the <b>Babysitter</b> sub-tab and tap an agent's row: its chat shows here.</body>", "text/html", "utf-8", null); }
    }
    /** A row was tapped: that agent's chat is loaded, from its own machine (signed in there with the hub's one-time hand-over code when needed). */
    @android.webkit.JavascriptInterface public void pick(final String key, final String name) {
        final int bar = key == null ? -1 : key.indexOf('|'); if (bar < 0) return;
        final String src = key.substring(0, bar), repoId = key.substring(bar + 1); agName = name == null ? "" : name;
        a.ui.post(() -> { a.tab(14); a.tabAg.setText(agName.isEmpty() ? "Chat" : agName); });
        /* always this hub's own chat page: for another machine's agent it reads and writes through the hub, so that machine's harness may be older */
        final String url = a.addr() + "/remote?chat=" + repoId + ("self".equals(src) ? "" : "&source=" + android.net.Uri.encode(src));
        MainActivity.trace("phone tab: chat of " + agName + " -> " + ScreenActivity.brief(url));
        a.ui.post(() -> { agLoaded = url; ag.loadUrl(url); });
    }
}
