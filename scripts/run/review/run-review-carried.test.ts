import { randomBytes } from 'node:crypto'
import { followup_review_gates } from '#scripts/followup/followup-review-gates'
import { check_reuse } from '#scripts/gate/check-reuse'
import { gate_tree } from '#scripts/gate/gate-tree'
import { git_command } from '#scripts/git/git-command'
import { issue_watch_gate } from '#scripts/issue/issue-watch-gate'
import type { JoshResult } from '#scripts/josh/josh-run'
import { stamp_file } from '#scripts/josh/stamp-file'
import { lane_ledger_write_chain_stage } from '#scripts/lane/lane-ledger-write-chain-stage'
import { lane_session_broker } from '#scripts/lane/lane-session-broker'
import { review_attest, type ReviewSlot } from '#scripts/review/review-attest'
import { review_brief_cli } from '#scripts/review/review-brief-cli'
import { review_checkout } from '#scripts/review/review-checkout'
import { review_final_round } from '#scripts/review/review-final-round'
import { review_interaction } from '#scripts/review/review-interaction'
import { review_pair } from '#scripts/review/review-pair'
import { review_record } from '#scripts/review/review-record'
import { review_record_cli } from '#scripts/review/review-record-cli'
import { review_record_store } from '#scripts/review/review-record-store'
import { review_reviewed_tree } from '#scripts/review/review-reviewed-tree'
import { review_round_one_blobs } from '#scripts/review/review-round-one-blobs'
import { review_round_reuse } from '#scripts/review/review-round-reuse'
import { review_stamps } from '#scripts/review/review-stamps'
import { run_step_section } from '#scripts/run/step/run-step-section'
import { wip_verdict_carry } from '#scripts/run/wip-verdict/wip-verdict-carry'
import { wip_verdict_here } from '#scripts/run/wip-verdict/wip-verdict-here'
import { wip_verdict_record } from '#scripts/run/wip-verdict/wip-verdict-record'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_chain } from './run-chain'
import { GATE_GREEN } from './run-review'
import { run_review_cli } from './run-review-cli'
import { run_review_early_push } from './run-review-early-push'
import { run_review_join_read } from './run-review-join-read'
import { run_review_open_refusal } from './run-review-open-refusal'
import { run_review_pinned_join } from './run-review-pinned-join'
import { run_review_steps } from './run-review-steps'

vi.mock('#scripts/review/review-level-here', () => ({
	review_level_here: { LOW_LINE: 'low: no review', is_low: async () => false },
}))

// joshuafolkken/kit#9284: a carried review lost its mark as soon as the chain reached `run:review`. The
// carry, the open and the checks after them share real stamps here, keyed on a random fake root.

const ISSUE = 9284
const TAKEN_AT = '2020-01-01T00:00:00.000Z'
const BRANCH = '9284-lane'
const WIP_BRANCH = 'wip/x'
const TREE = { files: { 'a.ts': 'digest' }, base: 'base' }
const IDENTITY = { tree: 'a'.repeat(40), inputs: 'inputs', branch: WIP_BRANCH }
const INTERACTION_DUE = 'Only the interaction review is due'
const FINDING = 'fixed bug-risks:high:a.ts:1'
const LEDGER =
	'- rb:2026-11-30 | #9284\n- rf:bug-risks | high | a.ts:1 | 2026-11-30 | #9284 | fixed'
const { CODE, INTERACTION } = review_attest.REVIEW_SLOT

const state = { root: '', opened: [] as Array<ReviewSlot>, stderr: [] as Array<string> }

function checkout_of(root: string): { root: string; branch: string; head: string } {
	return { root, branch: BRANCH, head: 'c'.repeat(40) }
}

function slot_paths(
	_root: string,
	slot: ReviewSlot = CODE,
): ReturnType<typeof lane_session_broker.review_paths> {
	const brief = stamp_file.stamp_path(`josh-carried-test-brief-${slot}-`, state.root)
	const findings = stamp_file.stamp_path(`josh-carried-test-findings-${slot}-`, state.root)

	return { brief, findings, log: '' }
}

function spy_here(): void {
	vi.spyOn(git_command, 'branch').mockResolvedValue(BRANCH)
	vi.spyOn(git_command, 'repository_root').mockResolvedValue(state.root)
	vi.spyOn(review_checkout, 'read_checkout').mockResolvedValue(checkout_of(state.root))
	vi.spyOn(gate_tree, 'read_gate_tree').mockResolvedValue(TREE)
	vi.spyOn(lane_session_broker, 'review_paths').mockImplementation(slot_paths)
	vi.spyOn(review_record_store, 'read_kept').mockResolvedValue(LEDGER)
	vi.spyOn(issue_watch_gate, 'review_refusal_here').mockResolvedValue(undefined)
}

function spy_record(): void {
	const record = {
		...IDENTITY,
		gate: { taken_at: TAKEN_AT, checks: ['lint'] },
		review: { rounds: 2, findings: [FINDING] },
		created_at: TAKEN_AT,
	}

	vi.spyOn(wip_verdict_here, 'read_identity').mockResolvedValue({ identity: IDENTITY })
	vi.spyOn(wip_verdict_record, 'read').mockReturnValue({ record })
	vi.spyOn(review_record_cli, 'run').mockResolvedValue(0)
	vi.spyOn(review_record, 'check')
		.mockResolvedValue({ status: 'ok', issue: ISSUE })
		.mockResolvedValueOnce({ status: 'missing', issue: ISSUE })
}

function spy_stamps(): void {
	vi.spyOn(review_stamps.reviewed_stamp, 'read').mockReturnValue({ ...TREE, taken_at: TAKEN_AT })
	vi.spyOn(review_stamps.reviewed_stamp, 'remove').mockReturnValue()
	vi.spyOn(review_reviewed_tree, 'record').mockResolvedValue()
	vi.spyOn(review_round_one_blobs, 'capture').mockReturnValue({})
	vi.spyOn(review_stamps.round_one_stamp, 'write').mockReturnValue('')
	vi.spyOn(review_stamps.round_one_stamp, 'read').mockReturnValue(undefined)
	vi.spyOn(review_stamps.gate_stamp, 'write').mockReturnValue('')
	vi.spyOn(check_reuse, 'write_green_labels').mockReturnValue()
}

function spy_gate(): void {
	vi.spyOn(run_review_steps, 'launch_gate').mockReturnValue({
		kind: 'launched',
		pid: process.pid,
	})
	vi.spyOn(run_review_steps, 'mark_gate_starting').mockResolvedValue()
	vi.spyOn(run_review_steps, 'wait_for_gate_finish').mockResolvedValue(GATE_GREEN)
	vi.spyOn(run_review_steps, 'write_timing_start').mockReturnValue()
	vi.spyOn(run_review_pinned_join, 'launch_kept').mockResolvedValue(undefined)
	vi.spyOn(run_review_join_read, 'mark_due').mockReturnValue()
}

function spy_open(): void {
	vi.spyOn(run_step_section, 'print_once').mockReturnValue(0)
	vi.spyOn(run_review_open_refusal, 'refusal').mockResolvedValue(undefined)
	vi.spyOn(run_review_early_push, 'prepare').mockResolvedValue(false)
	vi.spyOn(review_interaction, 'reading').mockResolvedValue({ status: 'missing' })
	vi.spyOn(review_final_round, 'is_owed').mockReturnValue(false)
	vi.spyOn(review_final_round, 'read').mockReturnValue(undefined)
	vi.spyOn(review_final_round, 'is_open_here').mockResolvedValue(false)
	vi.spyOn(review_pair, 'offer').mockReturnValue(undefined)
	vi.spyOn(lane_ledger_write_chain_stage, 'record_chain_stage').mockResolvedValue()
}

// Mints the slot's real contract, so a code brief drops the mark exactly as the real one does.
function spy_brief(): void {
	vi.spyOn(review_brief_cli, 'scoped_refusal').mockResolvedValue(undefined)
	vi.spyOn(review_brief_cli, 'run_to').mockImplementation(async (argv, emit) => {
		const slot = argv.includes('--interaction') ? INTERACTION : CODE

		review_attest.record_target(checkout_of(state.root), state.root, slot)
		state.opened.push(slot)
		emit(`${slot} brief`)

		return 0
	})
}

beforeEach(() => {
	state.root = `/josh-review-carried-chain/${randomBytes(8).toString('hex')}`
	state.opened = []
	state.stderr = []
	spy_here()
	spy_record()
	spy_stamps()
	spy_gate()
	spy_open()
	spy_brief()
})

beforeEach(() => {
	vi.spyOn(console, 'info').mockReturnValue()
	vi.spyOn(process.stdout, 'write').mockReturnValue(true)
	vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
		state.stderr.push(String(chunk))

		return true
	})
})

afterEach(() => {
	review_attest.clear(state.root)

	for (const slot of review_attest.REVIEW_SLOTS) {
		const { brief, findings } = slot_paths(state.root, slot)

		stamp_file.remove_stamp(brief)
		stamp_file.remove_stamp(findings)
	}

	vi.restoreAllMocks()
})

async function run_stage(argv: ReadonlyArray<string>): Promise<JoshResult> {
	return { code: await run_review_cli.run(argv.slice(1)), out: '' }
}

async function chain_review(): Promise<void> {
	const stages = run_chain.review_stages([], false).slice(-1)
	const { stop } = await run_chain.run_stages(stages, String(ISSUE), vi.fn(), run_stage)

	expect(stop).toBeUndefined()
}

async function carry(): Promise<void> {
	await wip_verdict_carry.carry(String(ISSUE), WIP_BRANCH)
}

function is_vouched(): boolean {
	return review_attest.is_vouched_on(checkout_of(state.root), TAKEN_AT, state.root)
}

describe('run:chain after a carried review', () => {
	it('keeps the mark and opens only the interaction brief (ac-b95e7e32, ac-baec1fe3)', async () => {
		await carry()
		await chain_review()

		expect(state.opened).toStrictEqual([INTERACTION])
		expect(review_attest.read_pointer(state.root)).toBeUndefined()
		expect(is_vouched()).toBe(true)
		expect(state.stderr.join('')).toContain(INTERACTION_DUE)
	})

	it('opens no brief once the interaction review is recorded', async () => {
		vi.mocked(review_interaction.reading).mockResolvedValue({ status: 'ok' })
		await carry()
		await chain_review()

		expect(state.opened).toStrictEqual([])
		expect(state.stderr.join('')).toContain('no code brief was opened')
		expect(state.stderr.join('')).not.toContain(INTERACTION_DUE)
	})
})

describe('run:chain with no carried review that stands (ac-bb2989ee)', () => {
	it('opens the code brief without a mark', async () => {
		await chain_review()

		expect(state.opened).toStrictEqual([CODE, INTERACTION])
	})

	it.each([
		['the tree moved', { ...TREE, files: { 'a.ts': 'moved' } }],
		['the base moved', { ...TREE, base: 'moved' }],
	])('opens the code brief once %s', async (_name, moved) => {
		await carry()
		vi.mocked(gate_tree.read_gate_tree).mockResolvedValue(moved)
		await chain_review()

		expect(state.opened).toStrictEqual([CODE, INTERACTION])
		expect(is_vouched()).toBe(false)
	})
})

describe('the review checks after the chain (ac-1c145de9)', () => {
	it('reuse the carried round at the ship and pass at followup', async () => {
		vi.mocked(review_interaction.reading).mockResolvedValue({ status: 'ok' })
		await carry()
		await chain_review()

		expect(await review_round_reuse.is_reusable_here(ISSUE)).toBe(true)
		await expect(followup_review_gates.assert_review_attested(true)).resolves.toBeUndefined()
	})

	it('still stop at followup on an unattested interaction review', async () => {
		await carry()
		await chain_review()

		await expect(followup_review_gates.assert_review_attested(true)).rejects.toThrow(
			review_attest.MISSING_REASON,
		)
	})
})

describe('a carry lost to the code brief the chain opened (ac-ed06e700)', () => {
	it('is made again by the same carry, recording the round once', async () => {
		await carry()
		review_attest.record_target(checkout_of(state.root), state.root)
		expect(is_vouched()).toBe(false)

		await carry()

		expect(is_vouched()).toBe(true)
		expect(review_record_cli.run).toHaveBeenCalledOnce()
	})
})
