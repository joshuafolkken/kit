import { investigation_reads } from '#scripts/delegation/investigation-reads'
import { hook_context, type HookContext } from '#scripts/hooks/hook-context'
import { refusal_rule_id } from '#scripts/hooks/refusal-rule-id'
import { hook_decision, type GuardRun } from '#scripts/josh/hook-decision'
import { time_batch_guard, type GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { agent_model } from './agent-model'
import { bash_triggers } from './bash-triggers'
import { concise_reply } from './concise-reply'
import { consultation_handoff } from './consultation-handoff'
import { consultation_investigation } from './consultation-investigation'
import { credential_body } from './credential-body'
import { delivered_rules_guard } from './delivered-rules-guard'
import { design_foreground } from './design-foreground'
import { direct_filing } from './direct-filing'
import { direct_git_status } from './direct-git-status'
import { direct_issue_comment } from './direct-issue-comment'
import { direct_issue_read } from './direct-issue-read'
import { direct_vitest_run } from './direct-vitest-run'
import { early_heartbeat } from './early-heartbeat'
import { file_edit_rows } from './file-edit-rows'
import { from_user_quote } from './from-user-quote'
import { git_force } from './git-force'
import { implementation_cut } from './implementation-cut'
import { investigator_foreground } from './investigator-foreground'
import { issue_comments } from './issue-comments'
import { josh_git_bare } from './josh-git-bare'
import { lane_background } from './lane-background'
import { lane_carry_conflict } from './lane-carry-conflict'
import { lane_direct_tool } from './lane-direct-tool'
import { lane_park } from './lane-park'
import { lane_spilled_read } from './lane-spilled-read'
import { oracle_consulted } from './oracle-consulted'
import { permission_guards } from './permission-guards'
import { piped_verification } from './piped-verification'
import { poll_loop } from './poll-loop'
import { pre_gate_cut } from './pre-gate-cut'
import { repeat_check_related } from './repeat-check-related'
import { reply_close } from './reply-close'
import { reviewer_foreground } from './reviewer-foreground'
import { round_one_check_related } from './round-one-check-related'
import { rule_body_guard } from './rule-body-guard'
import { run_tail_rule } from './run-tail-rule'
import { shell_body_trigger } from './shell-body-trigger'
import { split_filing } from './split-filing'
import { test_declared_commit } from './test-declared-commit'
import { third_party_write } from './third-party-write'
import { timed_rerun } from './timed-rerun'
import { unasked_filing } from './unasked-filing'
import { unordered_stop } from './unordered-stop'
import { worktree_guard } from './worktree-guard'

// The rules delivered by a `PreToolUse` refusal at the moment they bind, rather than carried resident
// in `CLAUDE.md` — a nameable trigger is cheaper and stronger delivered than carried. Every entry is a
// `hook_decision.create_transcript_guard` spec; each reason is a trigger plus a pointer to its topic
// file (`prompts/collaboration-workflow/residency.md`).

// A compliance test sees the call, its turn and its run: batching needs the turn, the pre-gate cut
// needs the run; every other row reads the call alone.
type CallTest = (
	call: GuardedCall,
	turn: ReadonlyArray<GuardedCall>,
	run: ReadonlyArray<GuardedCall>,
) => boolean

// The tail is read lazily: most calls no rewrite applies to never need it.
type CallRewrite = (
	call: GuardedCall,
	tail: () => string,
	context: HookContext,
) => Record<string, unknown> | undefined

// The human-readable side `pnpm josh rule:list` renders, carried on the row so a rule is one entry.
interface RuleAbout {
	title: string
	// The single source of the rule's procedure.
	topic: string
	fires: string
	// One `<call shape typed> → <runnable route instead>` line, the text a role's rule file renders
	// (`role-rules.ts`), so a worker meets the rule before the refusal.
	brief: string
	// The silent turn — it matches the state in which the rule is already kept.
	quiet: string
	// The hook command that delivers it; absent reads as `PRETOOL_GUARD`.
	entry?: string
}

// Every row here — batching and investigation included — is delivered by the one `PreToolUse`
// process (`scripts/hooks/pretool-guard.ts`).
const PRETOOL_GUARD = 'pnpm josh pretool:guard'

// `id` keys the rule's own refusal record, so one rule firing never spends another's budget.
interface DeliveredRule {
	id: string
	is_trigger: (call: GuardedCall, context: HookContext) => boolean
	// The only text that reaches the model: the instruction and the pointer.
	reason: string
	about: RuleAbout
	// A stand-down when an earlier act on the tail already satisfied the rule; checked first, so a
	// satisfied call spends no record. `run` names the session, for a stand-down that outlives the tail.
	already_satisfied?: (tail: string, call: GuardedCall, run: GuardRun) => boolean
	// For a rule that binds on every occurrence instead of once per run. `at_ms` is this row's own last
	// refusal, so an immediate reissue can be let through.
	decide?: (call: GuardedCall, run: GuardRun, can_record: boolean, at_ms: number) => boolean
	// What keeping the rule looks like, for `rule-value.ts`; absent reads as unmeasured, not as a score.
	keeps?: CallTest
	// The occasion the rule governs, for a row whose trigger is the violation itself (else `is_trigger`
	// would only count runs that broke it).
	reaches?: CallTest
	// The call made right, for a row `guard-remedy.ts` classes as a rewrite: `rule-rewrite.ts` runs it
	// in place of the refusal. `undefined` where this call has no mechanical fix, so it is refused.
	rewrite?: CallRewrite
	// The note a hook attaches where it rewrites a violating call instead of refusing it, so
	// `rule-value.ts` counts the rewrite as this row's delivery.
	rewrite_note?: string
	// Openings the reason had before it was reworded, so `rule-value.ts` still credits a refusal
	// delivered with the old text while those transcripts remain in its window.
	former_reasons?: ReadonlyArray<string>
	// The reasons a Stop hook sends a turn back with on this row's behalf, so `rule-value.ts` counts
	// that block as this row's refusal.
	stop_reasons?: ReadonlyArray<string>
}

// Scored but possibly delivered by its own guard inside `pretool-guard.ts` (batching, investigation) — joining `DELIVERED_RULES`
// would refuse one violation twice — so `is_trigger` is optional here.
type MeasuredRule = Omit<DeliveredRule, 'is_trigger'> & {
	is_trigger?: DeliveredRule['is_trigger']
}

const { is_issue_filing, on_bash_command } = bash_triggers

const { SHELL_BODY_REASON, carries_a_body, is_shell_evaluated_body, keeps_body_safe } =
	shell_body_trigger

// Order matters only where triggers overlap (see `delivery`); the notes below name each overlap.
const DELIVERED_RULES: ReadonlyArray<DeliveredRule> = [
	// First: a third-party write is stopped before the first-party filing rows count anything.
	third_party_write.ROW,
	// Before every first-party row: a credential is refused whatever the call's other faults, and the
	// commands those rows point at run the same scan in-process.
	credential_body.ROW,
	// The direct call only. The filing cap, the WIP cap and the fold question are `issue:file`'s own
	// steps, so no row gates them.
	direct_filing.ROW,
	// An interactive session's `issue:file` the person did not ask for; unattended runs never fire it.
	unasked_filing.ROW,
	// An asked filing that leaves a branch this session briefed out of it.
	split_filing.ROW,
	// Before the body rows: a comment posted by hand is refused whatever its body, and the command it
	// points at takes the body by path, so the body rows have nothing left to say.
	direct_issue_comment.ROW,
	// The comment through `issue:comment`: a `--from-user` relay quotes the person.
	from_user_quote.ROW,
	// Before `issue-comments`, whose rewrite would add the unfiltered comments to the same read.
	direct_issue_read.ROW,
	issue_comments.ROW,
	{
		id: 'shell-body',
		is_trigger: on_bash_command(is_shell_evaluated_body),
		reason: SHELL_BODY_REASON,
		keeps: on_bash_command(keeps_body_safe),
		reaches: on_bash_command(carries_a_body),
		about: {
			title: 'No body on the shell',
			brief:
				'`--body "…"` / `-f body="…"` holding a backtick or `$` → put the body in a file and pass `--body-file <path>`',
			topic: '`shell-body.md`',
			fires:
				'a double-quoted body value (`-f body="…"` / `-f "body=…"` / `--body "…"` / `--notify-message "…"`) carrying a backtick or `$`',
			quiet: 'the shell does not evaluate the body',
		},
	},
	// Before `piped-verification`, whose rewrite would run under `pipefail` a check that must not run.
	round_one_check_related.ROW,
	repeat_check_related.ROW,
	{
		id: 'piped-verification',
		is_trigger: on_bash_command(piped_verification.is_masked_verification),
		reason: piped_verification.PIPED_VERIFICATION_REASON,
		keeps: on_bash_command(piped_verification.keeps_verdict_intact),
		reaches: on_bash_command(piped_verification.runs_verification),
		// A masking whose filter reads to the end is rewritten under `pipefail`, never refused.
		rewrite: piped_verification.pipefail_input,
		rewrite_note: piped_verification.PIPEFAIL_NOTE,
		about: {
			title: 'Piped verification',
			brief:
				'`pnpm josh gate | tail` (a josh check into a pipe) → run it with no pipe and read its last verdict line',
			topic: '`output-bounds.md`',
			fires:
				'a pass/fail josh check (`gate` / `check*` / `lint*` / `cspell*` / `test*` / `eval` / `overrides` / `ranges` / `run:chain` / `run:handoff` / `wip:finish`) in front of a pipe — rewritten under `set -o pipefail` when every filter reads to the end (`tail`, a full-reading `grep`, `cut`, `sort`, `uniq`, `wc`, `tee`, an `awk` / `sed` that cannot exit early and carries no `<` / `>` / `&`), refused otherwise',
			quiet: 'the exit code reaches the caller — a failure reads as a failure',
		},
	},
	{
		id: 'early-heartbeat',
		is_trigger: on_bash_command(early_heartbeat.is_wait_timer),
		reason: early_heartbeat.EARLY_HEARTBEAT_REASON,
		decide: early_heartbeat.decide,
		keeps: on_bash_command(early_heartbeat.is_progress_watch),
		reaches: on_bash_command(early_heartbeat.waits_for_progress),
		about: {
			title: 'Early progress report',
			brief:
				'`sleep N` / `echo` only to wait → start `pnpm josh run:progress --wait --interval <minutes>` in the background',
			topic:
				'`.claude/skills/workflow-commands/progress-watcher.md` → "Progress while the run is quiet"',
			fires:
				'a `Bash` whose only purpose is waiting (`sleep` alone, or `echo` / `:` / `date`) while a timer is live or before the interval. Every occurrence',
			quiet:
				"no hand-made wait timer — `run:progress` holds the one clock; a dispatched lane child, which runs no watcher and waits with the Stop hook's `pnpm josh wait`",
		},
	},
	// Before `run-tail`: whether to commit at all is decided before how to push.
	test_declared_commit.ROW,
	// Before `run-tail`, so a lane child goes straight to `ship --detach` instead of through both.
	lane_background.ROW,
	run_tail_rule.ROW,
	// Reads the lane name and the cut record. Once per run, not `decide`: taking the cut ends the
	// process, and the verdicts that leave a run at the gate all need the reissue through. `reaches`
	// tells the cutting run from the resumed one by the run's calls. Overlaps `piped-verification`
	// safely: that row speaks first and this one delivers on the reissue.
	{
		id: 'pre-gate-cut',
		is_trigger: on_bash_command(pre_gate_cut.is_uncut_gate_in),
		reason: pre_gate_cut.PRE_GATE_CUT_REASON,
		keeps: on_bash_command(pre_gate_cut.takes_the_cut),
		reaches: pre_gate_cut.reaches_the_pre_gate_boundary,
		about: {
			title: 'The cut before the gate',
			brief:
				'`pnpm josh gate` in an uncut lane → `pnpm josh run:cut <N>` first; on `cut`, end the turn',
			topic: '`.claude/skills/workflow-commands/pre-gate-cut.md`',
			fires:
				'`pnpm josh gate` (`josh ga`) in a lane work tree whose `JOSH_LANE_CHILD` names the Issue and has no cut record',
			quiet: 'outside a lane, no marker (a person in the lane), or already cut',
		},
	},
	lane_park.ROW,
	agent_model.ROW,
	investigator_foreground.ROW,
	reviewer_foreground.ROW,
	design_foreground.ROW,
	// After `agent-model`, its one overlap (an unnamed `general-purpose` on Fable): `model` fixes both.
	consultation_investigation.ROW,
	consultation_investigation.CODEX_ROW,
	consultation_handoff.ROW,
	// A `TaskStop` call on the consultation main line; disjoint from every other row.
	unordered_stop.ROW,
	lane_carry_conflict.ROW,
	// A one-command run `test:related` carries is rewritten to it on `lane-direct-tool`'s reading, which
	// imports this row's module, so the rewrite is joined here rather than in the row.
	// Before `timed-rerun` and `lane-direct-tool`, its overlaps (a timed or lane `vitest run`):
	// `test:related` replaces the direct run, so neither the record nor the reservation comes first. A lane
	// child's plain `vitest run` never reaches this order: `lane-direct-tool`'s rewrite runs before
	// judgment (`rule-rewrite.ts`), and this row is silent on the `reserved-run` it produces.
	{
		...direct_vitest_run.ROW,
		rewrite: lane_direct_tool.test_related_input,
		rewrite_note: direct_vitest_run.TEST_RELATED_NOTE,
	},
	// Before `lane-direct-tool`, its one overlap (a timed tool in a lane): the record is the right first
	// act, and `lane-direct-tool` delivers on the reissue of a `time`-prefixed tool.
	timed_rerun.ROW,
	lane_direct_tool.ROW,
	lane_spilled_read.ROW,
	// Disjoint from `run-tail` by the `-y` flag.
	josh_git_bare.ROW,
	// The Bash-string gaps the deny glob cannot express, read by argv; `delivered-rules-bash.test.ts`
	// pins that no two rows claim one command.
	git_force.ROW,
	worktree_guard.ROW,
	...file_edit_rows.SHELL_ROWS,
	...permission_guards.ROWS,
	poll_loop.ROW,
	poll_loop.STARTED_CHILD_ROW,
	// After the safety rows: a harmless read is steered only once nothing on the line is refused.
	direct_git_status.ROW,
	// Before `rule-body`, its one overlap: the cut is the right first act, and `rule-body` delivers on
	// the reissue in the fresh process.
	implementation_cut.ROW,
	// Before `rule-body`, its one overlap (a whole-file `Write` of a rule document): the right tool is
	// chosen before the placement questions are asked of its text.
	file_edit_rows.REWRITE_ROW,
	delivered_rules_guard.call_only(rule_body_guard.ROW),
	...oracle_consulted.ROWS,
]

const ALONE_IN_TURN = 1

// Kept: a call the guard could refuse went out beside siblings.
function batches_the_turn(call: GuardedCall, turn: ReadonlyArray<GuardedCall>): boolean {
	return time_batch_guard.is_guarded_call(call) && turn.length > ALONE_IN_TURN
}

// No `is_trigger`: a refusal depends on the turns behind a call, so the recorded refusal is the trigger.
const BATCHING_RULE: MeasuredRule = {
	id: time_batch_guard.ROW_ID,
	reason: time_batch_guard.REASON,
	keeps: batches_the_turn,
	reaches: time_batch_guard.is_guarded_call,
	about: {
		title: 'Turn batching',
		brief:
			"a 3rd single-call turn in a row → send the calls that don't need each other's result in one message",
		topic: '`turn-batching.md`',
		fires:
			'the `Bash` / `Edit` / `Read` after three single-call turns in a row; fires **again** every three more such turns',
		quiet: 'calls per round trip above the floor',
	},
}

// A row reads the call alone, so its paths resolve against this process's checkout until the rows take
// the per-call context (joshuafolkken/kit#6973).
function is_investigation_read(call: GuardedCall): boolean {
	return investigation_reads.is_refusable_call(call)
}

// No `is_trigger`, as for batching. No `keeps`: any dispatch would read as compliance, so it is left
// unmeasured — `pnpm josh time`'s `Investigation reads:` block is the compliance reading.
const INVESTIGATION_RULE: MeasuredRule = {
	id: 'investigation',
	reason: investigation_reads.REASON,
	reaches: is_investigation_read,
	about: {
		title: 'Investigation delegation threshold',
		brief:
			'a 3rd file read but not edited, or a 3rd search turn → dispatch `investigator` with `run_in_background: false`',
		topic: '`delegation.md`',
		fires:
			'the `Read` / `Bash` that makes the 3rd distinct file read but not yet edited, or the 3rd search turn; fires **again** once reads pile up to the threshold again',
		quiet:
			'reads under the threshold — nothing to delegate yet — or a `run:handoff kickoff` child whose brief declares its investigation done',
	},
}

const MEASURED_RULES: ReadonlyArray<MeasuredRule> = [
	...DELIVERED_RULES,
	BATCHING_RULE,
	INVESTIGATION_RULE,
	// Delivered by `stop:guard`; listed here so `rule:value` counts its refusals.
	concise_reply.ROW,
	reply_close.ROW,
]

const { SWITCH_ENV_KEY, guard_of } = delivered_rules_guard

const GUARDS = new Map(DELIVERED_RULES.map((rule) => [rule.id, guard_of(rule)]))

// Exposed for the suite, whose records land in the shared temp directory and must be cleared.
function delivery_path(rule_id: string, transcript_path: string): string {
	return GUARDS.get(rule_id)?.refusal_path(transcript_path) ?? ''
}

// The first entry whose delivery fires wins. An overlap is admissible only when the losing rule is
// still right one reissue later; stamps are keyed per id, so it is delivered then.
function delivery(
	raw_payload: string,
	now_ms: number,
	context: HookContext = hook_context.from_process(),
): string | undefined {
	for (const [id, guard] of GUARDS) {
		const reason = guard.refusal(raw_payload, { now_ms, context })

		if (reason !== undefined) {
			refusal_rule_id.note(reason, id)

			return reason
		}
	}

	return undefined
}

function is_enabled(): boolean {
	return hook_decision.is_switch_enabled(SWITCH_ENV_KEY)
}

const delivered_rules = {
	DELIVERED_RULES,
	EARLY_HEARTBEAT_REASON: early_heartbeat.EARLY_HEARTBEAT_REASON,
	FILE_BODY_REASON: file_edit_rows.FILE_BODY_REASON,
	DIRECT_FILING_REASON: direct_filing.DIRECT_FILING_REASON,
	GIT_FORCE_REASON: git_force.GIT_FORCE_REASON,
	ISSUE_COMMENTS_REASON: issue_comments.ISSUE_COMMENTS_REASON,
	LANE_PARK_REASON: lane_park.LANE_PARK_REASON,
	MEASURED_RULES,
	PIPED_VERIFICATION_REASON: piped_verification.PIPED_VERIFICATION_REASON,
	POLL_LOOP_REASON: poll_loop.POLL_LOOP_REASON,
	PRE_GATE_CUT_REASON: pre_gate_cut.PRE_GATE_CUT_REASON,
	PRETOOL_GUARD,
	RUN_TAIL_REASON: run_tail_rule.RUN_TAIL_REASON,
	SHELL_BODY_REASON,
	SWITCH_ENV_KEY,
	THIRD_PARTY_WRITE_REASON: third_party_write.THIRD_PARTY_WRITE_REASON,
	WORKTREE_MUTATION_REASON: worktree_guard.WORKTREE_MUTATION_REASON,
	delivery,
	delivery_path,
	is_body_only_issue_read: issue_comments.is_body_only_issue_read,
	is_enabled,
	is_issue_filing,
}

export type { CallRewrite, DeliveredRule, MeasuredRule, RuleAbout }
export { delivered_rules }
