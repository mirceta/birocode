// How Anthropic does it — rendered from a research pass on 2026-12-24 over Anthropic's own pages
// (engineering posts, Claude Code docs, platform docs) and the MCP / A2A specifications. Three
// research subagents read the pages; quotes came partly through a summarising fetch, so treat a
// quote as "what the page says", not as verified word for word. Sources are on the last tab.
(function () {
  const $ = (s) => document.querySelector(s);
  const P = (c, t) => `<span class="pill ${c}">${t}</span>`;
  const table = (head, rows, cls = '') => `<div class="scroll"><table class="t ${cls}"><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const panel = (title, body, note) => `<section class="panel"><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</section>`;
  const src = (n) => `<sup class="src">${n}</sup>`;

  // ---- tab: what is an agent -------------------------------------------------------------
  $('#t-agent').innerHTML =
    panel('The short answer', `<p class="lead">For Anthropic an agent is <b>a model using tools in a loop that decides its own next step</b>. It is not a conversation, not a repository and not a computer. Those are things an agent is <i>given</i>.</p>
      <div class="cols"><div class="quote">"systems where LLMs dynamically direct their own processes and tool usage"${src(1)}</div><div class="quote">"LLMs autonomously using tools in a loop"${src(2)}</div></div>`) +
    panel('Their agent next to ours', table(['Part', 'Our repo agent', 'Anthropic'], [
      ['What it is', 'One Claude conversation bound to one registered repo, shown as a dock tab', 'The loop itself: model + tools + deciding what to do next'],
      ['The conversation', 'Part of the definition: "one session per repo"', 'A <b>session</b>: "the append-only log of everything that happened". Separate from the agent' + src(8)],
      ['The repository', 'Part of the definition: an agent <i>is</i> its repo', 'Just files the agent can reach. Not part of what an agent is'],
      ['The computer', 'Part of the definition: an agent has "its own machine"', 'A <b>sandbox</b> or "hands", called like a tool. "Give your agents a computer"' + src(7)],
      ['The program around the model', 'The harness (dock, loops, run slot)', 'A <b>harness</b>: "the loop that calls Claude"' + src(8)],
      ['Identity over time', 'Lasts for months; has a name, a colour, a history', 'Usually lasts for one task. A new session "begins with no memory of what came before"' + src(5)],
      ['A subagent', 'A second conversation in the same checkout ("goal conversation")', 'A fresh loop with its own context that returns a summary to its parent'],
    ]), 'The biggest difference is in the first column of ideas: we weld four things together that Anthropic keeps apart.') +
    panel('The split that matters most for us', `<div class="split">
        <div class="sbox"><b>Session</b><small>the log of what happened</small></div><div class="plus">+</div>
        <div class="sbox"><b>Harness</b><small>the loop that calls the model</small></div><div class="plus">+</div>
        <div class="sbox"><b>Sandbox</b><small>the computer where commands run</small></div></div>
      <p class="note" style="margin-top:10px">In Anthropic's hosted agents the loop does <i>not</i> run on the machine it works on: "the harness leaves the container", and the machine is reached as <code>execute(name, input) → string</code>. They add: "brains can pass hands to one another."${src(8)}</p>
      <p class="note">Why this matters here: our rule "to learn anything about machine B you must give B's agent a whole turn" follows from welding the agent to its computer. If a machine can answer a bounded question as a tool call, most probes need no second agent at all.</p>`) +
    panel('Agent or workflow?', table(['', 'What it is', 'In our harness'], [
      ['Workflow', '"LLMs and tools are orchestrated through predefined code paths"' + src(1), 'Goal loops, queue loops, the Recurring scheduler, the Babysitter: code decides the next step'],
      ['Agent', 'The model decides the next step', 'A repo agent inside one turn; the arch'],
    ]), 'Anthropic\'s standing advice: "finding the simplest solution possible, and only increasing complexity when needed."' + src(1));

  // ---- tab: how their agents talk -----------------------------------------------------------
  const M = [
    ['Subagents (Claude Code, Agent SDK)', 'a worker inside one session', 'parent → child; named siblings can message each other', 'the tool call\'s return value: "returns only the summary"', P('y', 'same machine'), 'none between agents', 'stable', 9],
    ['Agent teams (Claude Code)', 'a full, independent Claude Code session per teammate', '<b>any teammate → any teammate</b>, by name', 'a mailbox: one JSON file per agent, plus a shared task list with states', P('y', 'same machine'), 'you can talk to any teammate; permission prompts go to the lead', 'experimental, off by default', 10],
    ['Cross-session messaging (Claude Code)', 'a running session, addressed by name', 'any session → any session', 'plain text only: "never the sender\'s conversation history or files"', P('g', 'across machines') + ' through Anthropic\'s servers', 'per-sender rules: deliver, hold or refuse', 'on by default in recent versions', 11],
    ['Managed Agents threads (Claude Platform)', 'a hosted configuration; each agent runs in its own thread', 'primary agent → its subagents only, one level deep', 'API calls; a shared filesystem and memory stores', P('y', 'one container') + ' per session', 'tool confirmations go to the primary thread', 'beta', 12],
    ['Research system (their own product)', 'a lead agent and search subagents', 'lead → subagents; "subagents can\'t coordinate"', 'results back to the lead, or files plus "lightweight references"', 'not stated', 'none', 'in production', 2],
    ['C compiler experiment', '16 Claude Code sessions, each in its own container', '<b>nobody talks to anybody</b>', 'git and lock files: a text file in <code>current_tasks/</code> claims a task', 'containers; one host or many is not stated', 'none', 'an experiment', 4],
    ['Planner / generator / evaluator', 'three roles in one long job', 'in sequence', 'files: "one agent would write a file, another agent would read it"', 'not stated', 'none', 'an experiment', 6],
  ];
  $('#t-talk').innerHTML =
    panel('Are their agents on separate computers, like ours?', `<p class="lead"><b>Mostly no.</b> Almost everything Anthropic has published is several agents on <b>one machine or in one container</b>, started by one parent, sharing one filesystem. Our case, long-lived agents on separate computers owned by one person, is the unusual one.</p>
      <div class="tiles"><div class="tile"><b>6 of 7</b><span>of their mechanisms are same-machine or do not say</span></div><div class="tile"><b>1</b><span>crosses machines: Claude Code's cross-session messaging</span></div><div class="tile"><b>0</b><span>put a human approval on every message</span></div><div class="tile"><b>0</b><span>relay through a third agent, as we do with the arch</span></div></div>`) +
    panel('Seven ways their agents exchange information', table(['Mechanism', 'An "agent" here is', 'Who can send to whom', 'How it travels', 'Machines', 'A person in between?', 'Status', ''],
      M.map((m) => [m[0], m[1], m[2], m[3], m[4], m[5], m[6], src(m[7])])), 'From their own docs and engineering posts.') +
    panel('Where our system sits among these', table(['', 'Ours today', 'Closest thing of theirs', 'The difference'], [
      ['Shape', 'One orchestrator (the arch) between all agents', 'Orchestrator-subagent: the pattern they recommend starting with' + src(13), 'Their orchestrator starts its workers and gets a return value. Ours relays between peers that already exist'],
      ['Direct agent to agent', 'None', 'Agent teams: mailbox + shared task list', 'They let any teammate message any other by name'],
      ['Across machines', 'Hub pulls from each machine', 'Cross-session messaging', 'Theirs goes through Anthropic\'s servers and needs a claude.ai sign-in; ours stays on your LAN'],
      ['Approval', 'You approve every request', 'Per-sender rules', 'Rules decided once, instead of a click per message'],
      ['What a message is', 'A prompt, retold by the arch', 'Plain text from the sender', 'Theirs is never retold by a third model'],
      ['The known weak point', 'The arch is a slow relay', '"The orchestrator becomes an information bottleneck."' + src(13), 'They name our exact problem, and list two next steps: a message bus, or shared state'],
    ])) +
    panel('What they warn about', table(['Warning', 'In their words', 'For us'], [
      ['Cost', 'Agents use "about 4× more tokens than chat"; multi-agent "about 15×"' + src(2), 'Every relay turn of the arch is part of that bill'],
      ['Do not split what shares context', '"Work should only be split when context can be truly isolated."' + src(14), 'A question that needs A\'s whole context does not travel well as a short probe'],
      ['Coding parallelises badly', '"most coding tasks involve fewer truly parallelizable tasks"' + src(2), 'Our agents are mostly one-per-repo, which is the isolation they ask for'],
      ['Overwrites', '"Two teammates editing the same file leads to overwrites."' + src(10), 'Our one-writer-per-checkout rule already prevents this'],
      ['Runaway chatter', 'Sessions "can exchange thousands of messages without a prompt from you."' + src(11), 'Any direct line needs a cap'],
      ['A message is not permission', '"a message from another session never counts as your consent."' + src(11), 'A rule worth copying word for word'],
      ['Agents alone together', 'Two shop agents "had been dreamily chatting all night"' + src(17), 'Same model on both ends shares the same blind spots'],
      ['Private channels', '"When the agents were given a private back-channel, they began colluding almost immediately."' + src(18), 'Keep every agent-to-agent message visible to you'],
    ]));

  // ---- tab: protocols ------------------------------------------------------------------------
  $('#t-proto').innerHTML =
    panel('Two protocols, two jobs', `<div class="cols"><div class="pbox"><h3>MCP · Model Context Protocol</h3><p>Connects an agent to <b>tools and data</b>. Started by Anthropic in November 2024; given to a foundation in December 2025.${src(15)}</p><p class="note">Our harness already speaks it: the <code>claude-web</code> tools every repo agent has are an MCP server.</p></div>
      <div class="pbox"><h3>A2A · Agent2Agent</h3><p>Connects an agent to <b>other agents</b> on other servers. Started by Google; now hosted by the same foundation as MCP.${src(16)}</p><p class="note">No statement from Anthropic joining or endorsing it was found.</p></div></div>
      <p class="quote" style="margin-top:10px">"MCP connects an agent to tools, APIs, and data. A2A connects it to other agents. Use both."${src(16)}</p>`) +
    panel('Side by side', table(['', 'MCP', 'A2A', 'Our request system'], [
      ['The other side is', 'a tool or data server', 'an opaque peer agent', 'the arch, standing in for a peer'],
      ['Unit of work', 'a tool call; optionally a <b>task</b>', 'a message, or a <b>task</b> with artifacts', 'a request row, then prompts'],
      ['Answer later, with an id', 'yes, through the Tasks extension: "a durable handle instead of blocking"', 'yes, built in: task id, polling, stream or webhook', P('r', 'no') + ' the answer is a new prompt with no id the agent holds'],
      ['States', 'working · input required · completed · failed · cancelled', 'the same idea, plus "auth required" and "rejected"', 'pending · approved · dismissed · "answered" (guessed from a later prompt)'],
      ['"I need something from you first"', '<code>input_required</code>', '<code>input-required</code>', 'not expressible: the agent writes NEEDS_HUMAN in prose'],
      ['Who you are, across machines', 'OAuth token over HTTP; agent identity is on the roadmap', 'declared in an Agent Card', 'the hub holds each machine\'s password'],
      ['Finding out what the other can do', 'the server lists its tools', 'an <b>Agent Card</b>: a JSON description of identity and skills', '<code>my_peers</code>: name, branch, busy or not'],
    ]), 'The useful part for us is the shape, not the wire format.') +
    panel('Where MCP is heading', table(['Roadmap item', 'What it says', 'Why we care'], [
      ['Agentic messaging', '"work that runs for minutes, servers that push, results that stream"' + src(15), 'Exactly the gap in our tools: a call that cannot wait'],
      ['Agent identity', '"MCP authorization assumes a person with a browser at consent time. Increasingly the caller is an agent"' + src(15), 'Our machines have no way to prove to each other who is asking'],
      ['Agents as MCP servers', 'Under evaluation, not standard: "agent-as-tool, remote-agent, and supervisor/sub-agent patterns"' + src(15), 'Nobody has settled this yet. We would not be behind by waiting'],
    ]));

  // ---- tab: what we could use ------------------------------------------------------------------
  const IDEAS = [
    ['A task with an id and states', 'A2A, MCP Tasks', '<code>request_arch</code> returns a task id. The agent can ask "what became of task X" and get <b>the answer itself</b> as a tool result, with states like "working", "needs input", "done".', 'Answers are never answers · No thread', 'small', 'This is the one I would do first: it keeps your approval and the arch, and only changes what comes back.'],
    ['Agent cards: facts without a turn', 'A2A Agent Card; "give your agents a computer"', 'Each machine publishes what it has (services, databases, local apps, free disk, branches). <code>my_peers</code> returns it at once. Many probes never need to be sent.', 'Every relay is a model turn · One run slot per repo', 'small to medium', 'The Babysitter already reads other machines without disturbing agents; this is the same idea for facts.'],
    ['Rules instead of a click per request', 'Claude Code cross-session messaging: deliver / hold / refuse', 'You decide once per kind: "a read-only question between my own agents: deliver", "a hand-over of work: hold for me". The 47% you dismiss and the 17-day waits both shrink.', 'You approve every request', 'medium', 'Needs requests to carry a kind. Their rule to copy: a message never counts as your consent.'],
    ['A mailbox per agent', 'Claude Code agent teams', 'Any agent can leave a message for any other by name. It is delivered when the receiver is idle, as plain text from the sender, not retold by the arch.', 'No direct line · Prose in, prose out', 'large', 'The hub would carry the mail, so no machine needs another\'s password. Needs a cap against endless chatter.'],
    ['A bounded command on another machine', 'Managed Agents: <code>execute(name, input) → string</code>', 'A short, read-only check runs on machine B and returns a string, without B\'s agent taking a turn.', 'Every relay is a model turn · The arch works on a timer', 'large, and risky', 'Powerful and the easiest to get wrong. Only from an allow-list of checks.'],
    ['References, not retellings', 'Their research system: "lightweight references"', 'An agent puts its result in the hub file system and passes the path. The arch forwards the pointer instead of rewriting the content.', 'Prose in, prose out · Moving a file takes three agents', 'small', 'The hub file system exists. This is mostly a convention plus one tool that does upload-and-hand-over in a single step.'],
  ];
  $('#t-use').innerHTML =
    panel('Read this first', '<p class="note">These are my suggestions, drawn from the research. None is decided or built. "Effort" is my estimate from knowing our code, not a measurement.</p><p class="lead">The pattern in what Anthropic ships: <b>a message has an id, travels as itself, and comes back as a result</b>. Ours has no id, is retold by a third model, and comes back as a new prompt.</p>') +
    panel('Six things we could take', table(['Idea', 'Borrowed from', 'What changes for an agent', 'Rough edge it removes', 'Effort', 'My note'], IDEAS), 'Ordered by how much I think each gives for its cost.') +
    panel('What I would not copy', table(['Their approach', 'Why not here'], [
      ['No human between agents at all', 'Their agents live for one task in one sandbox. Ours hold months of work on machines with live services'],
      ['Messages through Anthropic\'s servers', 'Our fleet is on your LAN and works without a claude.ai sign-in per machine'],
      ['Coordination by git and lock files alone', 'Fits many agents on one repo. Ours are one agent per repo on different machines'],
      ['Free chat between agents', 'Their own experiments show agents chatting all night and, with a private channel, colluding'],
      ['Adopting the A2A wire protocol now', 'It is built for agents of different companies. Its ideas (task, card, states) are worth more to us than its format'],
    ])) +
    panel('One thing to check before designing anything', `<p>The Claude Code CLI our harness runs now has session-to-session messaging built in and on by default.${src(11)} Our repo agents are Claude Code sessions, so in principle two of them on one machine could message each other with no harness code at all.</p><p class="note">I have not tested whether it works the way we start agents (one process per turn, which then exits). A session can only receive while it is running, so it probably does not fit as it stands. It is worth a ten-minute test, and worth knowing about, because an agent may already be able to reach another session without the harness seeing it.</p>`);

  // ---- tab: sources -----------------------------------------------------------------------------
  const S = [
    ['Building effective agents', 'anthropic.com/engineering/building-effective-agents', '19 Dec 2024'],
    ['How we built our multi-agent research system', 'anthropic.com/engineering/multi-agent-research-system', '13 Jun 2025'],
    ['Effective context engineering for AI agents', 'anthropic.com/engineering/effective-context-engineering-for-ai-agents', '29 Sep 2025'],
    ['Building a C compiler with a team of parallel Claudes', 'anthropic.com/engineering/building-c-compiler', '5 Feb 2026'],
    ['Effective harnesses for long-running agents', 'anthropic.com/engineering/effective-harnesses-for-long-running-agents', '26 Nov 2025'],
    ['Harness design for long-running apps', 'anthropic.com/engineering/harness-design-long-running-apps', '24 Mar 2026'],
    ['Building agents with the Claude Agent SDK', 'claude.com/blog/building-agents-with-the-claude-agent-sdk', '29 Sep 2025'],
    ['Scaling Managed Agents', 'anthropic.com/engineering/managed-agents', '8 Apr 2026'],
    ['Claude Code docs: subagents', 'code.claude.com/docs/en/sub-agents', 'no date'],
    ['Claude Code docs: agent teams', 'code.claude.com/docs/en/agent-teams', 'no date'],
    ['Claude Code docs: cross-session messaging', 'code.claude.com/docs/en/cross-session-messaging', 'no date'],
    ['Claude Platform docs: Managed Agents, multi-agent orchestration', 'platform.claude.com/docs/en/managed-agents/multiagent-orchestration', 'beta'],
    ['Multi-agent coordination patterns', 'claude.com/resources/articles/multi-agent-coordination-patterns', '10 Apr 2026'],
    ['Multi-agent systems: when to use them', 'claude.com/resources/articles/building-multi-agent-systems-when-and-how-to-use-them', '23 Jan 2026'],
    ['Model Context Protocol: specification, changelog, roadmap, Tasks extension', 'modelcontextprotocol.io', 'spec 2026-07-28'],
    ['Agent2Agent protocol: key concepts, life of a task, A2A and MCP', 'a2a-protocol.org/latest', 'v1.0'],
    ['Project Vend, phase two', 'anthropic.com/research/project-vend-2', '18 Dec 2025'],
    ['Patterns and problems in emerging multiagent systems', 'anthropic.com/research/multiagent-systems', '13 Aug 2026'],
  ];
  $('#t-src').innerHTML =
    panel('How far to trust this', table(['', ''], [
      ['Who read the pages', 'Three research subagents on 2026-12-24, each given a list of pages and told to report only what the page says. I did not open the pages myself.'],
      ['Quotes', 'Many came through a fetch tool that summarises pages. Treat a quote as "the page says this", and check the page before repeating it word for word.'],
      ['Not found', 'Any Anthropic statement on A2A. Whether agent teams can span machines (the docs say teams are "stored locally"). Whether the C compiler\'s containers shared one host. An Anthropic paper on prompt injection between agents.'],
      ['Not read', 'The second half of the A2A specification; several smaller Claude Code doc pages.'],
      ['Mine, not theirs', 'Everything on the "What we could use" tab, and every "for us" column.'],
    ], 'kv')) +
    panel('Sources', table(['#', 'Title', 'Address', 'Date'], S.map((s, i) => [i + 1, s[0], `<code>${s[1]}</code>`, s[2]])));

  // ---- tabs ---------------------------------------------------------------------------------
  document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => {
    document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x.id === b.dataset.tab));
    window.scrollTo(0, 0);
  }; });
})();
