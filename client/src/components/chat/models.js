// The model catalogue behind the chat's model picker (openspec codex-account-and-models,
// editable-model-list): two engine families. Picking a model implies its engine — a
// `gpt-*` model runs the repo agent on Codex, a `claude-*` model on Claude — and the picker
// keeps the repo's persisted Engine in step (see ChatContext.changeModel).
//
// Since openspec editable-model-list the LIVE list is the harness's persisted catalogue
// (GET/PUT /api/settings/models, read through modelCatalogStore and edited in the dropdown's
// "Manage models…" dialog). What is here is (a) the SEED — what a fresh harness starts with,
// identical to the server's ModelCatalogService.Seed — used as the fallback until the
// catalogue has loaded, and (b) pure helpers that take a catalogue argument (defaulting to
// the seed) so they stay node-testable without React. Pure, no React.

export const CLAUDE = 'claude';
export const CODEX = 'codex';
export const OTHER = 'other';

/** The default on a fresh harness: Fable 5.1 (the brief adding Fable 5.2 kept the default). */
export const SEED_DEFAULT_ID = 'claude-fable-5-1';

/** Newest first per family. Verified against the installed CLI (2.1.332, 2026-11-30): the
 * Claude 5.5 family and Fable 5.2 all answer. gpt-6-astra is the Codex CLI's own default and
 * a FALLBACK only — the codex models an account may run vary by plan, so the picker merges
 * the account's real list (GET /api/codex-usage → models) in live. */
export const SEED_MODELS = [
  { id: 'claude-fable-5-2', label: 'Fable 5.2', provider: CLAUDE, notes: 'Mythos-class, newest' },
  { id: 'claude-fable-5-1', label: 'Fable 5.1', provider: CLAUDE, notes: null },
  { id: 'claude-fable-5', label: 'Fable 5', provider: CLAUDE, notes: null },
  { id: 'claude-opus-5-5', label: 'Opus 5.5', provider: CLAUDE, notes: null },
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', provider: CLAUDE, notes: null },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5', provider: CLAUDE, notes: null },
  { id: 'claude-opus-4-8', label: 'Opus 4.8', provider: CLAUDE, notes: null },
  { id: 'claude-opus-4-7', label: 'Opus 4.7', provider: CLAUDE, notes: null },
  { id: 'claude-opus-4-6', label: 'Opus 4.6', provider: CLAUDE, notes: null },
  { id: 'claude-sonnet-4-6', label: 'Sonnet 4.6', provider: CLAUDE, notes: null },
  { id: 'claude-haiku-4-5-20251001', label: 'Haiku 4.5', provider: CLAUDE, notes: null },
  { id: 'gpt-6-astra', label: 'GPT-6 Astra', provider: CODEX, notes: "the Codex CLI's default; the account's real list is merged in live" },
];

/** The catalogue shape everywhere: { models: [{ id, label, provider, notes }], defaultId }. */
export const STATIC_CATALOG = Object.freeze({ models: SEED_MODELS, defaultId: SEED_DEFAULT_ID });

const GROUP_LABEL = { [CLAUDE]: 'model.group.claude', [CODEX]: 'model.group.codex', [OTHER]: 'model.group.other' };

/** The catalogue as optgroups: claude, codex, (other — only when something is in it). */
export function groupsOf(catalog = STATIC_CATALOG) {
  const models = (catalog?.models || []).map((m) => ({ ...m, provider: m.provider || providerOf(m.id) || OTHER }));
  const by = (p) => models.filter((m) => m.provider === p).map(({ id, label }) => ({ id, label: label || id }));
  const out = [
    { provider: CLAUDE, labelKey: GROUP_LABEL[CLAUDE], models: by(CLAUDE) },
    { provider: CODEX, labelKey: GROUP_LABEL[CODEX], models: by(CODEX) },
  ];
  const other = by(OTHER);
  if (other.length > 0) out.push({ provider: OTHER, labelKey: GROUP_LABEL[OTHER], models: other });
  return out;
}

/** The static groups (the seed) — kept for callers and tests that predate the live catalogue. */
export const MODEL_GROUPS = groupsOf(STATIC_CATALOG);

const allOf = (catalog) => (catalog?.models || SEED_MODELS).map((m) => ({ ...m, provider: m.provider || providerOf(m.id) || OTHER }));

/** Every seed model with its engine (static). */
export const ALL_MODELS = allOf(STATIC_CATALOG);

// Prettify a model slug for display: a catalogued id keeps its label; gpt-6-astra →
// "GPT-6 Astra", gpt-5.4-mini → "GPT-5.4 mini". Unknown shapes pass through title-cased.
export function prettyModel(id, catalog = STATIC_CATALOG) {
  const known = allOf(catalog).find((m) => m.id === id) || ALL_MODELS.find((m) => m.id === id);
  if (known && known.label) return known.label;
  const s = String(id || '');
  if (!s) return id;
  return s
    .split('-')
    .map((p) => (/^gpt$/i.test(p) ? 'GPT' : /^o\d/i.test(p) ? p : /^[a-z]/.test(p) ? p.charAt(0).toUpperCase() + p.slice(1) : p))
    .join(' ');
}

// The codex group's models for the picker: the catalogue's codex entries first (the
// account's real ids among them keep their place), then the rest of the account's list;
// the catalogue alone when the probe is unavailable.
export function codexModels(available, catalog = STATIC_CATALOG) {
  const own = groupsOf(catalog).find((g) => g.provider === CODEX).models;
  if (!Array.isArray(available) || available.length === 0) return own;
  const ids = [...new Set([...own.map((m) => m.id).filter((id) => available.includes(id)), ...available])];
  return ids.map((id) => ({ id, label: prettyModel(id, catalog) }));
}

// Which engine a model id belongs to. Mirrors AgentProviders.ProviderOfModel on the
// server: claude-* → claude; gpt-*, codex*, o3*, o4* → codex; unknown → null.
export function providerOf(modelId) {
  const m = String(modelId || '').trim().toLowerCase();
  if (!m) return null;
  if (m.startsWith('claude')) return CLAUDE;
  if (m.startsWith('gpt-') || m.startsWith('codex') || m === 'o3' || m.startsWith('o3-') || m === 'o4' || m.startsWith('o4-')) return CODEX;
  return null;
}

// The family's default: for Claude the catalogue's default when it is a Claude id, else the
// first Claude model; for Codex the first Codex model (the CLI's own default in the seed).
export function defaultModelFor(provider, catalog = STATIC_CATALOG) {
  const engine = provider === CODEX ? CODEX : CLAUDE;
  const groups = groupsOf(catalog);
  const g = groups.find((x) => x.provider === engine);
  const def = catalog?.defaultId;
  if (engine === CLAUDE && def && providerOf(def) === CLAUDE) return def;
  if (g && g.models.length > 0) return g.models[0].id;
  // An emptied family: fall back to the seed's.
  return MODEL_GROUPS.find((x) => x.provider === engine).models[0].id;
}

// The model the composer actually sends for a repo: the stored choice when it is of
// the repo's engine family (or of no known family), else that engine's default. So a
// codex repo never receives a Claude id the user picked for another project, and vice
// versa — the server also drops a mismatched model, this keeps the picker honest.
export function effectiveModelFor(storedModel, repoProvider, catalog = STATIC_CATALOG) {
  const family = providerOf(storedModel);
  const engine = repoProvider === CODEX ? CODEX : CLAUDE;
  if (!family || family === engine) return storedModel || defaultModelFor(engine, catalog);
  return defaultModelFor(engine, catalog);
}

// ---- free-text model ids (fleet task 28278f6c, openspec model-free-text) -------------
// A brand-new model release must be usable WITHOUT a harness change and a fleet
// redeploy: the picker's "Custom model id…" entry takes any id of a sane shape, the
// server already passes an unknown-family id through to the CLI as-is
// (AgentProviders.ModelBelongsTo), and the CLI's own rejection comes back as the
// turn's visible error. These helpers are pure; the component persists the list.

/** Only the SHAPE is validated — the provider is the judge of the id itself:
 * non-empty, no whitespace, printable ASCII. */
export function isValidModelId(id) {
  const s = String(id ?? '').trim();
  return s.length > 0 && !/\s/.test(s) && /^[\x21-\x7e]+$/.test(s);
}

/** The "recently used" custom ids, newest first, deduped, capped — ids already in
 * the catalogue are not remembered twice. */
export function rememberCustomModel(list, id, max = 6, catalog = STATIC_CATALOG) {
  if (!isValidModelId(id)) return Array.isArray(list) ? list : [];
  const clean = String(id).trim();
  if (allOf(catalog).some((m) => m.id === clean)) return Array.isArray(list) ? list : [];
  const rest = (Array.isArray(list) ? list : []).filter((x) => x !== clean && isValidModelId(x));
  return [clean, ...rest].slice(0, Math.max(1, max));
}

// ---- the editable catalogue (openspec editable-model-list) ---------------------------
// The dialog edits a draft and saves the WHOLE list; these mirror the server's
// ModelCatalogService.Normalize so the draft shows what will be kept before the PUT.

/** Trim, derive the provider, label = id when blank, drop blanks; an error string for a bad
 * id / a duplicate; the default kept inside the list (first Claude model, then first). */
export function normalizeCatalog(raw) {
  const models = [];
  const seen = new Set();
  for (const m of raw?.models || []) {
    if (!m) continue;
    const id = String(m.id ?? '').trim();
    if (!id) continue;
    if (!isValidModelId(id)) return { error: `"${id}" is not a model id: one word, no spaces`, models: null, defaultId: null };
    if (seen.has(id)) return { error: `"${id}" is listed twice`, models: null, defaultId: null };
    seen.add(id);
    const given = String(m.provider || '').trim().toLowerCase();
    const provider = given === CLAUDE || given === CODEX || given === OTHER ? given : (providerOf(id) || OTHER);
    const label = String(m.label ?? '').trim() || id;
    const notes = String(m.notes ?? '').trim() || null;
    models.push({ id, label, provider, notes });
  }
  if (models.length === 0) return { error: 'the list cannot be empty — keep at least one model', models: null, defaultId: null };
  let defaultId = String(raw?.defaultId ?? '').trim();
  if (!defaultId || !seen.has(defaultId)) defaultId = (models.find((m) => m.provider === CLAUDE) || models[0]).id;
  return { error: null, models, defaultId };
}

/** Move one entry (the dialog's ▲ / ▼): a new array, bounds-safe. */
export function moveEntry(list, from, to) {
  const a = Array.isArray(list) ? [...list] : [];
  if (from < 0 || from >= a.length || to < 0 || to >= a.length || from === to) return a;
  const [m] = a.splice(from, 1);
  a.splice(to, 0, m);
  return a;
}
