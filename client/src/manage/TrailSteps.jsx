import { ago } from '../components/taskgraph/cardSections';
import { stepTone, viaKind } from './auditModel';

// The audit trail of one request (openspec a2a-audit-trail), shown inside a Message log row: every
// step — recorded, decided, sent, answered, passed back — with WHO did it and VIA WHAT WAY: the MCP
// tool on this machine, the Operator's click, the approval switch, a local dock turn, the fleet
// route to another machine, a peer transcript read, a pushed decision. Proof rows come from the
// send audit: a turn really started.

const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
// A step word the dictionary does not know yet is shown as it is, never as its key.
const label = (t, what) => { const k = `au.what.${what}`; const v = t(k); return v === k ? what : v; };

export default function TrailSteps({ steps, now, t }) {
  if (!steps || steps.length === 0) return <div className="rq__dim">{t('au.noSteps')}</div>;
  return (
    <table className="au__steps" data-au-steps>
      <thead>
        <tr><th>{t('au.col.when')}</th><th>{t('au.col.what')}</th><th>{t('au.col.who')}</th><th>{t('au.col.via')}</th><th>{t('au.col.detail')}</th></tr>
      </thead>
      <tbody>
        {steps.map((s, i) => (
          <tr key={`${s.at}:${s.what}:${i}`} className={`au__step${s.proof ? ' au__step--proof' : ''}`} data-au-step={s.what}>
            <td className="au__when" title={new Date(s.at).toLocaleString()}>{clock(s.at)}<span className="rq__dim"> · {ago(now - s.at)}</span></td>
            <td><span className={`au__what au__what--${stepTone(s.what)}`}>{label(t, s.what)}</span></td>
            <td className="au__who">{s.who}</td>
            <td className="au__via"><span className={`au__way au__way--${viaKind(s.via)}`} data-au-way={viaKind(s.via)}>{t(`au.way.${viaKind(s.via)}`)}</span> <span>{s.via}</span></td>
            <td className="au__detail">{s.detail || ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
