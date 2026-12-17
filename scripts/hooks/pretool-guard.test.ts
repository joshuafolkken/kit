import { closeSync, openSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import type { GuardOutcome } from '#scripts/josh/hook-decision'
import { delivered_rules } from '#scripts/rules/delivered-rules'
import { issue_comments } from '#scripts/rules/issue-comments'
import { piped_verification } from '#scripts/rules/piped-verification'
import { rule_rewrite } from '#scripts/rules/rule-rewrite'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pretool_guard, pretool_outcome, pretool_outcome_async } from './pretool-guard'
import { shell_rules_notice } from './shell-rules-notice'
import { step_zero_notice } from './step-zero-notice'

// The watcher guard is the one composed rule that reads off disk, so it is mocked here to pin the
// composition — that a stale-watcher reason fills a clear verdict, and that a synchronous refusal wins
// over it (joshuafolkken/kit#2353). Its own detection is pinned in `run-watcher-hook.test.ts`.
vi.mock('#scripts/hooks/lane-plan-guard', () => ({
	lane_plan_guard: { reason: vi.fn().mockReturnValue(undefined) },
}))

vi.mock('#scripts/run/watcher/run-watcher-hook', () => ({
	run_watcher_hook: { watcher_hook_reason: vi.fn().mockResolvedValue(undefined) },
}))

vi.mock('#scripts/run/cut/run-parent-cut-hook', () => ({
	run_parent_cut_hook: {
		current_state: vi.fn(),
		parent_cut_reason: vi.fn().mockResolvedValue(undefined),
	},
}))

// The issue watch polls GitHub; its composition is pinned in `pretool-guard-issue-watch.test.ts`.
vi.mock('#scripts/issue/issue-watch-hook', () => ({
	issue_watch_hook: { watch_reason: vi.fn().mockResolvedValue(undefined) },
}))

vi.mock('#scripts/lane/lane-phase', () => ({
	lane_phase: { mark_implement: vi.fn().mockResolvedValue(undefined) },
}))

const { lane_phase } = await import('#scripts/lane/lane-phase')
const mark_implement = vi.mocked(lane_phase.mark_implement)
const { run_watcher_hook } = await import('#scripts/run/watcher/run-watcher-hook')
const watcher_hook_reason = vi.mocked(run_watcher_hook.watcher_hook_reason)
const { run_parent_cut_hook } = await import('#scripts/run/cut/run-parent-cut-hook')
const parent_cut_reason = vi.mocked(run_parent_cut_hook.parent_cut_reason)
const { lane_plan_guard } = await import('#scripts/hooks/lane-plan-guard')
const lane_plan_reason = vi.mocked(lane_plan_guard.reason)

const { combine_outcomes } = pretool_guard

beforeEach(() => {
	vi.stubEnv(agent_session_role.KEY, 'worker')
})

afterEach(() => {
	vi.unstubAllEnvs()
})

const BENIGN_COMMAND = 'ls'
const SHELL_BODY_COMMAND = 'pnpm josh notify --body="hi `date`"'
const SHELL_BODY_REASON = 'shell-evaluated body'
const WATCHER_STALE_REASON = 'watcher stale'
const PARENT_CUT_REASON = 'parent hand-off'
const LANE_PLAN_REASON = 'lane plan unrecorded'

function outcome(
	reason: string | undefined,
	notice: string | undefined,
	fault: string | undefined,
): GuardOutcome {
	return { reason, notice, fault }
}

const CLEAR = outcome(undefined, undefined, undefined)
const make_directory = temporary_directory()

// A real transcript file so the composed guards run their normal disk path rather than failing open,
// and a fresh one per case so the once-per-run stamp never dedupes one case against another.
function fresh_transcript(): string {
	const directory = make_directory('pretool-guard-')
	const transcript_path = path.join(directory, 'transcript.jsonl')

	writeFileSync(transcript_path, '{"type":"user"}\n')
	closeSync(openSync(transcript_path, 'r'))

	return transcript_path
}

function bash_call(command: string, transcript_path: string): string {
	return JSON.stringify({ tool_name: 'Bash', tool_input: { command }, transcript_path })
}

function payload_with_transcript(command: string): string {
	return bash_call(command, fresh_transcript())
}

// The same fresh transcript, carried by an `Edit` of a runtime file instead of a shell call.
function edit_payload_with_transcript(): string {
	const transcript_path = fresh_transcript()
	const file_path = path.join(process.cwd(), 'scripts/hooks/example.ts')

	return JSON.stringify({ tool_name: 'Edit', tool_input: { file_path }, transcript_path })
}

const RULE_REFUSAL = 'rule refused'
const batch_refused = outcome('batch refused', undefined, undefined)
const later_refused = outcome('later refused', undefined, undefined)
const batch_notice = outcome(undefined, 'whole-file notice', undefined)
const later_notice = outcome(undefined, 'lane-child notice', undefined)
const FAULT = 'stamp unwritable'
const later_fault = outcome(undefined, undefined, FAULT)
const BATCH_WARNING = 'single-call turn 2 of 3'
const INVESTIGATION_WARNING = 'file 2 of 3'

// The batching guard runs before the investigation guard, so taking the first notice alone hid the
// investigation warning on a call where both warned.
describe('combine_outcomes — warnings on the same call', () => {
	it('joins the batching and the investigation warning', () => {
		const batch_warning = outcome(undefined, BATCH_WARNING, undefined)
		const investigation_warning = outcome(undefined, INVESTIGATION_WARNING, undefined)

		expect(combine_outcomes([batch_warning, investigation_warning], undefined)).toEqual(
			outcome(undefined, `${BATCH_WARNING}\n\n${INVESTIGATION_WARNING}`, undefined),
		)
	})

	// The envelope prints `notice ?? fault`, so a fault left in its own field would vanish beside a warning.
	it("shows an earlier guard's fault beside a later guard's warning", () => {
		const warning = outcome(undefined, INVESTIGATION_WARNING, undefined)

		expect(combine_outcomes([later_fault, warning], undefined)).toEqual(
			outcome(undefined, `${FAULT}\n\n${INVESTIGATION_WARNING}`, FAULT),
		)
	})

	it('keeps the first refusal alone when another guard only warned', () => {
		expect(combine_outcomes([later_notice, batch_refused, later_refused], undefined)).toEqual(
			batch_refused,
		)
	})
})

describe('combine_outcomes', () => {
	it('shows the batch reason first, over any other refusal', () => {
		expect(combine_outcomes([batch_refused, later_refused], RULE_REFUSAL)).toEqual(batch_refused)
	})

	it('surfaces the rule refusal when no guard outcome refused', () => {
		expect(combine_outcomes([CLEAR, later_notice], RULE_REFUSAL)).toEqual(
			outcome(RULE_REFUSAL, undefined, undefined),
		)
	})

	it("lets a later guard's refusal win over an earlier guard's notice", () => {
		expect(combine_outcomes([batch_notice, later_refused], undefined)).toEqual(later_refused)
	})

	it('passes the batch notice and fault through when nothing refuses', () => {
		const batch_fault = outcome(undefined, undefined, 'could not read transcript')

		expect(combine_outcomes([batch_notice, CLEAR], undefined)).toEqual(batch_notice)
		expect(combine_outcomes([batch_fault, CLEAR], undefined)).toEqual(batch_fault)
	})

	// Every guard's notice or fault must remain visible (joshuafolkken/kit#3877).
	it("passes a later guard's notice and fault through when nothing earlier spoke", () => {
		expect(combine_outcomes([CLEAR, later_notice], undefined)).toEqual(later_notice)
		expect(combine_outcomes([CLEAR, later_fault], undefined)).toEqual(later_fault)
	})

	it("puts an earlier guard's notice before a later one's", () => {
		expect(combine_outcomes([batch_notice, later_notice], undefined)).toEqual(
			outcome(undefined, 'whole-file notice\n\nlane-child notice', undefined),
		)
	})
})

describe('pretool_outcome', () => {
	it.each(['scheduler', 'reviewer', undefined, 'unknown'])(
		'refuses runtime edits without worker authority: %s',
		async (role) => {
			vi.stubEnv(agent_session_role.KEY, role)
			const payload = edit_payload_with_transcript()
			const asynchronous = await pretool_outcome_async(payload)

			// joshuafolkken/kit#9520: the refusal carries the no-filing procedure on every turn.
			expect(pretool_outcome(payload).reason).toContain(
				agent_session_role.scope_line(undefined, undefined, true),
			)
			expect(asynchronous.reason).toBe(pretool_outcome(payload).reason)
		},
	)

	it('allows a benign call that trips none of the three guards', () => {
		expect(pretool_outcome(payload_with_transcript(BENIGN_COMMAND)).reason).toBeUndefined()
	})

	it('surfaces a rule-guard refusal through the one consolidated process', () => {
		const refusal = pretool_outcome(payload_with_transcript(SHELL_BODY_COMMAND))

		expect(refusal.reason).toContain(SHELL_BODY_REASON)
	})

	// joshuafolkken/kit#4864: a lane child's edit before its plan is recorded is refused here.
	it('surfaces the lane plan refusal on an edit', () => {
		lane_plan_reason.mockReturnValueOnce(LANE_PLAN_REASON)

		expect(pretool_outcome(edit_payload_with_transcript()).reason).toBe(LANE_PLAN_REASON)
	})
})

describe('pretool_outcome_async — the composed watcher guard', () => {
	afterEach(() => {
		watcher_hook_reason.mockReset()
		watcher_hook_reason.mockResolvedValue(undefined)
	})

	it('surfaces the watcher refusal on a call the synchronous guards cleared', async () => {
		watcher_hook_reason.mockResolvedValue(WATCHER_STALE_REASON)

		const refusal = await pretool_outcome_async(payload_with_transcript(BENIGN_COMMAND))

		expect(refusal.reason).toBe(WATCHER_STALE_REASON)
	})

	it('leaves a benign call clear when the watcher is fresh', async () => {
		const result = await pretool_outcome_async(payload_with_transcript(BENIGN_COMMAND))

		expect(result.reason).toBeUndefined()
	})

	it('keeps a synchronous refusal, without consulting the watcher', async () => {
		const refusal = await pretool_outcome_async(payload_with_transcript(SHELL_BODY_COMMAND))

		expect(refusal.reason).toContain(SHELL_BODY_REASON)
		expect(watcher_hook_reason).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#2994: the Step 0 reminder is the last layer, spoken only where nothing else did.
describe('pretool_outcome — the Step 0 reminder at Edit time', () => {
	afterEach(() => {
		watcher_hook_reason.mockReset()
		watcher_hook_reason.mockResolvedValue(undefined)
	})

	it('reminds on the first runtime edit of a session', async () => {
		const result = await pretool_outcome_async(edit_payload_with_transcript())

		expect(result).toEqual(outcome(undefined, step_zero_notice.NOTICE, undefined))
	})

	it('carries the reminder on the synchronous path the Codex adapter asks', () => {
		expect(pretool_outcome(edit_payload_with_transcript()).notice).toBe(step_zero_notice.NOTICE)
	})

	it('gives a shell call the shell rules rather than Step 0', async () => {
		const result = await pretool_outcome_async(payload_with_transcript(BENIGN_COMMAND))

		expect(result.notice).toBe(shell_rules_notice.NOTICE)
	})

	// joshuafolkken/kit#3444: the reminder's edit is the lane child's move from plan to code.
	it('marks each allowed runtime edit even after the reminder was spent', async () => {
		mark_implement.mockClear()
		const payload = edit_payload_with_transcript()

		await pretool_outcome_async(payload)
		await pretool_outcome_async(payload)
		await pretool_outcome_async(payload_with_transcript(BENIGN_COMMAND))

		expect(mark_implement).toHaveBeenCalledTimes(2)
	})

	it('lets an asynchronous refusal win over the reminder', async () => {
		watcher_hook_reason.mockResolvedValue(WATCHER_STALE_REASON)

		const result = await pretool_outcome_async(edit_payload_with_transcript())

		expect(result).toEqual(outcome(WATCHER_STALE_REASON, undefined, undefined))
	})
})

// joshuafolkken/kit#3996: the shell rules reach the first Bash call, and a refusal keeps their stamp.
describe('pretool_outcome — the shell rules at the first Bash call', () => {
	it('lets a refusal win and keeps the notice for the next clear call', () => {
		const transcript_path = fresh_transcript()
		const refused = pretool_outcome(bash_call(SHELL_BODY_COMMAND, transcript_path))
		const first = pretool_outcome(bash_call(BENIGN_COMMAND, transcript_path))
		const second = pretool_outcome(bash_call(BENIGN_COMMAND, transcript_path))

		expect(refused.notice).toBeUndefined()
		expect(first.notice).toBe(shell_rules_notice.NOTICE)
		expect(second.notice).toBeUndefined()
	})
})

// joshuafolkken/kit#2947: the parent hand-off guard is the second asynchronous rule, after the watcher.
describe('pretool_outcome_async — the composed parent hand-off guard', () => {
	afterEach(() => {
		watcher_hook_reason.mockReset()
		watcher_hook_reason.mockResolvedValue(undefined)
		parent_cut_reason.mockReset()
		parent_cut_reason.mockResolvedValue(undefined)
	})

	it('surfaces the parent hand-off refusal on a call everything else cleared', async () => {
		parent_cut_reason.mockResolvedValue(PARENT_CUT_REASON)

		const refusal = await pretool_outcome_async(payload_with_transcript(BENIGN_COMMAND))

		expect(refusal.reason).toBe(PARENT_CUT_REASON)
	})

	it('shows a stale watcher first, without consulting the parent guard', async () => {
		watcher_hook_reason.mockResolvedValue(WATCHER_STALE_REASON)
		parent_cut_reason.mockResolvedValue(PARENT_CUT_REASON)

		const refusal = await pretool_outcome_async(payload_with_transcript(BENIGN_COMMAND))

		expect(refusal.reason).toBe(WATCHER_STALE_REASON)
		expect(parent_cut_reason).not.toHaveBeenCalled()
	})

	it('keeps a synchronous refusal, without consulting the parent guard', async () => {
		const refusal = await pretool_outcome_async(payload_with_transcript(SHELL_BODY_COMMAND))

		expect(refusal.reason).toContain(SHELL_BODY_REASON)
		expect(parent_cut_reason).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#3570: a josh check piped to a filter that reads to the end runs under `pipefail`
// instead of being refused, and the guards judge the call that will actually run.
const PIPED_LINT = 'pnpm josh lint:related 2>&1 | tail -5'
const PIPED_HEAD = 'pnpm josh lint:related 2>&1 | head -5'
const DENY_DECISION = '"permissionDecision":"deny"'
const PERMISSION_DECISION = '"permissionDecision"'
const { PIPED_VERIFICATION_REASON, PIPEFAIL_NOTE } = piped_verification

function payload_on(transcript_path: string, command: string): string {
	return JSON.stringify({ tool_name: 'Bash', tool_input: { command }, transcript_path })
}

async function written(raw_payload: string): Promise<string> {
	const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

	await pretool_guard.respond(raw_payload)
	const text = write.mock.calls.map((call) => String(call[0])).join('')

	write.mockRestore()

	return text
}

describe('pretool_guard.respond — the pipefail rewrite', () => {
	it('rewrites a `| tail` check into `(set -o pipefail; …)`, deciding nothing, with the note attached', async () => {
		const envelope = await written(payload_with_transcript(PIPED_LINT))

		expect(envelope).not.toContain(PERMISSION_DECISION)
		expect(envelope).toContain(JSON.stringify(`(set -o pipefail; ${PIPED_LINT})`))
		expect(envelope).toContain(JSON.stringify(PIPEFAIL_NOTE).slice(1, -1))
	})

	it('still refuses a `| head` check, and the rewrite before it spent no delivery', async () => {
		const transcript_path = fresh_transcript()

		await written(payload_on(transcript_path, PIPED_LINT))
		const envelope = await written(payload_on(transcript_path, PIPED_HEAD))

		expect(envelope).toContain(DENY_DECISION)
		expect(envelope).toContain(JSON.stringify(PIPED_VERIFICATION_REASON).slice(1, 40))
	})

	it('rewrites nothing while the rule guard is switched off', () => {
		vi.stubEnv(delivered_rules.SWITCH_ENV_KEY, 'off')
		const rewrite = rule_rewrite.rewrite(payload_with_transcript(PIPED_LINT))

		vi.unstubAllEnvs()

		expect(rewrite).toBeUndefined()
	})

	it('rewrites nothing for a call that runs no check', () => {
		expect(rule_rewrite.rewrite(payload_with_transcript('git log | tail'))).toBeUndefined()
	})
})

describe('pretool_guard.emit — the pipefail rewrite beside other guards', () => {
	it("lets another guard's refusal win over the rewrite", () => {
		const raw_payload = payload_with_transcript(PIPED_LINT)
		const rewrite = rule_rewrite.rewrite(raw_payload)
		const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

		pretool_guard.emit(raw_payload, outcome(SHELL_BODY_REASON, undefined, undefined), { rewrite })
		const envelope = write.mock.calls.map((call) => String(call[0])).join('')

		write.mockRestore()

		expect(rewrite).toBeDefined()
		expect(envelope).toContain(DENY_DECISION)
		expect(envelope).not.toContain('pipefail;')
	})

	// joshuafolkken/kit#3875: only the check is wrapped, and with no decision the rest of the line still
	// meets its own permission prompt.
	it('wraps a check chained beside another command and leaves the permission to the harness', async () => {
		const envelope = await written(payload_with_transcript(`${PIPED_LINT} && rm -r dist`))

		expect(envelope).not.toContain(PERMISSION_DECISION)
		expect(envelope).toContain(JSON.stringify(`(set -o pipefail; ${PIPED_LINT}) && rm -r dist`))
	})
})

const BODY_READ = 'gh api repos/o/r/issues/7 --jq .body'

describe('pretool_guard.respond — the issue-comments rewrite', () => {
	it("prepends the Issue's comments read to a body read, deciding nothing, with the note attached", async () => {
		const envelope = await written(payload_with_transcript(BODY_READ))

		expect(envelope).not.toContain(PERMISSION_DECISION)
		expect(envelope).toContain('gh api --paginate repos/o/r/issues/7/comments')
		expect(envelope).toContain(JSON.stringify(issue_comments.COMMENTS_NOTE).slice(1, -1))
	})

	it('still refuses a `gh issue view` body read', async () => {
		const envelope = await written(
			payload_with_transcript('gh issue view 7 --json title,body --jq .body'),
		)

		expect(envelope).toContain(DENY_DECISION)
	})
})
