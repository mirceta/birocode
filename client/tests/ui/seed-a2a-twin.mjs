// Seeds an isolated twin's data dir for the agent-to-agent scenarios (openspec send-as-written):
// this hub's registry plus a "ghost" repo whose folder does not exist; the arch's scope = the
// registry's managed set plus claude-web-workspace and the ghost, MINUS prg (so one real repo is
// outside the scope); gate open; no conversations. Usage: node seed-a2a-twin.mjs <dataDir>
import { readFileSync, writeFileSync } from 'node:fs';
const [data] = process.argv.slice(2);
const src = process.env.APPDATA + '\\ClaudeWeb\\';
const repos = JSON.parse(readFileSync(src + 'repositories.json', 'utf8'));
const GHOST = 'f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0';
const ws = repos.find((r) => r.Name === 'claude-web-workspace');
repos.push({ ...ws, Id: GHOST, Name: 'ghost-repo', Handle: 'ghost', Path: 'C:\\nonexistent\\ghost-repo', IsSelf: false, LocalApps: [] });
writeFileSync(data + '\\repositories.json', JSON.stringify(repos, null, 2));
const arch = JSON.parse(readFileSync(src + 'arch.json', 'utf8'));
const OUT = (repos.find((r) => r.Handle === 'prg') || {}).Id;
arch.ManagedRepoIds = [...new Set([...(arch.ManagedRepoIds || []), ws.Id, GHOST])].filter((id) => id !== OUT);
arch.Conversations = [];
arch.DrivenQuietSeconds = 30;   // the goal scenario: a goal loop repeats after half a minute of quiet instead of five minutes
writeFileSync(data + '\\arch.json', JSON.stringify(arch, null, 2));
writeFileSync(data + '\\autopilot-gate.json', '{"enabled":true}');
console.log(JSON.stringify({ seeded: true, ghost: GHOST, workspace: ws.Id, outOfScope: OUT, managed: arch.ManagedRepoIds.length }));
