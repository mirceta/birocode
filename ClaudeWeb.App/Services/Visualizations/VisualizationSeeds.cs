namespace ClaudeWeb.Services.Visualizations;

/// <summary>The demo visualization written when the store is first created (openspec
/// visualizations-tab, D7): the Bironext local effort — three machine lanes, who orchestrates
/// whom, and the three board cards. Its handles are the hub's; on a harness whose fleet does
/// not list them the buttons render dead, which is the honest state and shows the author what
/// a wrong handle looks like.</summary>
public static class VisualizationSeeds
{
    public const string DemoTitle = "Bironext local effort — machines, agents, cards";

    public const string DemoContent = """
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Bironext local effort</title>
<style>
  :root { color-scheme: light dark; --bd: #c9c2b6; --mut: #6b6b66; --acc: #c96442; --card: rgba(255,255,255,.55); }
  @media (prefers-color-scheme: dark) { :root { --bd: #3a3f4a; --mut: #a9b0bb; --acc: #e08a6a; --card: rgba(255,255,255,.04); } }
  body { margin: 0; padding: 18px 22px 28px; font: 14px/1.5 system-ui, -apple-system, Segoe UI, sans-serif; }
  h1 { margin: 0 0 2px; font-size: 20px; } .sub { color: var(--mut); margin: 0 0 16px; }
  .lanes { display: grid; grid-template-columns: repeat(3, minmax(220px, 1fr)); gap: 14px; }
  .lane { border: 1px solid var(--bd); border-radius: 12px; padding: 12px 14px; background: var(--card); }
  .lane h2 { margin: 0; font-size: 15px; } .lane .role { color: var(--mut); font-size: 12px; margin: 0 0 10px; }
  .lane .role b { color: var(--acc); }
  .agents { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
  .flows { margin: 18px 0 6px; } .flows h3 { margin: 0 0 6px; font-size: 13px; color: var(--mut); text-transform: uppercase; letter-spacing: .05em; }
  svg text { font: 12px system-ui, sans-serif; fill: currentColor; } svg .lbl { fill: var(--mut); font-size: 11px; }
  svg line, svg path { stroke: var(--acc); stroke-width: 2; fill: none; }
  .cards { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
  .note { color: var(--mut); font-size: 12px; margin-top: 16px; }
</style>
</head>
<body>
<h1>Bironext local effort</h1>
<p class="sub">Three machines, one goal: a locally installed Bironext. Buttons are live — double-click one to open that agent.</p>

<div class="lanes">
  <section class="lane">
    <h2>DESKTOP-POAPPP3</h2>
    <p class="role">hub · <b>development</b></p>
    <div class="agents">
      <repo-agent handle="DESKTOP-POAPPP3/web-flow-autodev#2"></repo-agent>
      <repo-agent handle="DESKTOP-POAPPP3/prgcopies"></repo-agent>
      <repo-agent handle="DESKTOP-POAPPP3/agent-vm-spawn"></repo-agent>
    </div>
  </section>
  <section class="lane">
    <h2>laptop_pisarna</h2>
    <p class="role"><b>idle second seat</b> · same three agents, ready to take a leg</p>
    <div class="agents">
      <repo-agent handle="laptop_pisarna/web-flow-autodev"></repo-agent>
      <repo-agent handle="laptop_pisarna/prg"></repo-agent>
      <repo-agent handle="laptop_pisarna/agent-vm-spawn"></repo-agent>
    </div>
  </section>
  <section class="lane">
    <h2>fotrsqlbirokrat</h2>
    <p class="role"><b>deployment target</b> · where the local Bironext ends up</p>
    <div class="agents">
      <repo-agent handle="fotrsqlbirokrat/web-flow-autodev"></repo-agent>
      <repo-agent handle="fotrsqlbirokrat/prg"></repo-agent>
      <repo-agent handle="fotrsqlbirokrat/agent-vm-spawn"></repo-agent>
    </div>
  </section>
</div>

<div class="flows">
  <h3>Who drives whom</h3>
  <svg viewBox="0 0 720 110" width="100%" height="110" role="img" aria-label="web-flow-autodev orchestrates prg; agent-vm-spawn runs the VM install tests">
    <defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" style="fill:var(--acc);stroke:none"/></marker></defs>
    <rect x="8" y="14" width="190" height="30" rx="8" style="fill:none;stroke:var(--bd)"/><text x="103" y="34" text-anchor="middle">web-flow-autodev</text>
    <rect x="520" y="14" width="190" height="30" rx="8" style="fill:none;stroke:var(--bd)"/><text x="615" y="34" text-anchor="middle">prg</text>
    <line x1="200" y1="29" x2="516" y2="29" marker-end="url(#arr)"/>
    <text class="lbl" x="358" y="22" text-anchor="middle">orchestrates (installer, deploy, verify)</text>
    <rect x="8" y="66" width="190" height="30" rx="8" style="fill:none;stroke:var(--bd)"/><text x="103" y="86" text-anchor="middle">agent-vm-spawn</text>
    <rect x="520" y="66" width="190" height="30" rx="8" style="fill:none;stroke:var(--bd)"/><text x="615" y="86" text-anchor="middle">fresh Windows VM</text>
    <line x1="200" y1="81" x2="516" y2="81" marker-end="url(#arr)"/>
    <text class="lbl" x="358" y="74" text-anchor="middle">runs the VM install tests</text>
  </svg>
</div>

<div class="flows">
  <h3>Board cards</h3>
  <div class="cards">
    <board-card card="f743bdac"></board-card>
    <board-card card="4202fce6"></board-card>
    <board-card card="8e3ff4e1"></board-card>
  </div>
</div>

<p class="note">Authored by the arch with <code>write_visualization</code>. A dashed red button means no machine in this fleet lists that handle.</p>
</body>
</html>
""";
}
