// The example repo tool of this repository (openspec repo-agent-tools, docs/repo-tools-convention.md):
// lists the in-flight OpenSpec changes with their task progress. Declared in repo-tools.json as
// `openspec_changes`; the harness runs it with the checkout as working directory and the agent's
// `filter` argument as argv[2] (an empty string when the agent passed none).
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.env.CLAUDE_WEB_REPO || process.cwd();
const filter = (process.argv[2] || '').trim().toLowerCase();
const dir = join(root, 'openspec', 'changes');
if (!existsSync(dir)) { console.log(JSON.stringify({ changes: [], note: 'no openspec/changes folder' })); process.exit(0); }

const changes = [];
for (const id of readdirSync(dir).sort()) {
  if (id === 'archive' || !statSync(join(dir, id)).isDirectory()) continue;
  if (filter && !id.toLowerCase().includes(filter)) continue;
  const tasksFile = join(dir, id, 'tasks.md');
  let done = 0, total = 0;
  if (existsSync(tasksFile)) {
    for (const line of readFileSync(tasksFile, 'utf8').split('\n')) {
      if (/^\s*- \[[xX]\]/.test(line)) { done++; total++; } else if (/^\s*- \[ \]/.test(line)) total++;
    }
  }
  const proposal = join(dir, id, 'proposal.md');
  const title = existsSync(proposal) ? (readFileSync(proposal, 'utf8').split('\n').find((l) => l.startsWith('# ')) || '').replace(/^#\s*/, '') : '';
  changes.push({ id, title, tasksDone: done, tasksTotal: total, complete: total > 0 && done === total });
}
console.log(JSON.stringify({ count: changes.length, filter: filter || null, changes }, null, 1));
