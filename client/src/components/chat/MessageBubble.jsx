import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import GoalRef from '../arch/GoalRef';
import { splitGoalRefs, linkGoalRefsMarkdown, goalOfHref } from '../arch/goalRefs';
import { clock, fullStamp, dayStamp, gapLabel, dayChanged, duration, totalElapsed } from './messageTime';

// Between two consecutive messages (fleet task 1169c526): a day-divider when the calendar day
// changes, and a subtle gap badge ("+14 min") when the quiet stretch is longer than the
// threshold — the Operator's actual problem (how long did a loop run). Quiet on fast
// back-and-forth: renders nothing when neither applies. Drop one before each bubble in a list.
export function MessageGap({ prev = null, cur = null }) {
  const divider = prev != null && cur != null && dayChanged(prev, cur);
  const gap = gapLabel(prev, cur);
  if (!divider && !gap) return null;
  return (
    <>
      {divider && <div className="msg-day" role="separator"><span>{dayStamp(cur)}</span></div>}
      {gap && <div className="msg-gap" role="separator"><span title={`${duration(cur - prev)} of quiet between messages`}>{gap}</span></div>}
    </>
  );
}

// The one first→last total for a transcript (fleet task 1169c526): "⏱ 1 h 23 min" with the
// span on hover — so the length of a goal loop / conversation reads off the screen at a glance.
// Renders nothing until two messages carry a time.
export function ElapsedTotal({ messages, className = '' }) {
  const e = totalElapsed(messages);
  if (!e) return null;
  return (
    <span className={`msg-elapsed${className ? ` ${className}` : ''}`} data-elapsed-ms={e.ms}
      title={`${fullStamp(e.from)} → ${fullStamp(e.to)}`}>
      <span aria-hidden="true">⏱</span> {e.label} total
    </span>
  );
}

// Turn bare URLs in plain text into clickable links that open in a new tab
// (so the user never loses her chat) -- the way they behave in user messages,
// which aren't markdown. Assistant messages get this for free via markdown.
function linkify(text) {
  return text.split(/(https?:\/\/[^\s]+)/g).map((part, i) => {
    if (!/^https?:\/\//.test(part)) return part;
    // Don't swallow trailing sentence punctuation into the link target.
    const url = part.replace(/[.,!?;:)\]]+$/, '');
    const trailing = part.slice(url.length);
    return (
      <span key={i}>
        <a href={url} target="_blank" rel="noreferrer">{url}</a>
        {trailing}
      </span>
    );
  });
}

// Goal references (fleet task 64dcb229): with `goalRefs` (the arch conversations), every "goal <8-hex id>" — the
// finished-goal summary, NEEDS_HUMAN questions, the arch's own replies — renders as a chip that opens that goal in
// the Subagents tab. Plain text is split; markdown gets #goal-<id> links the renderer turns into chips.
function withGoalRefs(text) {
  return splitGoalRefs(text).map((seg, i) => (seg.goal
    ? <span key={`g${i}`}>goal <GoalRef id={seg.goal} opens /></span>
    : <span key={`t${i}`}>{linkify(seg.text)}</span>));
}

// A single chat message. User messages are right-aligned plain text (with bare
// URLs linkified); assistant messages are left-aligned and rendered as markdown
// so headers, lists, bold, code blocks, and links display properly. An
// autopilot-loop send's text is the exact composition the agent received
// (openspec queue-loop-prompt-transparency) — rendered verbatim like any other
// user message, no affordance standing in for hidden text.
// `actor` (openspec: add-arch-agent): who authored a USER message — absent or
// "human" renders plain; "loop" (autopilot send), "arch" (arch-agent send) and
// "wake" (the harness's wake-up in the arch conversation) show a small tag, so
// provenance is visible exactly where a human message would sit.
// A fleet task (openspec: add-fleet-arch-agent) arrives as "arch@<machine>":
// the tag shows the machine, the styling is the arch style (class from the
// part before the "@").
// "request" (openspec repo-agent-requests) is an approved repo-agent request the
// harness relayed into the arch conversation on the Operator's Approve.
// The corner timestamp (fleet task 1169c526): the message's REAL stored time (unix ms), shown
// as local HH:mm in a corner of the bubble, with the full date-time + seconds on hover. `time`
// null (a message kind the transcript stored no time for) renders nothing — never a wrong value.
export default function MessageBubble({ role, text, actor, goalRefs = false, time = null }) {
  const isUser = role === 'user';
  const tag = isUser && actor && actor !== 'human' ? actor : null;
  const kind = tag ? tag.split('@')[0] : null;
  const title = tag === 'wake' ? 'harness (wake-up)' : tag && tag.includes('@') ? `arch agent on ${tag.slice(tag.indexOf('@') + 1)}` : tag;
  return (
    <div className={`msg msg--${isUser ? 'user' : 'assistant'}${kind ? ` msg--actor-${kind}` : ''}`}>
      <div className="msg__bubble">
        {tag && <span className={`msg__actor msg__actor--${kind}`} title={`sent by the ${title}`}>{tag}</span>}
        {isUser ? (
          <span className="msg__text">{goalRefs ? withGoalRefs(text) : linkify(text)}</span>
        ) : (
          <div className="msg__markdown">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                // Render links in a new tab so the user never loses her chat.
                a: ({ node, ...props }) => {
                  const g = goalRefs ? goalOfHref(props.href) : null;
                  if (g) return <span>goal <GoalRef id={g} opens /></span>;
                  return <a {...props} target="_blank" rel="noreferrer" />;
                },
              }}
            >
              {goalRefs ? linkGoalRefsMarkdown(text) : text}
            </ReactMarkdown>
          </div>
        )}
        {time != null && <time className="msg__time" dateTime={new Date(time).toISOString()} data-full={fullStamp(time)} aria-label={fullStamp(time)} title={fullStamp(time)}>{clock(time)}</time>}
      </div>
    </div>
  );
}
