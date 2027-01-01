// The Unsent prompts tab (openspec unsent-prompts): the pure parts — who a prompt can go to, how the list is
// narrowed by a word, how a prompt is wrapped, and which prompts count as sent.

/** Every repo agent of the fleet as one flat list, this machine's first: { key, sourceId ('self' here), repoId,
 *  name, machine, availability, label }. */
export function agentOptions(fleet) {
  const out = [];
  for (const m of fleet?.machines || []) {
    const sourceId = m.self ? 'self' : m.sourceId;
    if (!sourceId) continue;
    for (const a of m.agents || []) {
      if (!a?.repoId) continue;
      const name = a.name || a.handle || String(a.repoId).slice(0, 8);
      out.push({ key: `${sourceId}|${a.repoId}`, sourceId, repoId: a.repoId, name, machine: m.machine || '', self: !!m.self, availability: a.availability || '', branch: a.branch || '', label: `${name} @ ${m.machine || 'this machine'}` });
    }
  }
  return out.sort((x, y) => (x.self === y.self ? 0 : x.self ? -1 : 1) || x.machine.localeCompare(y.machine) || x.name.localeCompare(y.name));
}

/** The agents whose name, machine or branch contains every word typed (case-insensitive). No words: all of them. */
export function filterAgents(options, words) {
  const ws = String(words || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!ws.length) return options || [];
  return (options || []).filter((o) => { const hay = `${o.name} ${o.machine} ${o.branch}`.toLowerCase(); return ws.every((w) => hay.includes(w)); });
}

/** The wrappers always on offer; the Operator's own prompt presets (the Prompts tab) are listed after them. */
export const BUILT_IN_WRAPS = [
  { id: 'none', label: 'As it is (no wrapper)', text: '' },
  { id: 'branch', label: 'New feature branch first', text: 'Before you start: commit or stash nothing of mine, go back to the main branch, pull it, and open a NEW feature branch for the work below. Work only on that branch. Then do this:\n\n{prompt}' },
  { id: 'stay', label: 'Stay on the current branch', text: 'Stay on the branch you are on; do not switch or create branches. Do this:\n\n{prompt}' },
  { id: 'plan', label: 'Plan first, build after my OK', text: 'Do not build yet. Read what is needed and tell me your plan for the work below, then wait for my go-ahead:\n\n{prompt}' },
];

/** The prompt inside its wrapper: `{prompt}` in the wrapper is replaced; a wrapper without it is put in front. */
export function wrapPrompt(wrapText, prompt) {
  const p = String(prompt || '').trim();
  const w = String(wrapText || '').trim();
  if (!w) return p;
  return w.includes('{prompt}') ? w.split('{prompt}').join(p) : `${w}\n\n${p}`;
}

/** What is sent: the wrapped prompt, and — when asked — what the prompt needs, as a note for the agent. */
export function composeMessage({ text, needs, wrapText, withNeeds }) {
  const body = wrapPrompt(wrapText, text);
  const n = String(needs || '').trim();
  return withNeeds && n ? `${body}\n\nWhat this needs (my note to myself when I wrote it down):\n${n}` : body;
}

export const isSent = (n) => Array.isArray(n?.sends) && n.sends.length > 0;
export const lastSend = (n) => (isSent(n) ? n.sends[n.sends.length - 1] : null);

/** Unsent first (highest priority, then newest), and the history by its last send, newest first. */
export function splitPrompts(notes, query) {
  const q = String(query || '').toLowerCase().trim();
  const hit = (n) => !q || `${n.text} ${n.needs || ''} ${n.project || ''}`.toLowerCase().includes(q);
  const all = (notes || []).filter(hit);
  const unsent = all.filter((n) => !isSent(n)).sort((a, b) => (b.priority || 0) - (a.priority || 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
  const sent = all.filter(isSent).sort((a, b) => lastSend(b).at - lastSend(a).at);
  return { unsent, sent };
}
