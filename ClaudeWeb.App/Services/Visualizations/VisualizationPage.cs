using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;

namespace ClaudeWeb.Services.Visualizations;

/// <summary>Turns a stored visualization's content into the page the Management tab iframes
/// (openspec visualizations-tab, D2/D4/D5): the authored HTML plus ONE injected runtime
/// (the embed helper that renders <c>&lt;repo-agent handle&gt;</c> and
/// <c>&lt;board-card id&gt;</c> and talks to the parent over postMessage) and ONE stylesheet
/// (the agent button's look — the Kanban legs' chip). Nothing else is added or changed.
/// The page is served with <see cref="Csp"/>: no network, no external scripts, framed by
/// this origin only — together with the tab's <c>sandbox="allow-scripts"</c> that is the
/// "cannot reach the harness beyond the documented embed" rule.</summary>
public static class VisualizationPage
{
    public const string Csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; frame-ancestors 'self'; form-action 'none'";

    private static readonly Regex HeadClose = new("</head\\s*>", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    private static readonly Regex BodyClose = new("</body\\s*>", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    private static readonly Regex HtmlOpen = new("<(!doctype|html|head|body)\\b", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    private static readonly Regex RepoAgentTag = new("<repo-agent\\b", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    private static readonly Regex BoardCardTag = new("<board-card\\b", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    // An agent button that names one of the agent's local apps (openspec viz-local-app-badges).
    private static readonly Regex RepoAgentAppTag = new("<repo-agent\\b[^>]*\\sapp\\s*=\\s*[\"'][^\"'>]+", RegexOptions.IgnoreCase | RegexOptions.Compiled);

    // ---- vendored libraries (openspec visualizations-tab, D9) --------------------------------------
    // The page's CSP forbids external scripts, so a library a page wants is INLINED by the harness
    // from the assembly: Cytoscape.js when the content mentions `cytoscape` (or opts in with
    // <script data-viz-lib="cytoscape"></script>). Inlined before the embed runtime, in the head, so
    // an author's script in the body finds `cytoscape` defined.
    public const string CytoscapeVersion = "3.34.0";
    private static readonly Regex CytoscapeMention = new(@"\bcytoscape\b", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    private static readonly Lazy<string> CytoscapeSource = new(() => ReadResource("viz.vendor.cytoscape.min.js"));

    public static bool UsesCytoscape(string? content) => content is not null && CytoscapeMention.IsMatch(content);

    /// <summary>The libraries a page gets inlined, by name (for the list, the arch index and tests).</summary>
    public static IReadOnlyList<string> LibrariesOf(string? content) => UsesCytoscape(content) ? new[] { "cytoscape" } : Array.Empty<string>();

    private static string ReadResource(string logicalName)
    {
        var asm = Assembly.GetExecutingAssembly();
        using var st = asm.GetManifestResourceStream(logicalName) ?? throw new InvalidOperationException($"embedded resource {logicalName} is missing");
        using var r = new StreamReader(st, Encoding.UTF8);
        // An inline script ends at the first "</script" — the vendored file has none, but never trust that silently.
        return r.ReadToEnd().Replace("</script", @"<\/script", StringComparison.OrdinalIgnoreCase);
    }

    private static string LibrariesInjection(string? content) =>
        UsesCytoscape(content) ? "\n<script data-viz-lib=\"cytoscape\" data-viz-lib-version=\"" + CytoscapeVersion + "\">" + CytoscapeSource.Value + "</script>" : "";

    /// <summary>How many embeds the content declares (for the list and the arch index).</summary>
    public static (int Agents, int Cards) CountEmbeds(string? content)
    {
        var c = content ?? "";
        return (RepoAgentTag.Matches(c).Count, BoardCardTag.Matches(c).Count);
    }

    /// <summary>How many agent buttons name a local app (<c>&lt;repo-agent handle app&gt;</c>,
    /// openspec viz-local-app-badges) — a subset of the agent count.</summary>
    public static int CountAppEmbeds(string? content) => RepoAgentAppTag.Matches(content ?? "").Count;

    /// <summary>The served page: a full document gets the runtime before <c>&lt;/head&gt;</c>
    /// (or before <c>&lt;/body&gt;</c> / at the end when it has no head); a fragment is wrapped
    /// in a minimal document.</summary>
    public static string Compose(string? content)
    {
        var c = content ?? "";
        var inject = LibrariesInjection(c) + Injection;
        if (HeadClose.IsMatch(c)) return HeadClose.Replace(c, inject + "</head>", 1);
        if (HtmlOpen.IsMatch(c))
        {
            if (BodyClose.IsMatch(c)) return BodyClose.Replace(c, inject + "</body>", 1);
            return c + inject;
        }
        return "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n"
             + "<style>:root{color-scheme:light dark}body{margin:16px;font:14px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}</style>\n"
             + inject + "</head>\n<body>\n" + c + "\n</body>\n</html>\n";
    }

    public static string Injection => "\n<style data-viz-embed>" + EmbedStyle + "</style>\n<script data-viz-embed>" + EmbedScript + "</script>\n";

    // The button is the Kanban legs' chip: dot · name · machine · ⎇ branch · availability, border =
    // machine hue, tint = repo hue through the SAME --tg-machine-h / --tg-repo-h the Kanban uses.
    // A dead handle (no fleet machine lists it) is unmistakable: dashed red, ✖, "unknown agent".
    public const string EmbedStyle = """
repo-agent,board-card{display:inline-block;vertical-align:middle;max-width:100%}
.viz-agent,.viz-card{font:12px/1.3 system-ui,-apple-system,Segoe UI,sans-serif;display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;color:inherit;cursor:pointer;max-width:100%;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.viz-agent{border:1.5px solid hsl(var(--tg-machine-h,210) 55% 55%);background:hsl(var(--tg-repo-h,210) 60% 50% / .16)}
.viz-agent:hover{background:hsl(var(--tg-repo-h,210) 60% 50% / .3)}
.viz-agent[data-state=pending]{opacity:.6;cursor:progress}
.viz-agent[data-state=dead],.viz-card[data-state=dead]{border:1.5px dashed #d64545;background:rgba(214,69,69,.12);color:#d64545;cursor:not-allowed}
.viz-agent[data-state=running]{box-shadow:0 0 0 2px hsl(var(--tg-machine-h,210) 55% 55% / .35)}
.viz-dot{width:8px;height:8px;border-radius:50%;background:#8b949e;flex:none}
.viz-dot--running{background:#2f8a55;animation:viz-blink 1.2s ease-in-out infinite}
.viz-dot--busy{background:#d9822b}
.viz-dot--dead{background:#d64545}
.viz-mark{font-size:10px;opacity:.9}
.viz-name{font-weight:600}
.viz-meta{opacity:.72;font-size:11px}
.viz-app{font-size:11px;font-weight:600;padding:0 7px;border-radius:6px;border:1px solid currentColor;opacity:.9;flex:none}
.viz-app[data-app-state=missing]{border-style:dashed;color:#d64545;opacity:1}
.viz-card{border:1.5px solid #8b949e88;background:rgba(139,148,158,.12)}
.viz-card:hover{background:rgba(139,148,158,.24)}
.viz-card[data-state=pending]{opacity:.6}
.viz-card .viz-col{font-size:10px;text-transform:uppercase;letter-spacing:.04em;padding:1px 6px;border-radius:999px;background:rgba(139,148,158,.25)}
@keyframes viz-blink{50%{opacity:.25}}
""";

    // The embed runtime (openspec visualizations-tab, D4). Runs inside the sandboxed page (an
    // opaque origin): its whole world is the DOM it is in and window.parent. Three messages:
    //   page → parent  viz:resolve { handles, cards }      on load and on DOM changes
    //   parent → page  viz:state   { agents, cards }       the answer, re-sent on every fleet poll
    //   page → parent  viz:open-agent { handle, app? } / viz:open-card { id }   on dblclick / click
    // An agent button may name one of the agent's local apps (`app="id or name"`, openspec
    // viz-local-app-badges): it shows the app and the open carries it, so the agent opens ON that app —
    // the Recurring tab's "Open harness" behaviour. The fleet row lists the agent's apps (null when
    // its machine runs a build that does not report them): a listed app shows its name, an app the
    // agent does not have shows dashed red (the agent still opens; the dashboard says the app is missing).
    public const string EmbedScript = """
(function(){
  if (window.__vizEmbed) return; window.__vizEmbed = true;
  var top = window.parent; if (!top || top === window) return;
  var agents = null, cards = null, timer = null, extra = [], extraCards = [], listeners = [];
  function norm(s){ return String(s == null ? '' : s).trim().toLowerCase(); }
  function refOf(el){ return String(el.getAttribute('card') || el.getAttribute('id') || '').trim().replace(/^#/, '').toLowerCase(); }
  function esc(s){ return String(s == null ? '' : s); }
  function text(parent, cls, s){ var e = document.createElement('span'); e.className = cls; e.textContent = esc(s); parent.appendChild(e); return e; }
  function appOf(a, want){
    var w = norm(want); if (!w) return null;
    if (!a || !Array.isArray(a.apps)) return { id: String(want).trim(), name: String(want).trim(), state: 'unlisted' };
    var hit = null, i;
    for (i = 0; i < a.apps.length && !hit; i++) if (norm(a.apps[i].id) === w) hit = a.apps[i];
    for (i = 0; i < a.apps.length && !hit; i++) if (norm(a.apps[i].name) === w) hit = a.apps[i];
    return hit ? { id: hit.id, name: hit.name || hit.id, state: 'ok' } : { id: String(want).trim(), name: String(want).trim(), state: 'missing' };
  }
  function scan(){
    var hs = [], cs = [];
    document.querySelectorAll('repo-agent[handle]').forEach(function(el){ var h = norm(el.getAttribute('handle')); if (h && hs.indexOf(h) < 0) hs.push(h); });
    document.querySelectorAll('board-card').forEach(function(el){ var r = refOf(el); if (r && cs.indexOf(r) < 0) cs.push(r); });
    extra.forEach(function(h){ if (hs.indexOf(h) < 0) hs.push(h); }); extraCards.forEach(function(r){ if (cs.indexOf(r) < 0) cs.push(r); });
    try { top.postMessage({ type: 'viz:resolve', handles: hs, cards: cs }, '*'); } catch (e) {}
    render();
  }
  function btnOf(el, cls, onOpen){
    var b = el.querySelector(':scope > button.' + cls);
    if (!b) {
      el.textContent = '';
      b = document.createElement('button'); b.type = 'button'; b.className = cls; el.appendChild(b);
      onOpen(b);
    }
    return b;
  }
  function paintAgent(el){
    var raw = String(el.getAttribute('handle') || '').trim(), h = norm(raw);
    var b = btnOf(el, 'viz-agent', function(b){
      b.addEventListener('dblclick', function(ev){ ev.preventDefault(); var row = agents && agents[norm(el.getAttribute('handle'))]; var app = String(el.getAttribute('app') || '').trim(); if (row) try { top.postMessage({ type: 'viz:open-agent', handle: row.handle, app: app || null }, '*'); } catch (e) {} });
      b.addEventListener('click', function(ev){ ev.preventDefault(); });
    });
    var a = agents ? (Object.prototype.hasOwnProperty.call(agents, h) ? agents[h] : null) : undefined;
    var wantApp = String(el.getAttribute('app') || '').trim();
    b.textContent = ''; b.setAttribute('data-handle', raw);
    if (wantApp) b.setAttribute('data-app', wantApp); else { b.removeAttribute('data-app'); b.removeAttribute('data-app-state'); }
    if (a === undefined) { b.setAttribute('data-state', 'pending'); b.title = raw + ' — resolving…'; text(b, 'viz-dot', ''); text(b, 'viz-name', raw); return; }
    if (a === null) { b.setAttribute('data-state', 'dead'); b.title = 'unknown agent: no fleet machine lists "' + raw + '"'; b.style.removeProperty('--tg-machine-h'); b.style.removeProperty('--tg-repo-h'); text(b, 'viz-dot viz-dot--dead', ''); text(b, 'viz-name', '✖ unknown agent'); text(b, 'viz-meta', '· ' + raw); return; }
    var state = a.running ? 'running' : (a.availability === 'busy' ? 'busy' : 'idle');
    b.setAttribute('data-state', state);
    if (a.machineHue != null) b.style.setProperty('--tg-machine-h', String(a.machineHue)); else b.style.removeProperty('--tg-machine-h');
    if (a.repoHue != null) b.style.setProperty('--tg-repo-h', String(a.repoHue)); else b.style.removeProperty('--tg-repo-h');
    var app = appOf(a, wantApp);
    b.title = a.handle + (a.name && a.name !== a.handle ? ' (' + a.name + ')' : '') + ' · ' + (a.branch ? 'on ' + a.branch : 'branch unknown') + ' · ' + (a.running ? 'running' : a.availability || 'unknown')
      + (app ? (app.state === 'missing' ? ' · app "' + app.name + '" is not one of this agent\'s local apps — double-click opens the agent without it' : ' · double-click: open this agent on its app "' + app.name + '"') : ' · double-click: open this agent');
    text(b, 'viz-dot' + (a.running ? ' viz-dot--running' : state === 'busy' ? ' viz-dot--busy' : ''), '');
    if (a.glyph) text(b, 'viz-mark', a.glyph + (a.monogram ? ' ' + a.monogram : ''));
    text(b, 'viz-name', a.name || a.handle);
    text(b, 'viz-meta', '· ' + (a.machine || '?') + ' · ⎇ ' + (a.branch || '?') + ' · ' + (a.running ? 'running' : a.availability || 'unknown'));
    if (app) { b.setAttribute('data-app-state', app.state); var chip = text(b, 'viz-app', (app.state === 'missing' ? '✖ ' : '▣ ') + app.name); chip.setAttribute('data-app-state', app.state); }
  }
  function paintCard(el){
    var r = refOf(el), raw = String(el.getAttribute('card') || el.getAttribute('id') || '').trim();
    var b = btnOf(el, 'viz-card', function(b){
      b.addEventListener('click', function(ev){ ev.preventDefault(); var row = cards && cards[refOf(el)]; if (row) try { top.postMessage({ type: 'viz:open-card', id: row.id }, '*'); } catch (e) {} });
    });
    var c = cards ? (Object.prototype.hasOwnProperty.call(cards, r) ? cards[r] : null) : undefined;
    b.textContent = ''; b.setAttribute('data-card', raw);
    if (c === undefined) { b.setAttribute('data-state', 'pending'); b.title = raw + ' — resolving…'; text(b, 'viz-name', '#' + r); return; }
    if (c === null) { b.setAttribute('data-state', 'dead'); b.title = 'unknown card: the board has no "' + raw + '"'; text(b, 'viz-name', '✖ unknown card'); text(b, 'viz-meta', '· #' + r); return; }
    b.setAttribute('data-state', 'ok'); b.title = c.title + ' · ' + c.column + ' · click: show it on the Kanban';
    text(b, 'viz-col', c.column || c.status || '?'); text(b, 'viz-name', c.title); text(b, 'viz-meta', '· ' + c.ref);
  }
  function render(){
    document.querySelectorAll('repo-agent[handle]').forEach(paintAgent);
    document.querySelectorAll('board-card').forEach(paintCard);
  }
  window.addEventListener('message', function(ev){
    if (ev.source !== top) return;
    var d = ev.data; if (!d || d.type !== 'viz:state') return;
    agents = d.agents || {}; cards = d.cards || {}; render();
    listeners.forEach(function(fn){ try { fn({ agents: agents, cards: cards }); } catch (e) {} });
  });
  function schedule(){ if (timer) return; timer = setTimeout(function(){ timer = null; scan(); }, 50); }
  try {
    new MutationObserver(function(ms){
      for (var i = 0; i < ms.length; i++) { var m = ms[i]; if (m.type === 'attributes' || [].some.call(m.addedNodes, function(n){ return n.nodeType === 1 && (n.matches('repo-agent,board-card') || n.querySelector('repo-agent,board-card')); })) { schedule(); return; } }
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['handle', 'card', 'id', 'app'] });
  } catch (e) {}
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
  // The page-side helper for scripted pages (Cytoscape graphs and the like, openspec visualizations-tab D9):
  // graph nodes are canvas, not DOM, so a script asks for handles itself, reads the live rows, and opens.
  window.vizEmbed = {
    rescan: scan,
    watch: function(handles){ (handles || []).forEach(function(h){ h = norm(h); if (h && extra.indexOf(h) < 0) extra.push(h); }); schedule(); },
    watchCards: function(refs){ (refs || []).forEach(function(r){ r = String(r == null ? '' : r).trim().replace(/^#/, '').toLowerCase(); if (r && extraCards.indexOf(r) < 0) extraCards.push(r); }); schedule(); },
    agents: function(){ return agents || {}; },
    cards: function(){ return cards || {}; },
    agent: function(h){ return agents ? (Object.prototype.hasOwnProperty.call(agents, norm(h)) ? agents[norm(h)] : null) : undefined; },
    onState: function(fn){ listeners.push(fn); if (agents) try { fn({ agents: agents, cards: cards }); } catch (e) {} return function(){ listeners = listeners.filter(function(x){ return x !== fn; }); }; },
    openAgent: function(h, app){ var row = agents && agents[norm(h)]; if (!row) return false; app = String(app == null ? '' : app).trim(); try { top.postMessage({ type: 'viz:open-agent', handle: row.handle, app: app || null }, '*'); } catch (e) {} return true; },
    app: function(h, want){ var row = agents ? agents[norm(h)] : null; return row ? appOf(row, want) : null; },
    openCard: function(id){ var r = String(id == null ? '' : id).trim().replace(/^#/, '').toLowerCase(); var row = cards && cards[r]; if (!row) return false; try { top.postMessage({ type: 'viz:open-card', id: row.id }, '*'); } catch (e) {} return true; }
  };
})();
""";
}
