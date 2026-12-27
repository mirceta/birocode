// Two-level navigation: the groups on top, each group's tabs below. Loaded last so it owns the
// clicks. The address carries the open tab (#t-edges), so a reload or a shared link lands on it.
(function () {
  const GROUPS = [
    ['now', 'Where we stand', 'The goal, the scenarios run for real, what can go wrong, and the fix', ['t-goal', 't-cases', 't-edges', 't-after']],
    ['ours', 'Our system', 'How agents talk here today, and where it hurts', ['t-problem', 't-anti']],
    ['research', 'Research', 'How Anthropic and others do it', ['t-agent', 't-talk', 't-proto', 't-use', 't-src']],
    ['plan', 'The plan', 'From first proposals to what is built', ['t-prop', 't-crit', 't-final']],
  ];
  const tabsNav = document.querySelector('#tabs'); if (!tabsNav) return;
  const btn = (id) => tabsNav.querySelector(`button[data-tab="${id}"]`);
  const groupOf = (id) => GROUPS.find((g) => g[3].includes(id));
  const last = {};                                    // the tab last open in each group

  const groupsNav = document.createElement('nav');
  groupsNav.id = 'groups';
  groupsNav.innerHTML = GROUPS.map((g) => `<button type="button" data-group="${g[0]}"><b>${g[1]}</b><span>${g[2]}</span></button>`).join('');
  tabsNav.parentNode.insertBefore(groupsNav, tabsNav);
  // Order the tab buttons by group, so a group's tabs sit together in the declared order.
  GROUPS.forEach((g) => g[3].forEach((id) => { const b = btn(id); if (b) { b.dataset.group = g[0]; tabsNav.appendChild(b); } }));

  function open(id, push) {
    const g = groupOf(id); if (!g || !btn(id)) return;
    last[g[0]] = id;
    groupsNav.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.group === g[0]));
    tabsNav.querySelectorAll('button').forEach((x) => { x.hidden = x.dataset.group !== g[0]; x.classList.toggle('on', x.dataset.tab === id); });
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x.id === id));
    if (push && location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
    window.scrollTo(0, 0);
  }
  tabsNav.querySelectorAll('button').forEach((b) => { b.onclick = () => open(b.dataset.tab, true); });
  groupsNav.querySelectorAll('button').forEach((b) => { b.onclick = () => { const g = GROUPS.find((x) => x[0] === b.dataset.group); open(last[g[0]] || g[3][0], true); }; });
  window.addEventListener('hashchange', () => open(location.hash.slice(1), false));
  open(groupOf(location.hash.slice(1)) ? location.hash.slice(1) : 't-goal', false);
})();
