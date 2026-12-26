// EDGE CASES — one sub-tab per non-happy path of a job that travels between agents. Each has a
// playable sequence diagram of what happens TODAY (branch feat/send-as-written) and, where it is
// not resolved, a second diagram of what would happen AFTER a named change, with what would have
// to change. Read from the code and from the runs of 25–26 Dec. Nothing under "after" is built.
// Levels: self = resolves by itself · you = by design it asks the Operator once · part = works
// with a named gap · none = not handled · unk = not examined.
// A step is [who, text, kind]: who "A>H" is a message from lane A to lane H, "H" is something that
// happens on lane H. Kinds: ok · wait · bad · you (your action) · fix (the proposed change).
(function () {
  const host = document.querySelector('#t-edges'); if (!host) return;
  const LV = { self: ['Resolves by itself', '#3fb97a'], you: ['Asks you once, by design', '#4da3ff'], part: ['Works, with a gap', '#e0a23a'], none: ['Not handled', '#d9605a'], unk: ['Not examined', '#6b7684'] };
  const EV = { live: 'seen on the real fleet', iso: 'run on the isolated harness', unit: 'unit test only', code: 'read from the code, never exercised' };
  const LANE = { A: 'Asking agent', H: 'Hub', Y: 'You', R: 'Receiving agent', G: 'The agent', C: 'Third agent' };
  const STAGES = [
    ['stop', '0 · The agent itself stops', 'GHY'], ['ask', '1 · Asking', 'AHYR'], ['approve', '2 · Approval', 'AHYR'], ['deliver', '3 · Delivery', 'AHYR'],
    ['recv', '4 · The receiving agent', 'AHYR'], ['back', '5 · The answer back', 'AHYR'], ['ops', '6 · The hub and the machines', 'AHYR'],
  ];
  const ASK = ['A>H', 'request_arch: a task for the receiver', 'ok'], OKY = ['Y>H', 'Send as written', 'you'], SENT = ['H>R', 'the brief, word for word', 'ok'];
  const REPLY = ['R', 'does the work and replies', 'ok'], BACK = ['H>A', 'the reply, as one message', 'ok'];

  // stage, name, level, evidence, today[], end today, change[], after[], end after, size, lanes?
  const C = [
    ['stop', 'Finished, nothing lined up', 'none', 'live',
      [['Y>G', 'you give a job', 'you'], ['G', 'works, replies, stops', 'ok'], ['H', 'Babysitter: "finished, nothing next"', 'wait'], ['Y', 'you notice it hours later', 'bad']],
      'The agent sits idle until you look.',
      ['Give every agent a place to find what is next: its own prompt queue first, then the Kanban card it is on.', 'On a Babysitter pass, "finished" plus a next item means: send it. The drive loop that does this exists; today you have to arm it.', 'No next item: one line in a single "Needs you" list, once.'],
      [['Y>G', 'you give a job', 'you'], ['G', 'works, replies, stops', 'ok'], ['H', 'Babysitter pass: finished, and the queue has a next item', 'fix'], ['H>G', 'the next item', 'fix'], ['G', 'carries on', 'ok']],
      'Keeps going while there is work; tells you once when there is none.', 'medium'],
    ['stop', 'Asked a question nobody reads', 'none', 'live',
      [['G', 'asks "which branch?" and stops', 'wait'], ['H', 'Babysitter: "question"', 'wait'], ['Y', 'you find it when you open that tab', 'bad']],
      'The agent waits for ever.',
      ['One "Needs you" list on the dashboard: the question, the agent, an answer box.', 'Your answer is sent to that agent as written.', 'Optional: a notification on the phone when the list grows.'],
      [['G', 'asks "which branch?" and stops', 'wait'], ['H>Y', 'the question appears in "Needs you"', 'fix'], ['Y>H', 'you type the answer there', 'you'], ['H>G', 'your answer, as written', 'fix'], ['G', 'carries on', 'ok']],
      'Still needs you, but once and in one place.', 'medium'],
    ['stop', 'Stuck mid-turn', 'none', 'live',
      [['G', 'the turn runs; no output for 10 minutes', 'wait'], ['H', 'Babysitter: "stuck"', 'wait'], ['Y>G', 'you stop it by hand and prompt again', 'bad']],
      'Nothing stops or restarts the turn.',
      ['A rule, off by default: stuck for N minutes → stop the turn.', 'Send the last prompt again once, with a line saying it was stopped after N minutes without output.', 'Stuck a second time → "Needs you".'],
      [['G', 'the turn runs; no output for N minutes', 'wait'], ['H>G', 'stops the turn', 'fix'], ['H>G', 'the last prompt again, with why it was stopped', 'fix'], ['G', 'works', 'ok']],
      'One automatic retry; then it is yours.', 'medium'],
    ['stop', 'Hit its loop cap', 'none', 'live',
      [['G', 'reaches turn 40 of 40', 'wait'], ['H', 'Babysitter: "capped"', 'wait'], ['Y>G', 'you arm it again, if you see it', 'bad']],
      'The loop is over; the job may not be.',
      ['"Needs you" shows: capped at 40, what the last turn said, and two buttons: +20 turns · it is done.'],
      [['G', 'reaches turn 40 of 40', 'wait'], ['H>Y', '"Needs you": capped, last step, +20 / done', 'fix'], ['Y>H', 'one click', 'you'], ['H>G', 'continues with 20 more', 'fix']],
      'Needs you, but as one click with the facts in front of you.', 'small'],
    ['stop', 'Turn ended in an error', 'none', 'live',
      [['G', 'the turn fails (overload, network, CLI crash)', 'bad'], ['H', 'Babysitter: "error"', 'wait'], ['Y>G', 'you send the prompt again', 'bad']],
      'No retry, nobody told beyond the tab.',
      ['When the error is of the passing kind (overload, network): send the prompt again once after a pause.', 'Otherwise, or the second time: "Needs you" with the error text.'],
      [['G', 'the turn fails: overloaded', 'bad'], ['H', 'waits two minutes', 'fix'], ['H>G', 'the same prompt again', 'fix'], ['G', 'works', 'ok']],
      'Passing errors heal themselves.', 'small'],
    ['stop', 'Said "done" but it is not', 'none', 'live',
      [['G', 'writes LOOP_DONE', 'ok'], ['H>G', '"verify it yourself"', 'wait'], ['G', 'writes GOAL_VERIFIED — and three FLAG lines', 'bad'], ['H', 'the loop shows "done · verified"', 'bad']],
      'Measured: 21 of 30 verdicts name an unchecked part and still say verified.',
      ['A third ending: "done · with open points" whenever the verdict has FLAG lines or says something was not checked.', 'The open points are shown on the dock and in "Needs you".'],
      [['G', 'writes GOAL_VERIFIED — and three FLAG lines', 'wait'], ['H', 'the loop ends as "done · 3 open points"', 'fix'], ['H>Y', 'the three points, in "Needs you"', 'fix']],
      'You see what "verified" left out, without opening the transcript.', 'small'],

    ['ask', 'Recipient cannot be resolved', 'part', 'iso',
      [['A>H', 'request_arch: a task for "web"', 'ok'], ['H', 'recorded as pending; the name is not checked', 'wait'], OKY, ['H>Y', 'refused: two agents are called "web"', 'bad'], ['A', 'reads "pending"; knows nothing', 'bad']],
      'It stays pending with the reason on the card. The agent is never told.',
      ['Check the recipient when the request is made.', 'Refuse it there, with the handles that match, so the agent fixes it in the same turn.'],
      [['A>H', 'request_arch: a task for "web"', 'ok'], ['H>A', 'refused: "web" is spacex/web or razvoj2016/web — name one', 'fix'], ['A>H', 'the task again, for spacex/web', 'ok'], ['H', 'recorded', 'ok']],
      'The mistake never reaches your list.', 'small'],
    ['ask', 'Recipient outside the hub\'s scope', 'part', 'live',
      [['A>H', 'request_arch: a task for BAZURE2/…', 'ok'], ['H', 'recorded as pending', 'wait'], OKY, ['H>Y', 'refused before deciding: not in this hub\'s scope', 'wait'], ['A', 'not told while it is pending', 'bad']],
      'Your approval is not spent (fixed 26 Dec), but the agent does not learn it asked the wrong one.',
      ['my_peers says, per agent, whether THIS hub may send to it.', 'request_arch refuses a recipient the hub cannot send to and names the ones it can.', 'The card gets a button: add this agent to the scope.'],
      [['A>H', 'request_arch: a task for BAZURE2/…', 'ok'], ['H>A', 'refused: outside this hub\'s scope; in scope are laptop_pisarna, spacex, …', 'fix'], ['A>H', 'the task again, for an agent in scope', 'ok']],
      'The agent goes another way by itself — what you asked for on 26 Dec.', 'small'],
    ['ask', 'One brief for several recipients', 'self', 'unit',
      [['A>H', 'request_arch: the same brief for three agents', 'ok'], ['H', 'three tasks, one group', 'ok'], ['H>Y', 'three cards', 'ok']],
      'Fixed 26 Dec: on the real run three had collapsed into one.'],
    ['ask', 'Too many tasks or too long a brief', 'self', 'unit',
      [['A>H', 'request_arch: six tasks', 'ok'], ['H>A', 'refused: at most 5 — a job with more parts wants a coordinator', 'ok'], ['A>H', 'a plain request asking for a goal conversation', 'ok']],
      'Nothing is recorded; the agent is told what to do instead.'],
    ['ask', 'Agent floods the list', 'self', 'unit',
      [['A>H', 'the 21st pending request', 'wait'], ['H>A', 'refused: 20 are pending for you', 'ok'], ['A>H', 'the same task for the same agent again', 'wait'], ['H>A', '"already pending" — no second card', 'ok']],
      'Your list cannot be flooded by one agent.'],
    ['ask', 'Nobody ever decides', 'none', 'code',
      [ASK, ['H', 'pending', 'wait'], ['Y', 'away', 'wait'], ['A', 'no message, no expiry; "pending" if it looks', 'bad']],
      'A pending request stays pending for ever.',
      ['A pending task older than N hours: one message to the asker — not decided yet, do not wait.', 'After two days it closes as "not decided".', 'With approval off this disappears for agents in scope.'],
      [ASK, ['H', 'pending for 4 hours', 'wait'], ['H>A', '"not decided yet; do not wait for it"', 'fix'], ['A', 'carries on with what does not depend on it', 'ok']],
      'The agent stops waiting; the request does not live for ever.', 'small'],
    ['ask', 'Asker\'s machine runs an older build', 'unk', 'code',
      [['A', 'its request_arch has no "tasks" field', 'wait'], ['A>H', 'a plain request to the arch', 'ok'], ['H', 'goes the arch\'s way, as before', 'ok']],
      'Expected to fall back to the old way. Not tried.',
      ['The fleet update. Nothing to build.'], null, '', 'none'],
    ['ask', 'Asker\'s hub never pulls its request', 'none', 'code',
      [['A', 'the request is recorded on its own machine', 'ok'], ['H', 'does not pull that machine (dark, or the agent is out of scope)', 'bad'], ['A', 'reads "pending" for ever', 'bad']],
      'The agent cannot tell "no hub has seen this" from "not decided yet".',
      ['Each machine notes when a hub last pulled its requests.', 'my_requests says "not seen by any hub for N minutes" — and after N hours tells the agent.'],
      [['A', 'the request is recorded on its own machine', 'ok'], ['H', 'does not pull', 'bad'], ['A', 'my_requests: "not seen by any hub for 30 min"', 'fix'], ['A', 'asks its Operator, or works without it', 'ok']],
      'Silence gets a name.', 'small'],

    ['approve', 'Approved twice, or in two tabs', 'self', 'unit',
      [ASK, OKY, ['H', 'decided — final', 'ok'], ['Y>H', 'a second click, in another tab', 'you'], ['H>Y', '"already approved"', 'ok']],
      'One decision, one delivery.'],
    ['approve', 'Asker withdraws while you click', 'self', 'unit',
      [ASK, ['A>H', 'my_requests: withdraw', 'ok'], OKY, ['H>Y', '"already dismissed" — the withdrawal was first', 'ok']],
      'Whichever comes first wins; the other is told why.'],
    ['approve', 'Approval off: two agents answering each other', 'self', 'iso',
      [ASK, ['H>R', 'delivered by itself (approval off)', 'ok'], ['R>H', 'a task back to the asker', 'wait'], ['H', 'the return leg of an automatic brief: held', 'ok'], ['H>Y', 'card: "two agents replying to each other need you"', 'you']],
      'A two-agent loop stops after one round.'],
    ['approve', 'Approval off: a ring of three or more', 'part', 'code',
      [['A>H', 'a task for B', 'ok'], ['H>R', 'by itself', 'ok'], ['R>H', 'a task for C', 'ok'], ['H>C', 'by itself', 'ok'], ['C>H', 'a task for A', 'wait'], ['H>A', 'by itself — it is not a return leg', 'bad'], ['H', '…until each has sent 6 this hour', 'wait']],
      'Only the cap stops it: bounded, but it burns turns.',
      ['Each brief carries the chain of requests it came from.', 'A brief whose chain already contains its recipient is held for you.', 'So is a chain longer than N.', 'The critique rounds dropped the chain as unneeded while every brief had your click; with approval off it earns its place.'],
      [['A>H', 'a task for B', 'ok'], ['H>R', 'by itself', 'ok'], ['R>H', 'a task for C', 'ok'], ['H>C', 'by itself', 'ok'], ['C>H', 'a task for A', 'wait'], ['H', 'A is already in this chain: held', 'fix'], ['H>Y', 'card: "this would close a ring A → B → C → A"', 'you']],
      'The ring stops at the first repeat.', 'medium', 'AHRC'],
    ['approve', 'Approval off: a brief that asks for something harmful', 'none', 'code',
      [['A>H', 'a task: "delete the old checkout and redeploy"', 'wait'], ['H>R', 'delivered by itself', 'bad'], ['R', 'the envelope says delete and deploy are not authorised — it may do it anyway', 'bad']],
      'The envelope is advice to a model, not a lock.',
      ['No rule on free text can settle this.', 'A real lock: a brief the asker marks read-only goes to the receiver\'s Ask lane, which has no tools that write.', 'A crude net: with approval off, briefs containing deploy / delete / push / merge / pay are held for you.', 'The rest is the receiving machine\'s own guards: the deploy guard, branch protection, what its account may delete.'],
      [['A>H', 'a task: "delete the old checkout and redeploy"', 'wait'], ['H', 'contains "delete" and "deploy": held', 'fix'], ['H>Y', 'card: held because of what it asks', 'you'], ['Y>H', 'you decide', 'you']],
      'The obvious cases come to you; a read-only brief cannot write at all.', 'medium'],
    ['approve', 'Hub restarts between approval and sending', 'you', 'code',
      [OKY, ['H', 'marks "may or may not have arrived", then sends', 'ok'], ['H', 'restarts here', 'bad'], ['H>Y', 'after the restart: needs your OK again', 'you'], ['H>A', 'delivery report', 'ok']],
      'Never sent twice by itself. With approval off it still waits for you.',
      ['The hub asks the receiver "did attempt X arrive?" and carries on by itself.', 'Works with receivers on this build, which remember attempt ids.'],
      [OKY, ['H', 'marks it, sends, restarts', 'bad'], ['H>R', 'after the restart: "did attempt X arrive?"', 'fix'], ['R>H', '"no"', 'fix'], ['H>R', 'the brief', 'ok']],
      'A restart costs seconds, not a click.', 'medium'],

    ['deliver', 'Receiver is busy', 'self', 'iso',
      [ASK, OKY, ['H>R', 'tries: mid-turn', 'wait'], ['H', 'waits; tries again every few seconds', 'wait'], SENT],
      'Delivered without another click. After 30 minutes of waiting the asker is told.'],
    ['deliver', 'Receiver stays busy for half a day', 'you', 'unit',
      [OKY, ['H', 'waits 30 min', 'wait'], ['H>A', 'delivery report: still waiting', 'ok'], ['H', '12 hours', 'wait'], ['H>Y', 'needs your OK again', 'you'], ['H', '12 more hours, nobody acts: expired, not sent', 'ok']],
      'An old approval is not acted on without asking you again.'],
    ['deliver', 'Receiver\'s machine is unreachable', 'part', 'code',
      [OKY, ['H>R', 'no answer: the machine does not respond', 'bad'], ['H', 'failed — and not tried again', 'bad'], ['H>A', 'delivery report', 'ok'], ['Y>H', '"Try again", when you see it', 'you']],
      'A network blip becomes a click for you.',
      ['Unreachable or timed out → keep it waiting and try again after 1, 5 and 15 minutes.', 'Failed only after an hour.', 'Safe, because the attempt id stops a double delivery.'],
      [OKY, ['H>R', 'no answer', 'bad'], ['H', 'waits 1 minute', 'fix'], ['H>R', 'again: no answer', 'bad'], ['H', 'waits 5 minutes', 'fix'], ['H>R', 'the brief', 'ok']],
      'Passing outages heal themselves.', 'small'],
    ['deliver', 'The send went out, the confirmation was lost', 'part', 'iso',
      [OKY, ['H>R', 'the brief (attempt X)', 'ok'], ['R', 'starts its turn', 'ok'], ['H', 'the answer to the send never comes', 'bad'], ['Y>H', '"Try again"', 'you'], ['R>H', '"attempt X already delivered" — no second turn', 'ok']],
      'Safe on this build. A receiver on an older build would run the brief twice; the card says so.',
      ['The fleet update.'], null, '', 'none'],
    ['deliver', 'Receiver\'s machine refuses sends, or its gate is closed', 'you', 'code',
      [OKY, ['H>R', 'refused: that machine does not accept sends', 'bad'], ['H', 'failed, with the reason', 'ok'], ['H>A', 'delivery report', 'ok']],
      'Only that machine\'s operator can open it. The asker knows and can withdraw.'],
    ['deliver', 'You are working in the receiver', 'you', 'unit',
      [ASK, OKY, ['H', 'you typed in that agent\'s chat recently: not sent', 'wait'], ['H>Y', '"Deliver anyway"?', 'you'], ['H>A', 'delivery report', 'ok']],
      'A brief never lands in the middle of your own conversation unasked.'],
    ['deliver', 'Receiver changed branch since approval', 'you', 'unit',
      [OKY, ['H', 'waits: the receiver is busy', 'wait'], ['R', 'switches to another branch', 'wait'], ['H>Y', 'needs your OK again: main → feat/x', 'you']],
      'Checked while the brief waits, not at the instant of sending.'],
    ['deliver', 'Receiver has no conversation that can be resumed', 'part', 'iso',
      [OKY, ['H>R', 'refused: none of its conversations can be resumed', 'bad'], ['H', 'failed, with the reason', 'ok'], ['H>A', 'delivery report', 'ok'], ['Y', 'you open that agent\'s dock and start one', 'bad']],
      'Someone has to open that agent by hand.',
      ['A brief is self-contained: when nothing can be resumed, start a fresh conversation for it.', 'Say so in the log.', 'This reverses a deliberate choice for arch tasks, so it should apply to briefs only.'],
      [OKY, ['H>R', 'no conversation to resume', 'wait'], ['H>R', 'starts a new conversation with the brief', 'fix'], REPLY],
      'An unused agent can still be asked.', 'small'],
    ['deliver', 'Receiver was removed from the machine', 'self', 'code',
      [OKY, ['H>R', 'refused: no such agent', 'bad'], ['H>A', 'delivery report', 'ok'], ['A>H', 'my_requests: withdraw', 'ok']],
      'Fails with the reason; the asker withdraws, or it expires after 12 hours.'],
    ['deliver', 'Turn started, but the proof came late', 'none', 'iso',
      [OKY, ['H>R', 'the brief; the turn starts', 'ok'], ['H', 'the transcript does not show it within 30 s', 'wait'], ['H', '"needs your OK again: may have arrived"', 'bad'], REPLY, ['H', 'never reads that reply', 'bad'], ['A', 'waits for nothing', 'bad']],
      'The work is done and the asker never hears. Silent.',
      ['After the 30 seconds, keep looking for the brief in the transcript on every tick.', 'Found → delivered, and the reply is read as usual.', 'Not found when the turn ends → failed.'],
      [OKY, ['H>R', 'the brief; the turn starts', 'ok'], ['H', 'not seen within 30 s: "checking"', 'wait'], ['H', 'next tick: the brief is in the transcript → delivered', 'fix'], REPLY, BACK],
      'Late proof is still proof.', 'small'],
    ['deliver', 'Several briefs for one receiver', 'self', 'iso',
      [['Y>H', 'two approvals for the same agent', 'you'], ['H>R', 'the first brief', 'ok'], ['H', 'the second waits: mid-turn', 'wait'], ['R', 'finishes', 'ok'], ['H>R', 'the second brief', 'ok']],
      'One at a time, in order.'],
    ['deliver', 'A failed brief left on your list', 'self', 'unit',
      [OKY, ['H', 'failed', 'bad'], ['H>A', 'delivery report: do not wait', 'ok'], ['A>H', 'withdraws it and asks another agent', 'ok'], ['H>Y', 'the card is gone', 'ok']],
      'Added 26 Dec after you hit it. Otherwise it expires 12 hours after the last attempt. Not yet live.'],

    ['recv', 'Receiver does more than the brief allows', 'none', 'code',
      [SENT, ['R', 'the brief said "read-only"', 'ok'], ['R', 'it edits a file anyway', 'bad']],
      'Nothing stops it: it has a shell on its machine. The same is true of an arch task today.',
      ['A brief marked read-only is delivered to the receiver\'s Ask lane, which has no tools that write.', 'Everything else stays with that machine\'s own guards.'],
      [['A>H', 'a task, marked read-only', 'ok'], ['H>R', 'into the Ask lane (cannot write)', 'fix'], ['R', 'reads, answers', 'ok'], BACK],
      'Read-only becomes a fact, not a request.', 'medium'],
    ['recv', 'Receiver\'s turn dies', 'none', 'code',
      [SENT, ['R', 'error, crash, or a deploy on its machine kills the turn', 'bad'], ['H', 'looks for a reply for 24 hours, then stops', 'wait'], ['A', 'is never told there is none', 'bad']],
      'The asker waits for nothing — the delivery failure of 26 Dec, one stage later.',
      ['The receiver is no longer busy and two looks found no reply → mark the request "no reply".', 'One message to the asker: delivered, but the turn ended without a reply.', 'With approval off: send it again once by itself.'],
      [SENT, ['R', 'the turn dies', 'bad'], ['H', 'not busy, no reply, twice: "no reply"', 'fix'], ['H>A', '"delivered, but the turn ended without a reply"', 'fix'], ['A', 'asks again or goes another way', 'ok']],
      'Silence gets a name here too.', 'small'],
    ['recv', 'Receiver replies with a question', 'part', 'code',
      [SENT, ['R', 'replies: "which database do you mean?"', 'wait'], ['H>A', 'that question, as the answer', 'ok'], ['A>H', 'a NEW task with the answer', 'wait'], ['Y>H', 'another click', 'you']],
      'It works, at the price of a new request per round.',
      ['Let the asker reply on the same request (my_requests reply: id).', 'Delivered without a new approval, at most 3 rounds per request.'],
      [SENT, ['R', 'replies with a question', 'wait'], ['H>A', 'the question', 'ok'], ['A>H', 'a reply on the same request', 'fix'], ['H>R', 'delivered, round 2 of 3', 'fix'], REPLY],
      'A clarification is part of the same job.', 'medium'],
    ['recv', 'Receiver works for many hours', 'part', 'code',
      [SENT, ['R', 'works for 30 hours', 'wait'], ['H', 'stops looking after 24', 'bad'], ['R', 'replies', 'ok'], ['A', 'never gets it', 'bad']],
      'Long jobs lose their answer.',
      ['Keep looking for as long as the receiver\'s turn for that brief is running.', 'Stop only when that turn has ended.'],
      [SENT, ['R', 'works for 30 hours', 'wait'], ['H', 'its turn is still running: keeps looking', 'fix'], ['R', 'replies', 'ok'], BACK],
      'The answer comes however long it takes.', 'small'],
    ['recv', 'Someone prompts the receiver before its reply is read', 'none', 'code',
      [SENT, ['R', 'replies to the brief', 'ok'], ['Y>R', 'you ask it something else', 'you'], ['R', 'replies to you', 'ok'], ['H', 'takes the LATEST reply after delivery', 'bad'], ['H>A', 'the reply to YOUR prompt', 'bad']],
      'The asker gets the wrong answer, with no warning.',
      ['The hub already knows where the brief sits in the transcript (message #n at delivery).', 'The answer is the agent\'s text between that message and the next prompt. Nothing later can be mistaken for it.', 'This also removes the dependence on clocks.'],
      [SENT, ['R', 'replies to the brief', 'ok'], ['Y>R', 'you ask it something else', 'you'], ['R', 'replies to you', 'ok'], ['H', 'takes the text right after message #n', 'fix'], ['H>A', 'the reply to the brief', 'ok']],
      'The answer is tied to its brief, not to the clock.', 'medium'],
    ['recv', 'A very long reply', 'self', 'unit',
      [SENT, ['R', 'replies with 9000 characters', 'ok'], ['H', 'keeps the first 4000 and says where the rest is', 'ok'], BACK],
      'Cut with a note that the full reply is in that agent\'s chat.'],
    ['recv', 'Receiver passes the work on', 'self', 'code',
      [SENT, ['R>H', 'its own task for a third agent', 'ok'], ['H', 'a new request, with its own approval or cap', 'ok']],
      'It is simply another request. Nothing links the two in the log.'],

    ['back', 'Asker is busy when the answer is ready', 'self', 'live',
      [REPLY, ['H', 'reads the reply', 'ok'], ['H>A', 'tries: mid-turn', 'wait'], ['A', 'finishes its turn', 'ok'], BACK],
      'Seen on 26 Dec: three answers waited and arrived one after another.'],
    ['back', 'Asker stays busy for 12 hours', 'part', 'unit',
      [REPLY, ['H>A', 'tries for 12 hours: always mid-turn', 'wait'], ['H', 'gives up; the answer stays on the card', 'bad'], ['A', 'finds it only if it reads my_requests', 'wait']],
      'A deadline that makes sense for a brief was copied onto the answer.',
      ['No time limit for answers: an answer is never harmful to deliver late.', 'It waits for as long as the asker exists.'],
      [REPLY, ['H>A', 'mid-turn, for 14 hours', 'wait'], ['H', 'keeps waiting', 'fix'], BACK],
      'An answer always arrives.', 'small'],
    ['back', 'Asker is outside the hub\'s scope', 'part', 'code',
      [REPLY, ['H>A', 'refused: the asker is not in scope', 'bad'], ['H', 'the answer stays on the card and in my_requests', 'wait']],
      'You approved its request, yet the hub may not answer it.',
      ['An answer to an approved request may always go back to its asker, in scope or not.'],
      [REPLY, ['H', 'the asker is out of scope — but this answers a request you approved', 'fix'], BACK],
      'Approval of the question covers the answer.', 'small'],
    ['back', 'You are chatting with the asker when the answer arrives', 'part', 'live',
      [['Y>A', 'you are mid-conversation', 'you'], ['H>A', 'the answer, as a turn you did not start', 'wait'], ['Y>A', 'your next prompt waits for that turn', 'bad']],
      'It interrupts you.',
      ['Hold the answer while you typed in that chat in the last few minutes.', 'Show "an answer is waiting" on the card above the composer, with "show it now".'],
      [['Y>A', 'you are mid-conversation', 'you'], ['H', 'you typed here 1 minute ago: holds the answer', 'fix'], ['H>Y', 'card: "answer waiting — show it now"', 'fix'], ['H>A', 'delivered when you have been quiet for 5 minutes', 'ok']],
      'Your conversation is not cut into.', 'small'],
    ['back', 'Asker is on another machine', 'unk', 'unit',
      [REPLY, ['H', 'reads the reply', 'ok'], ['H>A', 'pushes state and answer to the asker\'s machine; sends the answer through the fleet', 'wait']],
      'Unit-tested. Never run between two real machines in this direction.',
      ['Run it: an agent on razvoj2016 asks an agent on the hub.'], null, '', 'none'],
    ['back', 'Asker withdrew or moved on', 'part', 'code',
      [SENT, ['A', 'decides it no longer needs it', 'wait'], ['A>H', 'withdraw → refused: already delivered', 'wait'], BACK],
      'Harmless, but the answer still arrives as a turn.',
      ['Let the asker mark a delivered request "answer not needed": the answer is stored and not sent.'],
      [SENT, ['A>H', '"answer not needed"', 'fix'], REPLY, ['H', 'stores the answer; does not send it', 'fix']],
      'No turn spent on an answer nobody wants.', 'small'],
    ['back', 'Interim text glued to the reply', 'part', 'live',
      [['R', 'writes "Looking up the three facts." then the answer', 'ok'], ['H', 'joins the parts without a space', 'wait'], ['H>A', '"…build hash.The running harness…"', 'wait']],
      'Seen 25 Dec. Cosmetic; the content is intact.',
      ['Join the parts of a turn with a blank line.'], null, '', 'small'],

    ['ops', 'The hub is down', 'part', 'code',
      [ASK, ['H', 'the hub is off', 'bad'], ['A', 'its request is on its own disk; nothing moves', 'wait'], ['H', 'back: pulls, carries on', 'ok']],
      'Nothing is lost, nothing moves. One machine carries all messages.',
      ['Accept it: one hub is the design, and the watchdog restarts it.', 'What helps: the "not seen by any hub" line in my_requests, so agents know.'], null, '', 'none'],
    ['ops', 'A deploy restarts the hub mid-job', 'part', 'live',
      [['Y>H', 'deploy', 'you'], ['H', 'kills every turn running on the hub', 'bad'], ['H', 'back in 15 s; waiting briefs continue', 'ok'], ['R', 'a receiver killed mid-brief never replies', 'bad']],
      'Killed turns leave loops marked "running".',
      ['The deploy lists the turns it would kill and waits up to N minutes for them.', 'After the restart, a loop marked running whose turn is gone is sent its prompt again once.'],
      [['Y>H', 'deploy', 'you'], ['H>Y', '"2 turns are running; waiting up to 10 min"', 'fix'], ['H', 'they finish; then it restarts', 'fix'], ['H', 'nothing was cut', 'ok']],
      'A deploy stops being a hazard to running work.', 'medium'],
    ['ops', 'The request file cannot be read', 'none', 'code',
      [['H', 'starts; agent-requests.json is damaged', 'bad'], ['H', 'begins with an empty list', 'bad'], ['H', 'writes over the file at the next change', 'bad']],
      'Every request and the switch setting are gone, with one log line.',
      ['Keep the damaged file under another name.', 'Refuse to write until it is restored; show a red banner on the Requests tab.', 'Keep a daily copy.'],
      [['H', 'starts; the file is damaged', 'bad'], ['H', 'keeps it as agent-requests.json.bad', 'fix'], ['H>Y', 'red banner: "requests could not be read — restore yesterday\'s copy?"', 'fix'], ['Y>H', 'one click', 'you']],
      'Rare, and no longer total.', 'small'],
    ['ops', 'Old history', 'part', 'code',
      [['H', 'keeps about 500 decided requests and 1500 audit lines', 'ok'], ['H', 'older ones are dropped', 'wait'], ['Y', 'last month is not in the log', 'bad']],
      'The audit has no long memory.',
      ['Append every message to a file that is never trimmed.', 'The tab reads the newest part; the rest is there when you need it.'], null, '', 'small'],
    ['ops', 'Clocks differ between machines', 'unk', 'code',
      [SENT, ['R', 'its clock runs 20 seconds behind', 'wait'], ['H', 'looks for replies "after delivery, minus 5 seconds"', 'wait'], ['H', 'may miss the reply, or take an earlier one', 'bad']],
      'Not measured on the fleet.',
      ['Stop using time: find the reply by its position after the brief — the same change as "someone prompts the receiver".'], null, '', 'medium'],
    ['ops', 'Two hubs manage the same agent', 'unk', 'code',
      [['H', 'hub one sends a brief', 'ok'], ['H', 'a second hub sends another', 'wait'], ['R', 'gets both — they are different requests', 'wait']],
      'Not examined. The same request cannot arrive twice (attempt id); two hubs with two requests is two briefs.',
      ['Look at it when a second hub exists.'], null, '', 'none'],
    ['ops', 'Agents talk outside the hub', 'none', 'code',
      [['A', 'pushes a branch; writes a note in a shared folder', 'wait'], ['R', 'reads it', 'wait'], ['H', 'sees nothing', 'bad']],
      'By nature: the log shows what the harness carried.',
      ['Not solvable in the harness.', 'What holds today: agents have no credentials for other machines.'], null, '', 'none'],
  ].map((c, i) => ({ id: i, stage: c[0], name: c[1], lv: c[2], ev: c[3], today: c[4], end: c[5], change: c[6] || null, after: c[7] || null, endAfter: c[8] || '', size: c[9] || '', lanes: c[10] || STAGES.find((s) => s[0] === c[0])[2] }));

  const count = (lv, stage) => C.filter((c) => c.lv === lv && (!stage || c.stage === stage)).length;
  const covered = (stage) => count('self', stage) + count('you', stage);
  const KIND = { ok: '#3fb97a', wait: '#e0a23a', bad: '#d9605a', you: '#4da3ff', fix: '#7fe0ad' };

  // The sequence diagram: one column per lane, one row per step.
  const diagram = (lanes, steps, shown) => {
    const n = lanes.length, col = (k) => lanes.indexOf(k);
    const rows = steps.map((s, i) => {
      const on = i < shown ? ' on' : '';
      if (s[0].includes('>')) {
        const [f, t] = s[0].split('>'); const a = col(f), b = col(t), lo = Math.min(a, b), hi = Math.max(a, b), span = hi - lo + 1;
        return `<div class="sq-row${on}" style="grid-template-columns:repeat(${n},1fr)"><div class="sq-msg ${b > a ? 'r' : 'l'}" style="grid-column:${lo + 1}/${hi + 2};margin-inline:calc(100%/${2 * span});--k:${KIND[s[2]]}"><span>${s[1]}</span><i></i></div></div>`;
      }
      return `<div class="sq-row${on}" style="grid-template-columns:repeat(${n},1fr)"><div class="sq-note" style="grid-column:${col(s[0]) + 1};--k:${KIND[s[2]]}">${s[1]}</div></div>`;
    }).join('');
    return `<div class="sq"><div class="sq-head" style="grid-template-columns:repeat(${n},1fr)">${lanes.split('').map((k) => `<div class="sq-lane sq-lane--${k}">${LANE[k]}</div>`).join('')}</div><div class="sq-body">${lanes.split('').map((k, i) => `<i class="sq-line" style="left:${((i + 0.5) / n) * 100}%"></i>`).join('')}${rows}</div></div>`;
  };

  const side = STAGES.map((s) => `<div class="eg-st"><b>${s[1]}</b><span>${covered(s[0])} of ${C.filter((c) => c.stage === s[0]).length}</span></div>${C.filter((c) => c.stage === s[0]).map((c) => `<button type="button" class="eg-it" data-id="${c.id}"><i style="background:${LV[c.lv][1]}"></i>${c.name}</button>`).join('')}`).join('');

  host.innerHTML =
    `<section class="panel eg-top"><div class="eg-sum"><div><div class="pn">Edge cases · ${C.length} charted · 26 December</div><h2>${covered()} of ${C.length} are covered. ${count('none')} are not handled. ${C.filter((c) => c.after).length} have a proposed change you can play.</h2></div>
      <div class="eg-bar"><div class="stack tall">${Object.keys(LV).map((k) => count(k) ? `<div style="width:${(count(k) / C.length) * 100}%;background:${LV[k][1]}" title="${LV[k][0]}">${count(k)}</div>` : '').join('')}</div><div class="bleg">${Object.keys(LV).map((k) => `<span><i style="background:${LV[k][1]}"></i>${LV[k][0]}</span>`).join('')}</div></div></div></section>
     <div class="eg"><aside class="eg-side">${side}</aside><section class="panel eg-main" id="egMain"></section></div>`;

  const main = host.querySelector('#egMain');
  let cur = 0, mode = 'today', shown = 0, timer = null;
  const steps = () => (mode === 'after' ? C[cur].after : C[cur].today);
  const render = () => {
    const c = C[cur], st = steps(), done = shown >= st.length;
    const idx = C.filter((x) => x.stage === c.stage).indexOf(c) + 1, tot = C.filter((x) => x.stage === c.stage).length;
    main.innerHTML =
      `<div class="eg-h"><div><div class="pn">${STAGES.find((s) => s[0] === c.stage)[1]} · case ${idx} of ${tot}</div><h2>${c.name}</h2></div>
         <div class="eg-pills"><span class="eg-lv" style="color:${LV[c.lv][1]};border-color:${LV[c.lv][1]}">${LV[c.lv][0]}</span><span class="eg-ev">${EV[c.ev]}</span></div></div>
       <div class="eg-ctl">
         <div class="eg-mode">${c.after ? `<button type="button" data-mode="today" class="${mode === 'today' ? 'on' : ''}">What happens today</button><button type="button" data-mode="after" class="${mode === 'after' ? 'on' : ''}">After the change</button>` : '<span class="eg-only">What happens today</span>'}</div>
         <div class="eg-play"><button type="button" class="btn" data-act="play">${done ? '↻ Replay' : '▶ Play'}</button><button type="button" class="btn" data-act="step"${done ? ' disabled' : ''}>Step</button><span>${Math.min(shown, st.length)} / ${st.length}</span></div>
       </div>
       ${diagram(c.lanes, st, shown)}
       <div class="eg-end${done ? ' on' : ''}" style="--k:${mode === 'after' ? KIND.fix : LV[c.lv][1]}"><b>${mode === 'after' ? 'With the change' : 'How it ends today'}</b>${mode === 'after' ? c.endAfter : c.end}</div>
       ${c.change ? `<div class="eg-chg"><h3>${c.after ? 'What would have to change' : 'What closes it'}${c.size && c.size !== 'none' ? `<span class="pill ${c.size === 'small' ? 'g' : 'y'}">${c.size} change</span>` : ''}${c.size === 'none' ? '<span class="pill dim">nothing to build</span>' : ''}</h3><ol>${c.change.map((x) => `<li>${x}</li>`).join('')}</ol>${c.after ? '<p class="note">A proposal. Not built.</p>' : ''}</div>`
        : `<div class="eg-chg eg-chg--ok"><h3>Nothing to change</h3><p class="note">This case is resolved as shown.</p></div>`}
       <div class="eg-nav"><button type="button" class="btn" data-act="prev"${cur === 0 ? ' disabled' : ''}>← Previous case</button><button type="button" class="btn" data-act="next"${cur === C.length - 1 ? ' disabled' : ''}>Next case →</button></div>`;
    host.querySelectorAll('.eg-it').forEach((b) => b.classList.toggle('on', Number(b.dataset.id) === cur));
  };
  const stop = () => { clearInterval(timer); timer = null; };
  const play = () => { stop(); if (shown >= steps().length) shown = 0; render(); timer = setInterval(() => { shown += 1; render(); if (shown >= steps().length) stop(); }, 850); };
  const open = (id, m) => { stop(); cur = id; mode = m || 'today'; shown = steps().length; render(); };
  main.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.mode) { stop(); mode = b.dataset.mode; shown = 0; play(); }
    else if (b.dataset.act === 'play') play();
    else if (b.dataset.act === 'step') { stop(); shown = Math.min(steps().length, shown + 1); render(); }
    else if (b.dataset.act === 'prev') { open(cur - 1); host.querySelector('.eg-it.on')?.scrollIntoView({ block: 'nearest' }); }
    else if (b.dataset.act === 'next') { open(cur + 1); host.querySelector('.eg-it.on')?.scrollIntoView({ block: 'nearest' }); }
  });
  host.querySelectorAll('.eg-it').forEach((b) => b.addEventListener('click', () => open(Number(b.dataset.id))));
  open(C.findIndex((c) => c.name.startsWith('Turn started')));
})();
