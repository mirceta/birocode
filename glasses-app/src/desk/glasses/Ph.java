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
    Ph(MainActivity a) { this.a = a; bs = page(); ag = page(); desk(ag); desk(a.chat); bs.addJavascriptInterface(this, "GlassesPhone"); ag.addJavascriptInterface(a.new Bridge(), "GlassesDesk");   /* the chat page's Dictate button */
        bs.setWebViewClient(new android.webkit.WebViewClient() { @Override public void onPageFinished(WebView v, String u) { v.evaluateJavascript(FIT, null); } });
        ag.setWebViewClient(new android.webkit.WebViewClient() { @Override public void onPageFinished(WebView v, String u) { android.webkit.CookieManager.getInstance().flush(); v.evaluateJavascript(CHAT_FIRST, null); } });
    }
    WebView page() { WebView w = new WebView(a); w.getSettings().setUseWideViewPort(true); w.getSettings().setLoadWithOverviewMode(true); w.setBackgroundColor(MainActivity.BG); w.getSettings().setJavaScriptEnabled(true); w.getSettings().setDomStorageEnabled(true); w.setVisibility(View.GONE); return w; }
    /** The Babysitter's rows on a phone: the two widest columns go, the letters are phone-sized, and a tap on a row picks its agent. */
    static final String FIT = "(function(){if(window.__gdPh)return;window.__gdPh=1;var m=document.querySelector('meta[name=viewport]')||document.head.appendChild(document.createElement('meta'));m.name='viewport';m.content='width=1000';var s=document.createElement('style');"
        + "s.textContent='.bs--banner{padding:4px!important}.bs--banner .bs__agent,.bs--banner .bs__agent *{color:#fff!important}.bs--banner .bs__table{width:100%!important}.bs--banner .bs__agent--goal,.bs--banner .bs__agent--goal *{color:#1b1b1b!important}.bs--banner th:nth-child(3),.bs--banner td:nth-child(3),.bs--banner th:nth-child(4),.bs--banner td:nth-child(4){display:none!important}.bs--banner td,.bs--banner th{padding:6px 4px!important}.bs--banner tr[data-bs-key]:active td{background:rgba(77,163,255,.25)!important}';"
        + "document.head.appendChild(s);document.addEventListener('click',function(e){var g=e.target.closest&&e.target.closest('[data-bs-goal]');if(g){GlassesPhone.goal(g.getAttribute('data-bs-goal'),g.getAttribute('data-bs-goal-title')||'');return;}var r=e.target.closest&&e.target.closest('[data-bs-key]');if(!r)return;var k=r.getAttribute('data-bs-key'),n='';"
        + "try{var h=JSON.parse(window.__bannerKeys()).find(function(x){return x.key===k});if(h)n=h.name+' @ '+h.machine;}catch(x){}GlassesPhone.pick(k,n);},true);})()";
    /** Where the TV tab's message bar sits while a chat of this tab is open, with what is about to be sent shown above it. */
    android.widget.LinearLayout dockBox; android.widget.TextView prev; boolean docked, goalShown;
    /** The agent's own page on a phone: laid out wider than the phone, so as much fits as in a browser's desktop view, and opened on the chat. */
    static final String CHAT_FIRST = "(function(){if(location.pathname.indexOf('/manage/')>0){var d=document.querySelector('meta[name=viewport]')||document.head.appendChild(document.createElement('meta'));d.name='viewport';d.content='width=900';return;}if(location.pathname.indexOf('/studio')!==0)return;var m=document.querySelector('meta[name=viewport]')||document.head.appendChild(document.createElement('meta'));m.name='viewport';m.content='width=700';"
        /* the page opens on the local app it last showed, which covers the chat on a phone: that app's own button is pressed once, which is how the page closes it */
        + "if(window.__gdN)return;window.__gdN=1;var n=0,t=setInterval(function(){n++;var on=document.querySelector('.phone__apps [role=tab][aria-selected=true]'),sp=document.querySelector('.phone__split');"
        + "if(on&&!(sp&&sp.getAttribute('aria-pressed')==='true')){clearInterval(t);on.click();}else if(n>24||(n>6&&document.querySelector('.phone__apps')&&!on))clearInterval(t);},350);})()";
    /** The settings of our own screen in the glasses: a desk browser, wide layout, pinch to zoom. */
    static void desk(WebView w) { w.getSettings().setUseWideViewPort(true); w.getSettings().setLoadWithOverviewMode(true); w.getSettings().setSupportZoom(true); w.getSettings().setBuiltInZoomControls(true); w.getSettings().setDisplayZoomControls(false);
        w.getSettings().setUserAgentString(w.getSettings().getUserAgentString().replace("Mobile ", "").replace("; wv", "")); }
    static final String NO_COMPOSE = "(function(){if(document.getElementById('gd-nc'))return;var s=document.createElement('style');s.id='gd-nc';s.textContent='.rchat__box,.remote__mic,.rchat__send{display:none!important}.rchat__compose{padding:4px 8px!important}';document.head.appendChild(s);})()";
    android.view.View dock() {
        dockBox = new android.widget.LinearLayout(a); dockBox.setOrientation(android.widget.LinearLayout.VERTICAL); dockBox.setBackgroundColor(MainActivity.BG); dockBox.setPadding(a.dp(6), 0, a.dp(6), a.dp(4)); dockBox.setVisibility(View.GONE);
        prev = a.text("", 16, 0xFFFFFFFF, false); prev.setBackground(a.box(0xFF3B2A6E, 0xFF8B5CF6, 12)); prev.setPadding(a.dp(12), a.dp(10), a.dp(12), a.dp(10)); prev.setMaxLines(12); prev.setVisibility(View.GONE);
        dockBox.addView(prev, new android.widget.LinearLayout.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT, android.view.ViewGroup.LayoutParams.WRAP_CONTENT));
        return dockBox;
    }
    /** The heading, the large line, the text itself and the hint of the TV tab's message board, on the phone. */
    void preview(String kind, String name, String info, String pos) {
        a.ui.post(() -> { if (prev == null) return; if (kind == null) { prev.setVisibility(View.GONE); return; }
            final android.text.SpannableStringBuilder b = new android.text.SpannableStringBuilder(); b.append(kind + "\n"); b.setSpan(new android.text.style.RelativeSizeSpan(0.72f), 0, b.length(), 0);
            if (info != null && !info.isEmpty()) { int at = b.length(); b.append(info + "\n"); b.setSpan(new android.text.style.StyleSpan(android.graphics.Typeface.BOLD), at, b.length(), 0); } else if (name != null && !name.isEmpty()) b.append(name + "\n");
            if (pos != null && !pos.isEmpty()) { int at = b.length(); b.append(pos); b.setSpan(new android.text.style.RelativeSizeSpan(0.72f), at, b.length(), 0); }
            prev.setText(b); prev.setVisibility(View.VISIBLE); });
    }
    /** The message bar is one view: it is moved here for a chat, and back to the TV tab otherwise. */
    void place(int which) {
        final boolean want = which == 7 || (which == 14 && agLoaded != null && !agLoaded.isEmpty());
        final android.widget.LinearLayout bar = a.tv == null ? null : a.tv.bar; if (bar == null || dockBox == null) return;
        if (want != docked) {
            ((android.view.ViewGroup) bar.getParent()).removeView(bar);
            if (want) dockBox.addView(bar, new android.widget.LinearLayout.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT, a.dp(124))); else { a.tv.barHome.addView(bar, a.tv.barLp); prev.setVisibility(View.GONE); }
            docked = want; bar.setTranslationY(0);
        }
        dockBox.setVisibility(want ? View.VISIBLE : View.GONE);
        for (WebView w : new WebView[] { ag, a.chat }) { android.widget.FrameLayout.LayoutParams lp = (android.widget.FrameLayout.LayoutParams) w.getLayoutParams(); lp.bottomMargin = want ? a.dp(132) : 0; w.setLayoutParams(lp); }
        if (want) { a.tv.box.setHint("Message " + a.tv.who() + "…"); (which == 7 ? a.chat : ag).evaluateJavascript(NO_COMPOSE, null); }
    }
    void show(int which) {
        bs.setVisibility(which == 13 ? View.VISIBLE : View.GONE); ag.setVisibility(which == 14 ? View.VISIBLE : View.GONE);
        final String b = a.addr();
        if (which == 13) { final String want = a.signedIn(b) ? b + "/api/localview/" + MainActivity.REPO + "/app/events-feed/manage/index.html?banner=working&goals=1" : b + "/studio"; if (!want.equals(bsLoaded)) { bsLoaded = want; bs.loadUrl(want); } }
        if (which == 14 && agLoaded == null) { agLoaded = ""; ag.loadDataWithBaseURL(null, "<body style='background:#0d1117;color:#9aa7b4;font:18px sans-serif;padding:28px'>No agent picked yet.<br><br>Open the <b>Babysitter</b> sub-tab and tap an agent's row: its chat shows here.</body>", "text/html", "utf-8", null); }
        place(which);
    }
    /** A goal conversation's row was tapped: it is shown as the dashboard shows it (its plan, chat and sends). It is read here, not written to. */
    @android.webkit.JavascriptInterface public void goal(final String id, final String title) {
        agName = title == null || title.isEmpty() ? "Goal" : "🎯 " + (title.length() > 22 ? title.substring(0, 22) + "…" : title); goalShown = true; a.tv.phoneAgent = null; a.tv.goalOpened(id, title);
        final String url = a.addr() + "/api/localview/" + MainActivity.REPO + "/app/events-feed/manage/index.html?layout=tabs&tab=" + android.net.Uri.encode("arch:" + id);
        MainActivity.trace("phone tab: goal conversation -> " + ScreenActivity.brief(url));
        a.ui.post(() -> { agLoaded = url; ag.loadUrl(url); a.tabAg.setText(agName); a.tab(14); });
    }
    /** A row was tapped: that agent's chat is loaded, from its own machine (signed in there with the hub's one-time hand-over code when needed). */
    @android.webkit.JavascriptInterface public void pick(final String key, final String name) {
        final int bar = key == null ? -1 : key.indexOf('|'); if (bar < 0) return;
        final String src = key.substring(0, bar), repoId = key.substring(bar + 1); agName = name == null ? "" : name; goalShown = false;
        String[] hit = null; for (String[] g : a.tv.allAgents) if (g[0].equals(repoId) && g[3].equals(src)) hit = g;   /* the same record the TV tab writes to: it names the conversation */
        a.tv.phoneAgent = hit != null ? hit : new String[] { repoId, agName.isEmpty() ? "the agent" : agName, "", src, "" };
        /* the agent's own page, the one the harness itself serves and a browser opens: nothing in between */
        a.ui.post(() -> { a.tabAg.setText(agName.isEmpty() ? "Chat" : agName); a.tab(14); });
        a.work.execute(() -> {
            final String base = a.addr(), origin = a.originOf(base, src), path = "/studio?agent=" + repoId;
            if (origin == null || origin.isEmpty()) { MainActivity.trace("phone tab: the hub does not know the machine of " + agName); return; }
            final String url = "self".equals(src) ? origin + path : a.handOver(base, src, origin, path);
            MainActivity.trace("phone tab: page of " + agName + " -> " + ScreenActivity.brief(url));
            a.ui.post(() -> { agLoaded = url; ag.loadUrl(url); place(a.cur); });
        });
    }
}
