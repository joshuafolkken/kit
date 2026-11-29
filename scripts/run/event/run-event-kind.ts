// The kinds of the run's event stream (`run-event-stream.ts` reads and writes it), apart from the
// stream's I/O so a reader that only names a kind — `run:board`'s draw side, drawn in a browser too
// (joshuafolkken/kit#9182) — imports no more than the names.

// **The one enumeration of what a session-facing event is.** Every writer names
// its event by one of these members rather than passing a free string, so the set of things the stream
// carries is defined here and nowhere else; `append` refuses a kind outside it, which is what keeps a
// caller from quietly widening the stream.
const EVENT_KIND = {
	PLAN: 'plan',
	CHILD_LAUNCH: 'child-launch',
	MERGE: 'merge',
	PARK: 'park',
	HUMAN_REVIEW: 'human-review',
	SPLIT: 'split',
	OUTAGE: 'outage',
	// A Claude usage limit stopped a lane child (joshuafolkken/kit#4745). Its text names the reset time,
	// which `backlog:drive` reads to hold launches until then; it counts against no streak, so it is not an
	// `OUTAGE`.
	USAGE_LIMIT: 'usage-limit',
	CUT: 'cut',
	// A fresh session adopted an implementation cut — `run:cut --resume` answered `resume-impl`. The
	// resume clears the cut record, so without this the `cut` would stay the newest position and
	// `run:step` would keep answering the resume command it had just run.
	RESUME: 'resume',
	// A person stopped a running lane child and re-dispatched its issue in a fresh session
	// (`lane:restart`). It follows the fresh dispatch's `CHILD_LAUNCH`, so it is a launch to the parent and
	// the board, and — like that launch — a batch record a lane child never reads as its own position.
	RESTART: 'restart',
	// A person withdrew a lane child — stopped it and left its issue open for the next run (`lane:withdraw`).
	// It is written before the stop, so `run:merge` settles the child as withdrawn whatever GitHub says
	// by the time the parent collects it, and counts it as neither a merge, a failure nor an outage.
	WITHDRAW: 'withdraw',
	// The backlog emptied while nothing of the run's own was in flight — the drain. It marks the position
	// at which the end-of-run retrospective is owed, *before* the idle watch opens, so `run:step` fires
	// the retrospective at the drain rather than after the watch runs its course. It is not itself a
	// stop: the run watches on once the retrospective has run, and the real `STOP` follows when the watch
	// expires.
	DRAIN: 'drain',
	STOP: 'stop',
	PR_OPENED: 'pr-opened',
	REVIEW_ROUND: 'review-round',
	// The end-of-run retrospective's result, recorded when the run marks the retrospective done. A
	// retrospective that files zero improvements and one that never ran look
	// the same from outside — no new Issue either way — so the result is put on the stream the report is
	// generated from: the issues filed (or that none were), and the candidates dropped with why. It is
	// emitted from the `run:carry --retrospective` close, so marking the retrospective done and recording
	// what it found are one action rather than two the run could do only one of.
	RETROSPECTIVE: 'retrospective',
	// Ready backlog work is sitting undispatched while a lane is free and nothing has dispatched for a
	// while. Emitted once per stall episode by the stop-time detector, it is both the dedup marker —
	// `emit_once_since` refuses a second until a `CHILD_LAUNCH` intervenes — and the line a terminal
	// reader following the stream sees. `run:step` reads it as `backlog:next`, so a run that
	// stalled is pointed straight at dispatching the work rather than left waiting.
	STALL: 'stall',
	// The run's own driver is gone: the cut handed the budget off, the owner has died, and no supervisor
	// is watching. Emitted once per strand episode by the stop-time detector — or by the `run:wake`
	// supervisor as it fails, leaves that state behind and has warned of it —
	// exactly as `STALL` is — the newest-event dedup keeps a run polled every stop from notifying more
	// than once, and a terminal reader following the stream sees the line. The strand is the step before
	// the stall: a stalled run still has a driver that could dispatch, a stranded one has none.
	STRANDED: 'stranded',
	// One `josh ship` stage starting, succeeding or failing. It is a trace of the
	// composite's progress rather than a position the run is at — the positions a ship leaves behind are
	// the closed issue its `followup` merges, or a detached supervisor's `SHIP_LAUNCH` / `SHIP_STOP` below
	// — so it is one of the `TRACE_KINDS` the last-event read skips.
	SHIP_STAGE: 'ship-stage',
	// One progress watcher line — the `at … / next …` heartbeat `run:progress` prints. Printed only to
	// the watcher's own output, a headless successor's heartbeat would be buried in its log after a cut;
	// on the stream it reaches the attached session's relay. It says
	// the run is alive rather than where it is, so it is a trace kind like `SHIP_STAGE`.
	HEARTBEAT: 'heartbeat',
	// The post-implementation region handed to a detached `josh ship --detach` supervisor. Unlike a stage
	// trace it is a position: the agent has ended and the
	// supervisor carries the run, so `run:step` answers `wait` until it stops or the issue closes.
	SHIP_LAUNCH: 'ship-launch',
	// The supervisor stopped at a failed stage — a red gate, a High/Medium review, a failed push, red CI
	// The position that hands control back: `run:step` prints the command that
	// shows the stopped report, so the agent fixes it and relaunches rather than rebuilding the context.
	SHIP_STOP: 'ship-stop',
	// The relaunch meant to answer a `SHIP_STOP` started nothing — the broker refused it, or the direct
	// spawn failed (joshuafolkken/kit#4765). `run:merge` reads it, not the transcript's mtime, to tell the
	// stop went unanswered, and a re-dispatch cap's park names its reason. A trace: the stop stays the
	// position `run:step` answers.
	RELAUNCH_FAILED: 'relaunch-failed',
	// An Issue the run filed on its way, written by `issue:file`, so a run started from the command line
	// still surfaces what it found — `run:board`'s findings section reads it.
	FILED: 'filed',
	// A one-line observation short of an Issue, written with `run:event --append note` and shown in the
	// same section.
	NOTE: 'note',
	// A lane child reached a phase no other event marks — its first implementation edit, written by the
	// PreToolUse hook — so `run:board` draws how far the child has got. The backlog driver writes its own
	// `collect` / `launch` steps on a child as this kind too, which no reader draws as a phase
	// (`backlog-drive-trace.ts`). A trace, like `SHIP_STAGE`: it says where the child's work is, not where
	// the run is.
	LANE_PHASE: 'lane-phase',
	// The fullrun step `run:step` or `run:entry` computed for an issue: `#<N> step <n>/<total> <name>`,
	// written once per change of step (`run-event-step.ts`), so `run:board` draws it (joshuafolkken/kit#6598).
	// A trace: it says which step the issue's run reached, not where the run is.
	STEP: 'step',
	// An issue `run:add` put into the live run. The parent's `--wait` watcher
	// ends on it, so the issue takes the next free lane without waiting out the arrival probe's minute. A
	// trace: it says what the run was handed, not where the run is.
	ADD: 'add',
	// `josh lane:limit` raised a live run's lane limit. The `--wait` watcher's
	// arrival probe reads it as a wake: the lanes a raise frees are new room for a pool its baseline
	// already holds. A trace: it says the run gained room, not where the run is.
	LANE_LIMIT: 'lane-limit',
	// One stage of the run's start — the session starting, the plan, the hand-off to the supervisor, a
	// lane opening (`run-event-setup.ts`). `run:board` draws it while the run stands at it, so the
	// minutes before one read as work rather than as a run that has stopped. A trace: it says the run is
	// getting ready, not where the run is.
	SETUP: 'setup',
	// A child's pull request checks as `josh followup` last polled them — the CI counts and CodeRabbit's
	// state (`run-event-checks.ts`), written only when they change, so `run:board` draws a child waiting
	// in followup without asking GitHub (joshuafolkken/kit#3770). A trace: it says how the checks stand,
	// not where the run is.
	PR_CHECKS: 'pr-checks',
	// `backlog:drive` reached a watch with no child running and nothing to dispatch — the point a person's
	// hand is wanted. Emitted once per idle episode (`emit_once_since_with`, reset by `CHILD_LAUNCH`), it
	// is the dedup marker for the one idle Telegram. A trace: a drain's retrospective is read off the
	// position beneath it, so the marker must not stand over it.
	IDLE_NOTICE: 'idle-notice',
	// `backlog:drive` reached a watch with a child still running and a lane free — the issues ready to start
	// ran out before the lane limit did (joshuafolkken/kit#8332). Emitted once per shortfall episode
	// (`emit_once_since_with`, reset by `CHILD_LAUNCH`), it is the dedup marker for the one shortfall
	// Telegram. A trace, as `IDLE_NOTICE` is.
	SHORTFALL_NOTICE: 'shortfall-notice',
	// A person paused or resumed a lane child (`lane:pause` / `lane:resume`), so who halted a lane and
	// when is on the stream rather than only in a shell history (joshuafolkken/kit#4268). A trace: it
	// says what a lane's processes were told, not where the run is.
	LANE_STATE: 'lane-state',
	// `backlog:drive` found nothing of the run in flight and only paused lanes left, paused past the
	// silent window (joshuafolkken/kit#4270). Emitted once per pause episode (`emit_once_since_with`,
	// reset by `LANE_STATE`), it is the dedup marker for the one paused-lane Telegram. A trace.
	PAUSED_NOTICE: 'paused-notice',
	// `backlog:drive` ran a due issue's measurement declaration itself, found it within its bound and
	// closed the issue through `issue:measured` — no lane was launched for it (joshuafolkken/kit#4621).
	// `run:board` draws it merged. A trace: the parent's position is the drive's, not this close.
	MEASURED: 'measured',
	// `backlog:drive` ran a due issue's measurement declaration and found no sample to read yet, so the
	// issue waits without a lane (joshuafolkken/kit#6503). A trace: `offer_exclude` keeps it out of the
	// run's offers, the way the drive's own `waiting` list does.
	SAMPLE_WAIT: 'sample-wait',
	// The host slept while `backlog:drive` sampled its load (joshuafolkken/kit#5032): the sampler's timer
	// ran late by more than a few intervals. `at` is the wake and `elapsed_ms` how long the sleep
	// lasted; every lane's net time takes it out (`lane-sleep.ts`). A trace.
	SLEEP: 'sleep',
	// The host's network went down or came back (joshuafolkken/kit#7867): the load sampler's per-tick
	// reachability probe changed its answer, each written once. Every later tick still down writes an
	// `offline-tick`, so an outage reads back (`lane-offline-spans.ts`) ending at its `online` or a tick
	// past its last sighting, the interval every lane's net time takes out. Traces.
	OFFLINE: 'offline',
	OFFLINE_TICK: 'offline-tick',
	ONLINE: 'online',
	// A lane's `lane:plan` blocking on a holder of its files (joshuafolkken/kit#6140): `#<N> start #<M>`
	// as one ask begins to wait, `#<N> end #<M>` as it ends, so `lane:breakdown` counts
	// the wait under its own row rather than the stage it fell in (`lane-plan-wait-event.ts`). A trace.
	PLAN_WAIT: 'plan-wait',
	// GitHub's REST core rate limit read around one `backlog:drive` offer cycle (joshuafolkken/kit#6558):
	// JSON text with the cycle's `used_delta`, `remaining` and `reset`, or `is_missing` when a read failed
	// (`backlog-drive-rate.ts`). A trace written every cycle, so the bound rolls it off with the heartbeats.
	RATE_LIMIT: 'rate-limit',
	// Why an issue stopped by an outage has not been re-dispatched yet (joshuafolkken/kit#8855):
	// `#<N> <reason>` — waiting for a seat, or on a blocker (`run-resume-wait.ts`). A trace.
	RESUME_WAIT: 'resume-wait',
} as const

type EventKind = (typeof EVENT_KIND)[keyof typeof EVENT_KIND]

const EVENT_KINDS: ReadonlyArray<string> = Object.values(EVENT_KIND)

// The kinds that trace progress inside a step rather than mark where the run is. Every last-event reader
// — `run:step`'s position, `emit_once`'s dedup — asks "where is the run", and a
// ship's four stage lines after its `merge` would otherwise read as an unknown position.
const TRACE_KINDS: ReadonlySet<string> = new Set([
	EVENT_KIND.SHIP_STAGE,
	EVENT_KIND.HEARTBEAT,
	EVENT_KIND.FILED,
	EVENT_KIND.NOTE,
	EVENT_KIND.LANE_PHASE,
	EVENT_KIND.STEP,
	EVENT_KIND.ADD,
	EVENT_KIND.LANE_LIMIT,
	EVENT_KIND.SETUP,
	EVENT_KIND.PR_CHECKS,
	EVENT_KIND.IDLE_NOTICE,
	EVENT_KIND.SHORTFALL_NOTICE,
	EVENT_KIND.LANE_STATE,
	EVENT_KIND.PAUSED_NOTICE,
	EVENT_KIND.MEASURED,
	EVENT_KIND.SAMPLE_WAIT,
	EVENT_KIND.RELAUNCH_FAILED,
	EVENT_KIND.SLEEP,
	EVENT_KIND.OFFLINE,
	EVENT_KIND.OFFLINE_TICK,
	EVENT_KIND.ONLINE,
	EVENT_KIND.PLAN_WAIT,
	EVENT_KIND.RATE_LIMIT,
	EVENT_KIND.RESUME_WAIT,
])

// The trace kinds that say only that the run was alive, so the bound rolls them off first. A `filed` or
// `note` line is a trace to the position readers but is the board's record of what the run found, so
// it rolls off only with the positions; so does a `lane-phase` line, the driver's `collect` / `launch`
// steps included. A ship-stage `start` is disposable but goes last of them:
// `run:board` draws from that line. Only the newest `setup` line is the stage the run stands at,
// so every one but the newest goes; likewise only each child's newest `pr-checks` is drawn.
const DISPOSABLE_KINDS: ReadonlySet<string> = new Set([
	EVENT_KIND.SHIP_STAGE,
	EVENT_KIND.HEARTBEAT,
	EVENT_KIND.SETUP,
	EVENT_KIND.PR_CHECKS,
	EVENT_KIND.RATE_LIMIT,
])

const run_event_kind = { DISPOSABLE_KINDS, EVENT_KIND, EVENT_KINDS, TRACE_KINDS }

export { run_event_kind }
export type { EventKind }
