import { mkdirSync, realpathSync, rmSync } from 'node:fs'
import path from 'node:path'
import { agent_headless } from '#scripts/agent/agent-headless'
import { read_unwrapped } from '#scripts/document/ai-document-fixture'
import { hook_context } from '#scripts/hooks/hook-context'
import { hook_decision } from '#scripts/josh/hook-decision'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { lane_paths } from '#scripts/lane/lane-paths'
import { time_batch_guard } from '#scripts/time-runtime/time-batch-guard'
import { delivered_rules_harness } from '#tools/rules/delivered-rules-harness'
import { time_transcript_fixture } from '#tools/time/time-transcript-fixture'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { delivered_rules } from './delivered-rules'
import {
	BODY_JQ_COMMAND,
	BODY_READ_API_COMMAND,
	BODY_READ_COMMAND,
	COMMENTED_READ_COMMAND,
	DIRECT_FILING_API_COMMAND,
	DIRECT_FILING_COMMAND,
	FILING_COMMAND,
	STATE_CHECK_COMMAND,
} from './delivered-rules-fixture'
import { egress_guard } from './egress-guard'

// joshuafolkken/kit#1524: a rule that left residency has to *fire*, or the relocation deleted it. The
// whole point of the Issue is that prose which is never read is indistinguishable from an absent
// rule — so this suite asserts the delivery on the call that binds it, and the silence on every call
// that does not.
const harness = delivered_rules_harness.create_harness()
const { payload_for, payload_of, transcript_for } = harness
const WORK_DIRECTORY = harness.work
// The directory vitest was launched from, restored before WORK_DIRECTORY is removed. The suite pins its
// working directory to the non-lane WORK_DIRECTORY per test to stay hermetic wherever it was launched: delivered_rules.delivery
// and rules_claiming invoke each rule's real trigger, and the pre-gate-cut trigger reads the live
// process.cwd() to decide whether a checkout is a lane, so a run started inside a lane worktree would
// otherwise see the gate cases fire that rule and the silence assertions break (joshuafolkken/kit#1884).
const ENTRY_DIRECTORY = process.cwd()
// A lane checkout under WORK_DIRECTORY, for the one block that runs as a dispatched lane child
// (joshuafolkken/kit#2138). Every other block stays in the non-lane WORK_DIRECTORY.
const LANE_ROOT = path.join(WORK_DIRECTORY, '.kit-lanes')
const LANE_ISSUE = '2138'
const LANE_DIRECTORY = path.join(LANE_ROOT, LANE_ISSUE)
const ISSUE_COMMENTS = 'issue-comments'
const DIRECT_FILING = 'direct-filing'
// A hand-built filing whose body carries a backtick is claimed by `direct-filing` and `shell-body`
// (joshuafolkken/kit#2808).
const DIRECT_FILING_WITH_BODY_RULE_COUNT = 2
const NOW_MS = 1_700_000_000_000
// Later than any turn the transcript fixture can carry, so the batching guard's recorded refusal
// covers the whole open sequence whatever wall clock the fixture used — the state where it has
// already spoken and will not speak again.
const BATCH_REFUSED_AT_MS = 9_000_000_000_000
// A test title shared by the delivery blocks' reason-marker assertions, so a row cannot pass under a
// title another does not use.
const CARRIES_MARKER = 'carries %j'
const PIPED_VERIFICATION = 'piped-verification'
// The shape joshuafolkken/kit#1556 was filed on: a gate whose failure the pipeline reports as a
// success. Reused wherever a case needs the third row's trigger to match.
const PIPED_GATE_COMMAND = 'pnpm josh gate 2>&1 | tail -40'
const ONCE_PER_RUN = 'delivers once per run rather than once per call'
const RUN_TAIL = 'run-tail'
// The commit-push-PR step as a run issues it, reused wherever a case needs the sixth row's trigger to
// match so that no case can pass on a spelling the others do not use.
const FOREGROUND_PUSH_COMMAND = 'pnpm josh git -y "Stop a run tail idling #1510"'
const SHELL_BODY = 'shell-body'
// A comment body carrying the character the shell runs. It is a single-quoted TypeScript literal, so
// the backtick is inert here and dangerous only in the command it describes. The endpoint is a
// comment rather than a filing, so exactly one row claims it.
const EVALUATED_BODY_COMMAND =
	'gh api repos/joshuafolkken/kit/issues/1198/comments -f body="see `pnpm josh ms`"'
const { open_turn_lines, target_turn_lines } = time_transcript_fixture

// Three consecutive single-call turns with the third still open — the one shape the batching guard
// refuses, and therefore the one shape this guard has to stay quiet on.
function unbatched_text(): string {
	return [
		...target_turn_lines(0, ['a.ts']),
		...target_turn_lines(1, ['b.ts']),
		...open_turn_lines(2, ['c.ts']),
	].join('\n')
}

// A transcript tail whose one Bash call opened an Issue with `pnpm josh issue:read`, which prints its
// body and every comment — so the run has read the comments before any later body read of that Issue
// (joshuafolkken/kit#1905).
function comment_read_tail(issue: number): string {
	const command = `pnpm josh issue:read ${String(issue)}`

	return time_transcript_fixture.josh_call_line(1, time_transcript_fixture.BRANCH, command)
}

// Specific guidance stays disjoint; the egress backstop also refuses writes and inline execution
// on every reissue after a one-time formatting rule has already delivered.
function rules_claiming(command: string): number {
	return delivered_rules.DELIVERED_RULES.filter(
		(rule) =>
			rule.id !== 'egress' &&
			rule.is_trigger({ name: 'Bash', input: { command } }, hook_context.from_process()),
	).length
}

// The batching guard's own record, written the way that guard writes it — so a case can put a run
// into the state where the batching guard has already spoken and will not speak again.
const BATCH_STAMP = hook_decision.create_refusal_stamp(time_batch_guard.STAMP_PREFIX)

// Assigned rather than deleted, for the reason `batch-guard.test.ts` gives: an empty value is not one
// the disabled list recognizes, so the guard reads as on exactly as it does on a fresh machine.
beforeEach(() => {
	process.env[delivered_rules.SWITCH_ENV_KEY] = ''
	// The lane-child block and the filing cases set `JOSH_LANE_CHILD` and the headless mark; clearing them
	// here, beside the cwd reset, keeps them from leaking into any case that runs after. The launcher's
	// own marks are blanked by the unit environment (joshuafolkken/kit#7309).
	Reflect.deleteProperty(process.env, lane_child_marker.KEY)
	Reflect.deleteProperty(process.env, agent_headless.KEY)
	process.chdir(WORK_DIRECTORY)
})

// **Every id, not just the first.** A stamp left behind silences the next case exactly as it
// silences the next call, so the cleanup is driven off the enumeration rather than off a literal —
// a row added without a matching line here would leak its records into the following run.
afterAll(() => {
	process.chdir(ENTRY_DIRECTORY)

	for (const transcript of harness.written) rmSync(BATCH_STAMP.path(transcript), { force: true })

	harness.cleanup()
})

describe('cwd isolation', () => {
	// **The suite pins its own working directory** (joshuafolkken/kit#1884). Removing the beforeEach
	// chdir leaves cwd at wherever vitest was launched, so this fails everywhere; launched from a lane
	// worktree it would additionally read as a lane and fire the pre-gate-cut refusal on every gate
	// case below.
	it('runs the silence assertions from the non-lane work directory', () => {
		// realpathSync so the assertion holds on macOS, where process.cwd() resolves the /tmp symlink
		// to /private/tmp while WORK_DIRECTORY keeps the tmpdir() spelling.
		expect(process.cwd()).toBe(realpathSync(WORK_DIRECTORY))
		expect(lane_paths.lane_issue_of(process.cwd())).toBeUndefined()
	})
})

describe('delivered_rules.delivery — the comments at the call that reads the body', () => {
	it.each([
		['view', BODY_READ_COMMAND],
		['api', BODY_READ_API_COMMAND],
	])('delivers the rule on the %s spelling', (name, command) => {
		const reason = delivered_rules.delivery(payload_of(`body-${name}`, command), NOW_MS)

		expect(reason).toBe(delivered_rules.ISSUE_COMMENTS_REASON)
	})

	// Each half, because dropping any one changes what a run does: without the reissue command the
	// comments are required rather than present, and without the conflict rule the deciding goes back
	// to judgement at the moment nothing else is open to read — joshuafolkken/kit#1518's failure.
	it.each([
		'pnpm josh issue:read <N>',
		'gh api repos/<owner>/<repo>/issues/<N>/comments',
		'a later comment supersedes the body it contradicts',
		'`.claude/skills/workflow-commands/issue-comments.md`',
	])(CARRIES_MARKER, (marker) => {
		expect(delivered_rules.ISSUE_COMMENTS_REASON).toContain(marker)
	})

	// The two answers that are not the run's to make live in the topic file the refusal points at.
	it.each([
		'**The later text is the agreement in force**',
		'**A comment that reassigns part of the scope to another Issue** takes that part out of scope',
		'sends a `confirmation` Telegram',
	])('leaves %j to the topic file', (marker) => {
		expect(read_unwrapped('.claude/skills/workflow-commands/issue-comments.md')).toContain(marker)
	})

	// The reissue without the comments is refused again — once per run let it through unread
	// (joshuafolkken/kit#2807).
	it('keeps refusing the body-only reissue until the comments are read', () => {
		const payload = payload_of('body-repeat', BODY_READ_COMMAND)

		expect(delivered_rules.delivery(payload, NOW_MS)).toBe(delivered_rules.ISSUE_COMMENTS_REASON)
		expect(delivered_rules.delivery(payload, NOW_MS + 1)).toBe(
			delivered_rules.ISSUE_COMMENTS_REASON,
		)
	})

	// The read the refusal asks for must itself pass, or obeying the rule would wedge the run.
	it('says nothing about the read it asked the run to make', () => {
		const payload = payload_of('body-obeyed', COMMENTED_READ_COMMAND)

		expect(delivered_rules.delivery(payload, NOW_MS)).toBeUndefined()
	})
})

// The two stand-downs added in joshuafolkken/kit#1905: a state-only projection is not a body read,
// and a body read the run has already earned by reading the comments is not refused a second time.
describe('delivered_rules.delivery — the comments rule stands down when it should', () => {
	// **A `--jq`/`--json` projection that never names the body is a state check, not the body read this
	// rule guards** (joshuafolkken/kit#1905) — while one that still names the body stays a body read.
	it('says nothing about a read that projects the body away', () => {
		const payload = payload_of('state-check', STATE_CHECK_COMMAND)

		expect(delivered_rules.delivery(payload, NOW_MS)).toBeUndefined()
	})

	it('still delivers on a `--jq` read that names the body', () => {
		const payload = payload_of('body-jq', BODY_JQ_COMMAND)

		expect(delivered_rules.delivery(payload, NOW_MS)).toBe(delivered_rules.ISSUE_COMMENTS_REASON)
	})

	// **A body read the run has already earned is not refused** (joshuafolkken/kit#1905): the tail
	// carries an `issue:read` of the same Issue, so its comments are already in hand.
	it('says nothing when the run already read that Issue comments', () => {
		const payload = payload_of('already-read', BODY_READ_COMMAND, 'Bash', comment_read_tail(1319))

		expect(delivered_rules.delivery(payload, NOW_MS)).toBeUndefined()
	})

	// A comment read of a *different* Issue leaves this body read refused.
	it('still delivers when the earlier comment read was another Issue', () => {
		const payload = payload_of('other-read', BODY_READ_COMMAND, 'Bash', comment_read_tail(1900))

		expect(delivered_rules.delivery(payload, NOW_MS)).toBe(delivered_rules.ISSUE_COMMENTS_REASON)
	})
})

// joshuafolkken/kit#3423: the WIP cap and the fold question are `issue:file`'s own steps, so a run's
// first filing reaches the command on its first call rather than after a refusal and a reissue.
describe('delivered_rules.delivery — the call that files', () => {
	// joshuafolkken/kit#7293: an interactive session's unasked filing is refused, so the run is headless.
	it('lets a first filing through to the command', () => {
		Object.assign(process.env, agent_headless.environment())

		expect(delivered_rules.delivery(payload_of('filing', FILING_COMMAND), NOW_MS)).toBeUndefined()
	})
})

describe('delivered_rules.delivery — the masked verification at the call that pipes it', () => {
	it('delivers the rule on the call that pipes a check', () => {
		const reason = delivered_rules.delivery(payload_of('piped', PIPED_GATE_COMMAND), NOW_MS)

		expect(reason).toBe(delivered_rules.PIPED_VERIFICATION_REASON)
	})

	it(ONCE_PER_RUN, () => {
		const payload = payload_of('piped-repeat', PIPED_GATE_COMMAND)

		expect(delivered_rules.delivery(payload, NOW_MS)).toBe(
			delivered_rules.PIPED_VERIFICATION_REASON,
		)
		expect(delivered_rules.delivery(payload, NOW_MS + 1)).toBeUndefined()
	})

	// The invariant `is_first_delivery` depends on, re-checked for this row as the enumeration's own
	// comment requires: a trigger the batching guard also considers would put the silent collision back.
	it('is not a call the batching guard may also refuse', () => {
		const call = { name: 'Bash', input: { command: PIPED_GATE_COMMAND } }

		expect(time_batch_guard.is_guarded_call(call)).toBe(false)
	})
})

// What happens on a turn where the trigger does not fire: nothing at all reaches stdout, which is the
// same answer the other two guards give. A hook that spoke on these calls would cost every run.
describe('delivered_rules.delivery — silent where nothing binds', () => {
	it.each([
		['a comment', 'pnpm josh issue:comment 1524 --body-file /tmp/b.md'],
		['an ordinary command', 'pnpm josh gate'],
		['a listing', 'gh issue list --state open'],
	])('says nothing on %s', (label, command) => {
		expect(delivered_rules.delivery(payload_of(`quiet-${label}`, command), NOW_MS)).toBeUndefined()
	})

	// **Never wired to a write, and never answering about one** (joshuafolkken/kit#1390): Claude Code
	// denies one call of a turn and runs the rest, so a refused `Edit` leaves its siblings applied.
	it('says nothing about a write tool even when its input looks like a filing', () => {
		const payload = payload_of('write', FILING_COMMAND, 'Edit')

		expect(delivered_rules.delivery(payload, NOW_MS)).toBeUndefined()
	})

	it('says nothing when the switch is off', () => {
		process.env[delivered_rules.SWITCH_ENV_KEY] = 'off'

		expect(
			delivered_rules.delivery(payload_of('off', 'gh issue create -t x'), NOW_MS),
		).toBeUndefined()
	})

	it('says nothing when the payload is not a payload', () => {
		expect(delivered_rules.delivery('not json', NOW_MS)).toBeUndefined()
	})

	it('says nothing when the payload names no command at all', () => {
		expect(delivered_rules.delivery(payload_of('empty', ''), NOW_MS)).toBeUndefined()
	})
})

// **The collision that would delete a rule silently, and the invariant that prevents it.**
// The batching guard runs on `Bash` too, and the shared shell records its stamp *before*
// returning a reason — so a call both hooks refused would lose one of the two reasons with both
// records already written, and the losing rule could never fire again in that run. It cannot happen
// for the filing rows because the batching guard does not treat a filing call as a candidate at all.
// **It does treat an Issue read as one**, but `issue-comments` now refuses until the comments are read
// (joshuafolkken/kit#2807), so it has no once-per-run record to lose and no longer stands aside. The
// stand-aside in `is_first_delivery` remains for a once-per-run row whose trigger the batching guard
// also claims — the table below pins both halves, and **any row added to the enumeration has to be
// re-checked against it**.
describe('delivered_rules.delivery — the two Bash guards never answer about the same call', () => {
	it.each([
		[FILING_COMMAND, false],
		[DIRECT_FILING_API_COMMAND, false],
		[BODY_READ_COMMAND, true],
		[BODY_READ_API_COMMAND, true],
	])('%j as a call the batching guard may also refuse: %s', (command, is_candidate) => {
		expect(time_batch_guard.is_guarded_call({ name: 'Bash', input: { command } })).toBe(
			is_candidate,
		)
	})

	// **The body read no longer stands aside** (joshuafolkken/kit#2807). A stand-down row refuses
	// until its act is on the tail, so a refusal spends nothing and there is no record to protect —
	// while standing aside inside the ten-second window would let the reissue through with the
	// comments still unread. Both on the batched history and on the window just recorded, it refuses.
	it('refuses a body read on a history the batching guard refuses', () => {
		const transcript = transcript_for('body-collision', unbatched_text())

		expect(delivered_rules.delivery(payload_for(transcript, BODY_READ_COMMAND), NOW_MS)).toBe(
			delivered_rules.ISSUE_COMMENTS_REASON,
		)
	})

	it('refuses a body read inside the batching window, since a stand-down row has no record to protect', () => {
		const transcript = transcript_for('body-window', unbatched_text())
		const call = payload_for(transcript, BODY_READ_COMMAND)

		BATCH_STAMP.record(BATCH_STAMP.path(transcript), BATCH_REFUSED_AT_MS)

		expect(delivered_rules.delivery(call, BATCH_REFUSED_AT_MS)).toBe(
			delivered_rules.ISSUE_COMMENTS_REASON,
		)
	})
})

// The enumeration is the mechanism: one row per relocated rule, and the next rule to leave residency
// costs a row rather than a second delivery path. The reading of the call itself is
// `shell-body-trigger.test.ts`; what is pinned here is the row wired to it.
describe('delivered_rules.delivery — the shell-body rule at the call that would execute text', () => {
	it('delivers the rule on a comment whose body carries a backtick', () => {
		const reason = delivered_rules.delivery(payload_of('evaluated', EVALUATED_BODY_COMMAND), NOW_MS)

		expect(reason).toBe(delivered_rules.SHELL_BODY_REASON)
	})

	// What the reason *says* is pinned by `scripts/rules/shell-body-rule.test.ts`, which the marker-test
	// table in `shell-body.md` makes the owner of the delivery text. Restating those markers here
	// would be the clone `CLAUDE.md` prohibits. This block owns firing and silence.
	it(ONCE_PER_RUN, () => {
		const payload = payload_of('shell-body-repeat', EVALUATED_BODY_COMMAND)

		expect(delivered_rules.delivery(payload, NOW_MS)).toBe(delivered_rules.SHELL_BODY_REASON)
		expect(delivered_rules.delivery(payload, NOW_MS + 1)).toBe(egress_guard.EGRESS_REASON)
	})

	// **Never wired to a write** (joshuafolkken/kit#1390), the same omission every row depends on.
	it('says nothing about a write tool even when its input looks like an inline body', () => {
		const payload = payload_of('body-write', EVALUATED_BODY_COMMAND, 'Edit')

		expect(delivered_rules.delivery(payload, NOW_MS)).toBeUndefined()
	})
})

describe('DELIVERED_RULES — the enumeration', () => {
	it('keys every rule uniquely, so one delivery never spends another rule budget', () => {
		const ids = delivered_rules.DELIVERED_RULES.map((rule) => rule.id)

		expect(new Set(ids).size).toBe(ids.length)
	})

	it.each([DIRECT_FILING, ISSUE_COMMENTS, SHELL_BODY, PIPED_VERIFICATION, RUN_TAIL])(
		'names %j',
		(id) => {
			expect(delivered_rules.DELIVERED_RULES.map((rule) => rule.id)).toContain(id)
		},
	)

	it('is on by default', () => {
		expect(delivered_rules.is_enabled()).toBe(true)
	})
})

describe('DELIVERED_RULES — trigger overlap', () => {
	// joshuafolkken/kit#4750 took the filing cap into `issue:file`, the last rule that claimed a filing
	// after joshuafolkken/kit#3423 took the WIP cap and the fold question there.
	// joshuafolkken/kit#7293: `unasked-filing` claims it in an interactive session only.
	it('leaves an unattended `issue:file` filing to the command, claimed by no rule', () => {
		Object.assign(process.env, agent_headless.environment())

		expect(rules_claiming(FILING_COMMAND)).toBe(0)
	})

	it('claims an interactive `issue:file` filing by exactly one rule', () => {
		expect(rules_claiming(FILING_COMMAND)).toBe(1)
	})

	it.each([
		BODY_READ_COMMAND,
		BODY_READ_API_COMMAND,
		EVALUATED_BODY_COMMAND,
		PIPED_GATE_COMMAND,
		FOREGROUND_PUSH_COMMAND,
		DIRECT_FILING_COMMAND,
		DIRECT_FILING_API_COMMAND,
	])('is claimed by exactly one rule: %j', (command) => {
		expect(rules_claiming(command)).toBe(1)
	})

	// **The overlap order, asserted rather than assumed** (joshuafolkken/kit#1198,
	// joshuafolkken/kit#2808). A hand-built filing whose body carries a backtick is claimed by
	// `direct-filing` and `shell-body`; `direct-filing` is listed first and fires on every occurrence, so
	// it answers the reissue too — the filing itself is the call to replace, and `issue:file` takes its
	// body by path, which leaves `shell-body` nothing to refuse.
	it('refuses a direct filing on every reissue even when it also carries an evaluated body', () => {
		const command = 'gh api repos/o/r/issues -f title="x" -f body="see `pnpm josh ms`"'
		const payload = payload_of('overlap', command)

		expect(rules_claiming(command)).toBe(DIRECT_FILING_WITH_BODY_RULE_COUNT)
		expect(delivered_rules.delivery(payload, NOW_MS)).toBe(delivered_rules.DIRECT_FILING_REASON)
		expect(delivered_rules.delivery(payload, NOW_MS + 1)).toBe(delivered_rules.DIRECT_FILING_REASON)
	})
})

describe('delivered_rules.delivery — a dispatched lane child keeps the rule guard', () => {
	// joshuafolkken/kit#2138: the rule guard fires in a lane child — it carries the lane-only rules a
	// child depends on and the safety rules it must still obey — so this block sets the mark and stays in
	// a lane checkout, unlike every other block here, which runs from the non-lane WORK_DIRECTORY.
	// The outer `beforeEach` chdirs back to the non-lane WORK_DIRECTORY and clears the mark before every
	// case, so this block needs no teardown of its own; `afterAll` restores the entry directory.
	beforeEach(() => {
		mkdirSync(LANE_DIRECTORY, { recursive: true })
		process.chdir(LANE_DIRECTORY)
		process.env[lane_child_marker.KEY] = LANE_ISSUE
	})

	// The rule guard fires in a child (the enumeration's `rule: true`, pinned in
	// `lane-guard-policy.test.ts`) — a safety rule still delivers here.
	it('still delivers a rule in a lane child', () => {
		expect(
			delivered_rules.delivery(payload_of('lane-shell-body', EVALUATED_BODY_COMMAND), NOW_MS),
		).toBe(delivered_rules.SHELL_BODY_REASON)
	})

	// **The batching stand-aside is disabled in a lane child.** The batching guard is suppressed there
	// (joshuafolkken/kit#2138), so on the very history it would otherwise refuse, a lone rule trigger is
	// delivered at once rather than stood aside for a refusal that can no longer come — the non-lane
	// version of this transcript stands aside first (see "stands aside while the batching guard may
	// speak").
	it('delivers a body read without standing aside on a batched history', () => {
		const transcript = transcript_for('lane-body-collision', unbatched_text())
		const call = payload_for(transcript, BODY_READ_COMMAND)

		expect(delivered_rules.delivery(call, NOW_MS)).toBe(delivered_rules.ISSUE_COMMENTS_REASON)
	})
})

describe('delivered_rules.MEASURED_RULES — the batching row', () => {
	// The hook ledger names the guard's refusals by this id, and `hook-ledger-passed.ts` leaves them
	// out of passed-unchanged by `time_batch_guard.ROW_ID` (joshuafolkken/kit#9971).
	it('is named by the batching guard’s own row id', () => {
		const row = delivered_rules.MEASURED_RULES.find(
			(rule) => rule.reason === time_batch_guard.REASON,
		)

		expect(row?.id).toBe(time_batch_guard.ROW_ID)
	})
})
