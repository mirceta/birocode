import { useEffect, useState } from 'react';
import { useT } from '../../i18n/LanguageContext';
import { currentStepLabel } from './workingStep';

// A pinned, always-moving "the agent is working" strip (openspec chat-working-indicator).
//
// The thinking dots only show before a turn's first event, and a step's spinner
// scrolls out of view; between events the chat can sit perfectly still for a
// minute and look hung. This bar sits above the composer, outside the scroll
// area, for the whole turn: a sliding shimmer line, a pulsing dot, the label,
// a live elapsed counter, and the step that is running right now.
function formatElapsed(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}:${String(r).padStart(2, '0')}` : `${r}s`;
}

export default function WorkingBar({ steps, startedAt }) {
  const { t } = useT();
  const [start] = useState(() => startedAt || Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const step = currentStepLabel(steps);
  return (
    <div className="working" role="status" aria-live="polite" data-working>
      <div className="working__track" aria-hidden="true"><div className="working__runner" /></div>
      <div className="working__row">
        <span className="working__dot" aria-hidden="true" />
        <span className="working__label">{t('chat.working')}</span>
        <span className="working__elapsed" data-working-elapsed>{formatElapsed(now - start)}</span>
        {step && <span className="working__step" title={step}>{step}</span>}
      </div>
    </div>
  );
}
