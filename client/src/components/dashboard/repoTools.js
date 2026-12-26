// The Tools tab's view model of a repository's own tools (openspec repo-agent-tools): what a
// tool runs, its state word, the group summary. Pure — no DOM, no fetch — so it is node-tested.
export const FILE = 'repo-tools.json';

/** One line saying what the tool does when called. */
export function describeRun(tool) {
  if (!tool) return '';
  if (tool.kind === 'command') return [tool.command, ...(tool.args || [])].filter(Boolean).join(' ') + (tool.cwd ? `  (in ${tool.cwd})` : '');
  if (tool.kind === 'http') return `${tool.method || 'GET'} http://127.0.0.1:<${tool.app}>${tool.path || ''}`;
  if (tool.kind === 'mcp') return tool.server?.url ? `MCP server ${tool.server.name} → ${tool.server.url}` : `MCP server ${tool.server?.name || ''} ← ${[tool.server?.command, ...(tool.server?.args || [])].filter(Boolean).join(' ')}`;
  return '';
}

/** The badge for a tool: invalid > awaiting approval > new / changed > ok. */
export function stateBadge(tool) {
  if (!tool) return null;
  if (tool.problem) return { word: 'INVALID', tone: 'bad' };
  if (!tool.callable) return { word: 'AWAITING APPROVAL', tone: 'warn' };
  if (tool.state === 'new') return { word: 'NEW', tone: 'new' };
  if (tool.state === 'changed') return { word: 'CHANGED', tone: 'warn' };
  return null;
}

/** Counts for the group head. */
export function summarize(repoTools) {
  const tools = repoTools?.tools || [];
  const valid = tools.filter((t) => !t.problem);
  return {
    total: tools.length,
    valid: valid.length,
    invalid: tools.length - valid.length,
    callable: valid.filter((t) => t.callable).length,
    pending: valid.filter((t) => t.state !== 'acknowledged').length,
    exists: !!repoTools?.exists,
    problem: repoTools?.problem || null,
  };
}

/** The env map as "NAME ← $HARNESS_VAR" words (never a value from the harness). */
export function envWords(env) {
  return Object.entries(env || {}).map(([k, v]) => (String(v).startsWith('$') ? `${k} ← ${v}` : `${k} = (literal)`));
}
