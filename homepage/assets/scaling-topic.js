// Topic — "Past 5 agents" — the Operator's claude.ai conversation on agent
// hierarchies ("graph engineering", 2026-12-16), mapped onto this harness.
//
// Four interactive pieces:
//   (1) a SPAN-OF-CONTROL diagram (SVG) with three modes — by hand, hierarchy,
//       unattended — showing where the human's attention slots go;
//   (2) the quoted numbers (second-hand: as reported in that conversation);
//   (3) the FLEET GRID — 10 machines x 10 repo agents: capacity, not a target;
//   (4) the RECOMMENDATION -> WHAT WE HAVE -> GAP table; click a row for detail.
//
// Build-less and self-contained: vanilla JS + the shared tokens, plus the ge-*
// block in styles.css.

(function () {
  var H = window.ClaudeWebHome;
  var NS = 'http://www.w3.org/2000/svg';

  function svg(tag, attrs, text) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }

  // ---- (1) span of control ----------------------------------------------------
  var MODES = [
    {
      id: 'hand', label: 'By hand', sub: 'where you are at 5–6',
      slots: 5,
      note: 'You hold every task’s context and write every instruction: you are doing the ' +
        'lead agent’s job yourself. Five conversations is the ceiling, the same as a manager ' +
        'with five direct reports. It felt unsustainable because it is management work done ' +
        'without a hierarchy.',
    },
    {
      id: 'tree', label: 'Hierarchy', sub: '1–2 leads, wide below',
      slots: 2,
      note: 'You talk to one or two lead agents; each splits the goal, hands pieces to workers, ' +
        'and checks what comes back. Agents can take far more reports than a person, so the tree ' +
        'is shallow and wide, not deep. The risk: a slightly wrong brief is multiplied across ' +
        'every worker, so each layer needs its own check.',
    },
    {
      id: 'auto', label: 'Unattended', sub: 'jobs outside your slots',
      slots: 0.5,
      note: 'Recurring jobs with a clear trigger and an easy-to-check result: regression runs, ' +
        'failure triage, dependency updates, docs sync. They cost attention only when they hand ' +
        'you something to approve — ideally a report or PR you can decide on in two minutes.',
    },
  ];

  function drawSpan(host, mode) {
    host.innerHTML = '';
    var s = svg('svg', { viewBox: '0 0 760 300', class: 'ge-svg', role: 'img' });
    function node(x, y, label, cls, w) {
      w = w || 84;
      s.appendChild(svg('rect', { x: x - w / 2, y: y - 17, width: w, height: 34, rx: 9, class: 'ge-node ' + cls }));
      s.appendChild(svg('text', { x: x, y: y + 4, class: 'ge-nodelabel', 'text-anchor': 'middle' }, label));
    }
    function link(x1, y1, x2, y2, cls) {
      s.appendChild(svg('line', { x1: x1, y1: y1 + 17, x2: x2, y2: y2 - 17, class: 'ge-link ' + (cls || '') }));
    }
    var i, x;
    if (mode.id === 'hand') {
      for (i = 0; i < 5; i++) { x = 110 + i * 135; link(380, 50, x, 190, 'is-hot'); node(x, 190, 'agent ' + (i + 1), 'is-worker'); }
      node(380, 50, 'you', 'is-you');
      s.appendChild(svg('text', { x: 380, y: 262, class: 'ge-cap', 'text-anchor': 'middle' }, '5 conversations = 5 attention slots, all yours'));
    } else if (mode.id === 'tree') {
      var leads = [220, 540];
      leads.forEach(function (lx, li) {
        link(380, 40, lx, 125, 'is-hot');
        for (i = 0; i < 5; i++) { x = lx - 120 + i * 60; link(lx, 125, x, 215); node(x, 215, 'w', 'is-worker', 44); }
        node(lx, 125, 'lead ' + (li + 1), 'is-lead');
      });
      node(380, 40, 'you', 'is-you');
      s.appendChild(svg('text', { x: 380, y: 270, class: 'ge-cap', 'text-anchor': 'middle' }, '2 conversations, 10 workers — the fan-out happens below you'));
    } else {
      node(140, 60, 'you', 'is-you');
      var jobs = ['regression run', 'failure triage', 'deps update', 'docs sync'];
      jobs.forEach(function (j, ji) {
        var jx = 330 + (ji % 2) * 230, jy = 70 + Math.floor(ji / 2) * 90;
        node(jx, jy, '⟳ ' + j, 'is-job', 170);
      });
      s.appendChild(svg('path', { d: 'M 245 205 C 200 205 150 150 142 80', class: 'ge-link is-dash', fill: 'none' }));
      node(330, 220, 'report / PR', 'is-lead', 130);
      s.appendChild(svg('text', { x: 500, y: 270, class: 'ge-cap', 'text-anchor': 'middle' }, 'runs on a trigger; reaches you only as one decision'));
    }
    host.appendChild(s);
  }

  // ---- (2) quoted numbers -------------------------------------------------------
  var NUMBERS = [
    ['69%', 'have a single agent in their workflow', 'Stack Overflow survey, April 2026'],
    ['~5', 'median agents per team, among teams already using agents', 'Temporal report'],
    ['43,000', 'agents running at once vs about 5,300 staff, October 2026', 'Anthropic Institute report, 15 Dec'],
    ['1% → 72%', 'of agents sitting in teams of 10+, March to October', 'same report'],
    ['~⅓', 'of agent output tokens spent checking other agents’ work', 'same report'],
    ['10×', 'workweeks needed to read one workweek of agent output (May)', 'same report'],
  ];

  // ---- (4) recommendation -> have -> gap ---------------------------------------
  var ROWS = [
    {
      rec: 'A manager agent you talk to', have: 'Arch Agent + goals', state: 'have',
      gap: 'One arch for everything',
      detail: 'The Arch Agent takes your intent and sends tasks to repo agents across the fleet; it has no ' +
        'file or shell access itself. Goals give it a plan with steps. Gap: there is one arch, and all ' +
        'cross-repo talk passes through it — the coordinator-as-bottleneck the conversation warns about.',
    },
    {
      rec: 'Owners that spawn short-lived workers', have: 'Goal conversations, #2 agents', state: 'part',
      gap: 'Workers share one checkout',
      detail: 'A repo agent can open a goal conversation of its own in the same checkout, and some repos have a ' +
        'second agent. Gap: they share a working tree, so two workers cannot write the same files in parallel. ' +
        'Separate worktrees or branches plus one merge gate would lift that.',
    },
    {
      rec: 'A shared place to coordinate', have: 'Kanban legs, hub memory, hub files', state: 'part',
      gap: 'Memory is hub-only',
      detail: 'Cards carry one leg per agent; the hub memory store and hub file system are shared stores. Gap: ' +
        'memory lives on the hub machine (replication is a noted follow-up), and each machine’s copy of a repo ' +
        'agent keeps its own conversation history — ten partial memories of the same repo.',
    },
    {
      rec: 'Checking built into each layer', have: 'Proof of delivery, verified merges', state: 'part',
      gap: 'Checks delivery, not correctness',
      detail: 'A send counts as “sent” only with proof the message landed (honest delivery), and a card is done only ' +
        'when every leg’s PR is merged. Gap: nothing checks that the work is right. That still falls to you.',
    },
    {
      rec: 'Unattended recurring jobs', have: 'Loops, Recurring, local-app sentry', state: 'part',
      gap: 'No regression agent',
      detail: 'Loops (queue, goal, recipe) drive an agent without you, and the sentry restarts local apps. Gap: no ' +
        'job that runs the expensive end-to-end tests on merge or nightly, confirms a failure by rerunning, ' +
        'bisects, and files a report. Per the conversation it should be read-only on code: report, not repair.',
    },
    {
      rec: 'Escalation rules, not constant supervision', have: 'Agent requests need approval', state: 'gap',
      gap: 'You are the only merge gate',
      detail: 'Requests up to the arch wait for your approval, which is right. But every PR also waits for you: ' +
        'branch protection needs one approving review and you are the only reviewer. This is the review ' +
        'ceiling, and it binds before agent count does.',
    },
    {
      rec: 'Long work survives without you', have: 'Detached runs, final deploys', state: 'gap',
      gap: 'A deploy cuts running turns',
      detail: 'Run sessions survive a phone disconnect. Gap: a hub deploy force-stops the harness with no check or ' +
        'wait for running turns and no resume afterwards, so a long unattended turn on the hub machine is lost.',
    },
  ];
  var STATE = { have: ['have', 'in place'], part: ['part', 'partly'], gap: ['gap', 'gap'] };

  function mount(root) {
    root.classList.add('ge');

    var thesis = H.el('div', 'ls-thesis');
    thesis.innerHTML = '<span class="ls-thesis__mark">“</span>' +
      'The work of a software engineer has become building their own company of agents. ' +
      'I can’t manage more than five — so those five must manage more, or work must run without me.' +
      '<div class="ls-thesis__src">the Operator, claude.ai conversation, 16 Dec 2026 · three levers: ' +
      '<b>hierarchy</b>, <b>unattended jobs</b>, <b>lower attention cost per agent</b></div>';
    root.appendChild(thesis);

    // ----- span of control -----
    root.appendChild(H.el('h3', 'ut-h', 'Where your attention goes'));
    var seg = H.el('div', 'ge-seg');
    var stage = H.el('div', 'ge-stage');
    var meter = H.el('div', 'ge-meter');
    var note = H.el('p', 'ge-note');
    var btns = {};
    function pick(m) {
      MODES.forEach(function (x) { btns[x.id].classList.toggle('is-active', x.id === m.id); });
      drawSpan(stage, m);
      meter.innerHTML = '';
      meter.appendChild(H.el('span', 'ge-meter__label', 'attention slots used'));
      for (var i = 0; i < 5; i++) {
        var fill = Math.max(0, Math.min(1, m.slots - i));
        var pip = H.el('span', 'ge-pip');
        pip.style.setProperty('--fill', (fill * 100) + '%');
        meter.appendChild(pip);
      }
      meter.appendChild(H.el('span', 'ge-meter__val', m.slots < 1 ? 'a fraction of 1' : m.slots + ' of 5'));
      note.textContent = m.note;
    }
    MODES.forEach(function (m) {
      var b = H.el('button', 'ge-seg__btn');
      b.innerHTML = '<b>' + m.label + '</b><span>' + m.sub + '</span>';
      b.addEventListener('click', function () { pick(m); });
      btns[m.id] = b;
      seg.appendChild(b);
    });
    root.appendChild(seg);
    root.appendChild(stage);
    root.appendChild(meter);
    root.appendChild(note);

    // ----- numbers -----
    root.appendChild(H.el('h3', 'ut-h', 'The numbers quoted in the conversation'));
    var nums = H.el('div', 'ge-nums');
    NUMBERS.forEach(function (n) {
      var c = H.el('div', 'ge-num');
      c.appendChild(H.el('div', 'ge-num__big', n[0]));
      c.appendChild(H.el('div', 'ge-num__what', n[1]));
      c.appendChild(H.el('div', 'ge-num__src', n[2]));
      nums.appendChild(c);
    });
    root.appendChild(nums);
    var caveat = H.el('div', 'ut-note');
    caveat.innerHTML = '<b>Second-hand:</b> these are as the claude.ai assistant reported them from news coverage and ' +
      'surveys. They were not re-checked when this page was written.';
    root.appendChild(caveat);

    // ----- fleet grid -----
    root.appendChild(H.el('h3', 'ut-h', 'Your fleet: capacity, not a target'));
    var fleet = H.el('div', 'ge-fleet');
    var grid = H.el('div', 'ge-grid');
    var cells = [];
    for (var i = 0; i < 100; i++) { var c = H.el('span', 'ge-cell'); grid.appendChild(c); cells.push(c); }
    var side = H.el('div', 'ge-fleet__side');
    var readout = H.el('div', 'ge-fleet__readout');
    var slider = H.el('input', 'ge-slider');
    slider.type = 'range'; slider.min = '0'; slider.max = '100'; slider.value = '5';
    var fleetNote = H.el('p', 'ge-note');
    // A fixed scatter order so the lit cells look like "a few agents across machines".
    var order = cells.map(function (_, k) { return (k * 37) % 100; });
    function light() {
      var n = +slider.value;
      cells.forEach(function (c) { c.className = 'ge-cell'; });
      for (var k = 0; k < n; k++) cells[order[k]].classList.add(n <= 6 ? 'is-on' : 'is-over');
      readout.innerHTML = '<b>' + n + '</b> of 100 slots running';
      fleetNote.textContent = n <= 6
        ? 'Your measured range: 3–5 concurrent, 6 at peak. The other slots are a checkout and a config file — idle costs nothing.'
        : n <= 20
          ? 'Past 6 by hand is past your span of control. Reaching here needs a lead agent and automated checks carrying the load.'
          : 'At this scale the limit is review: how much output can be checked before merging, not how many agents can run.';
    }
    slider.addEventListener('input', light);
    side.appendChild(readout);
    side.appendChild(slider);
    side.appendChild(H.el('div', 'ge-fleet__axes', 'each row = one machine · each column = one repo agent'));
    side.appendChild(fleetNote);
    fleet.appendChild(grid);
    fleet.appendChild(side);
    root.appendChild(fleet);
    var copies = H.el('div', 'ut-note');
    copies.innerHTML = '<b>Ten copies per repo means ten owners.</b> Three things then matter: separate branches with one ' +
      'merge gate, repo knowledge committed to the repo itself (not kept per copy), and one integrator that settles disagreements.';
    root.appendChild(copies);

    // ----- mapping table -----
    root.appendChild(H.el('h3', 'ut-h', 'What the conversation recommends vs what this harness has'));
    var wrap = H.el('div', 'ls-tablewrap');
    var table = H.el('table', 'ls-table');
    var thead = H.el('thead'), htr = H.el('tr');
    ['Recommendation', 'In the harness', 'Status', 'Gap'].forEach(function (h) { htr.appendChild(H.el('th', 'ls-th', h)); });
    thead.appendChild(htr); table.appendChild(thead);
    var tbody = H.el('tbody');
    var detail = H.el('div', 'ls-detail');
    var rowEls = [];
    function show(idx) {
      rowEls.forEach(function (r, k) { r.classList.toggle('is-sel', k === idx); });
      var r = ROWS[idx];
      detail.innerHTML = '<div class="ls-detail__head"><span class="ge-chip ge-chip--' + STATE[r.state][0] + '">' +
        STATE[r.state][1] + '</span><span class="ls-detail__name">' + r.rec + '</span></div>' +
        '<p class="ls-detail__blurb">' + r.detail + '</p>';
    }
    ROWS.forEach(function (r, idx) {
      var tr = H.el('tr', 'ls-row');
      tr.appendChild(H.el('td', 'ls-td ls-td--name', r.rec));
      tr.appendChild(H.el('td', 'ls-td', r.have));
      var st = H.el('td', 'ls-td');
      st.appendChild(H.el('span', 'ge-chip ge-chip--' + STATE[r.state][0], STATE[r.state][1]));
      tr.appendChild(st);
      tr.appendChild(H.el('td', 'ls-td', r.gap));
      tr.addEventListener('click', function () { show(idx); });
      tbody.appendChild(tr);
      rowEls.push(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    root.appendChild(wrap);
    root.appendChild(detail);

    // ----- open question -----
    var open = H.el('div', 'ut-note');
    open.innerHTML = '<b>Still open from the conversation:</b> are the ten computers extra capacity, or do they differ ' +
      '(operating system, databases, customer data)? The answer decides whether work is assigned task-first or machine-first.';
    root.appendChild(open);

    pick(MODES[0]);
    light();
    show(5);
  }

  H.register({
    id: 'scaling',
    label: '🏢 Past 5 agents',
    tabDesc: 'hierarchy, unattended work, and our gaps',
    mount: mount,
  });
})();
