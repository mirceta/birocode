// The step the working bar names (openspec chat-working-indicator): the newest tool step if it is
// still running (name + summary); '' when the newest tool step is finished (the agent is thinking or
// writing) or there are no steps. Pure, so it unit-tests under `node --test`.
export function currentStepLabel(steps) {
  if (!steps || steps.length === 0) return '';
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i];
    if (s.kind === 'thinking') continue;
    if (s.status === 'running') return s.summary ? `${s.name} ${s.summary}` : s.name || '';
    break;
  }
  return '';
}
