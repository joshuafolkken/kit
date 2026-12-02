import { check_reuse } from '#scripts/gate/check-reuse'
import { gate_tree } from '#scripts/gate/gate-tree'
import { review_attest } from '#scripts/review/review-attest'
import { review_checkout } from '#scripts/review/review-checkout'
import { review_record } from '#scripts/review/review-record'
import { review_record_cli } from '#scripts/review/review-record-cli'
import { review_reviewed_tree } from '#scripts/review/review-reviewed-tree'
import { review_round_one_blobs } from '#scripts/review/review-round-one-blobs'
import { review_stamps } from '#scripts/review/review-stamps'
import { run_ship_body_draft } from '#scripts/run/ship/run-ship-body-draft'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { wip_verdict_carry } from './wip-verdict-carry'
import { wip_verdict_here } from './wip-verdict-here'
import { wip_verdict_moved } from './wip-verdict-moved'
import { wip_verdict_record, type VerdictRecord } from './wip-verdict-record'

// joshuafolkken/kit#9302: the branch's newest record carried across a `main` merge.

const ISSUE = '42'
const TAKEN_AT = '2026-11-30T00:00:00.000Z'
const CHECKOUT = { root: '/lane', branch: '42-lane', head: 'c'.repeat(40) }
const GATE_TREE = { files: { 'a.ts': 'digest' }, base: 'base' }
const IDENTITY = { tree: 'a'.repeat(40), inputs: 'inputs', branch: 'wip/x' }
const RECORD: VerdictRecord = {
	...IDENTITY,
	tree: 'b'.repeat(40),
	base: 'd'.repeat(40),
	gate: { taken_at: TAKEN_AT, checks: ['lint', 'test', 'cspell'] },
	review: { rounds: 1, findings: [] },
	created_at: TAKEN_AT,
}
const CROSSING = { moved: ['docs/x.md', 'docs/y.md'], rerun: ['cspell'] }
const NO_RECORD = 'no record for tree aaaaaaaaaaaa'

function spy_writers(): void {
	vi.spyOn(review_record_cli, 'run').mockResolvedValue(0)
	vi.spyOn(review_reviewed_tree, 'record').mockResolvedValue()
	vi.spyOn(review_stamps.round_one_stamp, 'write').mockReturnValue('')
	vi.spyOn(review_stamps.gate_stamp, 'write').mockReturnValue('')
	vi.spyOn(check_reuse, 'write_green_labels').mockReturnValue()
	vi.spyOn(review_attest, 'record_carried').mockReturnValue()
	vi.spyOn(review_attest, 'drop_code').mockReturnValue()
	vi.spyOn(run_ship_body_draft, 'note').mockResolvedValue(true)
}

function spy_checkout(): void {
	vi.spyOn(review_checkout, 'read_checkout').mockResolvedValue(CHECKOUT)
	vi.spyOn(review_attest, 'is_attested_on').mockReturnValue(false)
	vi.spyOn(review_attest, 'is_vouched_on').mockReturnValue(false)
	vi.spyOn(review_attest, 'read_pointer').mockReturnValue(undefined)
	vi.spyOn(review_stamps.reviewed_stamp, 'read').mockReturnValue({
		...GATE_TREE,
		taken_at: TAKEN_AT,
	})
	vi.spyOn(review_stamps.reviewed_stamp, 'remove').mockReturnValue()
}

beforeEach(() => {
	vi.spyOn(console, 'info').mockReturnValue()
	spy_checkout()
	vi.spyOn(wip_verdict_here, 'read_identity').mockResolvedValue({ identity: IDENTITY })
	vi.spyOn(wip_verdict_record, 'read').mockReturnValue({ miss: NO_RECORD })
	vi.spyOn(wip_verdict_record, 'latest_for').mockReturnValue(RECORD)
	vi.spyOn(wip_verdict_moved, 'cross').mockResolvedValue({ crossing: CROSSING })
	vi.spyOn(review_record, 'check').mockResolvedValue({ status: 'missing', issue: Number(ISSUE) })
	vi.spyOn(gate_tree, 'read_gate_tree').mockResolvedValue(GATE_TREE)
	vi.spyOn(review_round_one_blobs, 'capture').mockReturnValue({})
	spy_writers()
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('wip_verdict_carry.carry — across a main merge', () => {
	it('re-runs only the touched checks and keeps the review', async () => {
		await wip_verdict_carry.carry(ISSUE, IDENTITY.branch)

		expect(wip_verdict_moved.cross).toHaveBeenCalledWith(RECORD, IDENTITY.tree)
		expect(check_reuse.write_green_labels).toHaveBeenCalledWith(['lint', 'test'], GATE_TREE)
		expect(review_stamps.gate_stamp.write).not.toHaveBeenCalled()
		expect(review_attest.record_carried).toHaveBeenCalledOnce()
	})

	it('prints and notes what was skipped and what re-runs', async () => {
		await wip_verdict_carry.carry(ISSUE, IDENTITY.branch)

		const line = vi.mocked(console.info).mock.calls[0]?.[0]

		expect(line).toBe(
			'wip verdict: reused tree bbbbbbbbbbbb across a main merge of 2 files (review rounds) — skipped: lint, test (no input moved) — re-run: cspell (an input moved) and every check with no declared inputs',
		)
		expect(run_ship_body_draft.note).toHaveBeenCalledWith(ISSUE, line)
	})
})

describe('wip_verdict_carry.carry — no carry across a main merge', () => {
	it('carries nothing when the merge moved more than main brought', async () => {
		vi.mocked(wip_verdict_moved.cross).mockResolvedValue({ miss: 'a.ts moved outside main' })

		await wip_verdict_carry.carry(ISSUE, IDENTITY.branch)

		expect(console.info).toHaveBeenCalledWith(
			`wip verdict: not reused — ${NO_RECORD}; across main: a.ts moved outside main`,
		)
		expect(check_reuse.write_green_labels).not.toHaveBeenCalled()
	})

	it('never crosses from a record of other inputs', async () => {
		vi.mocked(wip_verdict_record.latest_for).mockReturnValue({ ...RECORD, inputs: 'other' })

		await wip_verdict_carry.carry(ISSUE, IDENTITY.branch)

		expect(wip_verdict_moved.cross).not.toHaveBeenCalled()
		expect(console.info).toHaveBeenCalledWith(`wip verdict: not reused — ${NO_RECORD}`)
	})

	it('keeps the run line when the draft cannot take it', async () => {
		vi.mocked(run_ship_body_draft.note).mockRejectedValue(new Error('no git directory'))

		await expect(wip_verdict_carry.carry(ISSUE, IDENTITY.branch)).resolves.toBeUndefined()
		expect(console.info).toHaveBeenCalledOnce()
	})
})
