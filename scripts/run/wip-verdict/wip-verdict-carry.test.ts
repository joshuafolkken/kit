import { check_reuse } from '#scripts/gate/check-reuse'
import { gate_tree } from '#scripts/gate/gate-tree'
import { review_attest } from '#scripts/review/review-attest'
import { review_carried } from '#scripts/review/review-carried'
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
import { wip_verdict_record, type VerdictRecord } from './wip-verdict-record'
import { wip_verdict_resume } from './wip-verdict-resume'

const ISSUE = '42'
const TAKEN_AT = '2026-11-30T00:00:00.000Z'
const CHECKOUT = { root: '/lane', branch: '42-lane', head: 'c'.repeat(40) }
const GATE_TREE = { files: { 'a.ts': 'digest' }, base: 'base' }
const VOUCHED = 'nothing to carry'
const FINDING = 'fixed bug-risks:high:a.ts:1'
const IDENTITY = { tree: 'a'.repeat(40), inputs: 'inputs', branch: 'wip/x' }
const RECORD: VerdictRecord = {
	...IDENTITY,
	gate: { taken_at: TAKEN_AT, checks: ['lint'] },
	review: { rounds: 2, findings: [FINDING] },
	created_at: TAKEN_AT,
}

function spy_reviewed_stamp(): void {
	const stamp = { ...GATE_TREE, taken_at: TAKEN_AT }

	vi.spyOn(review_stamps.reviewed_stamp, 'read').mockReturnValue(stamp)
	vi.spyOn(review_stamps.reviewed_stamp, 'remove').mockReturnValue()
}

// The exact record; no newer branch record to cross a merge from, and no draft written to.
function spy_records(): void {
	vi.spyOn(wip_verdict_record, 'read').mockReturnValue({ record: RECORD })
	vi.spyOn(wip_verdict_record, 'latest_for').mockReturnValue(undefined)
	vi.spyOn(run_ship_body_draft, 'note').mockResolvedValue(true)
	vi.spyOn(wip_verdict_resume, 'remember').mockReturnValue()
}

function spy_writers(): void {
	vi.spyOn(review_record_cli, 'run').mockResolvedValue(0)
	vi.spyOn(review_reviewed_tree, 'record').mockResolvedValue()
	vi.spyOn(review_stamps.round_one_stamp, 'write').mockReturnValue('')
	vi.spyOn(review_stamps.gate_stamp, 'write').mockReturnValue('')
	vi.spyOn(check_reuse, 'write_green_labels').mockReturnValue()
	vi.spyOn(review_attest, 'record_carried').mockReturnValue()
	vi.spyOn(review_attest, 'drop_code').mockReturnValue()
	vi.spyOn(review_carried, 'is_lost_carry').mockResolvedValue(false)
}

beforeEach(() => {
	vi.spyOn(console, 'info').mockReturnValue()
	vi.spyOn(review_checkout, 'read_checkout').mockResolvedValue(CHECKOUT)
	vi.spyOn(review_attest, 'is_vouched_on').mockReturnValue(false)
	vi.spyOn(wip_verdict_here, 'read_identity').mockResolvedValue({ identity: IDENTITY })
	spy_records()
	vi.spyOn(review_record, 'check').mockResolvedValue({ status: 'missing', issue: Number(ISSUE) })
	vi.spyOn(gate_tree, 'read_gate_tree').mockResolvedValue(GATE_TREE)
	vi.spyOn(review_round_one_blobs, 'capture').mockReturnValue({})
	spy_reviewed_stamp()
	spy_writers()
})

afterEach(() => {
	vi.restoreAllMocks()
})

function expect_no_stamps(): void {
	expect(review_reviewed_tree.record).not.toHaveBeenCalled()
	expect(review_stamps.round_one_stamp.write).not.toHaveBeenCalled()
	expect(review_stamps.gate_stamp.write).not.toHaveBeenCalled()
	expect(check_reuse.write_green_labels).not.toHaveBeenCalled()
	expect(review_attest.record_carried).not.toHaveBeenCalled()
}

async function expect_nothing_carried(reason: string): Promise<void> {
	await wip_verdict_carry.carry(ISSUE, IDENTITY.branch)

	expect(console.info).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(reason))
	expect(review_record_cli.run).not.toHaveBeenCalled()
	expect_no_stamps()
}

describe('wip_verdict_carry.carry — a matching tree', () => {
	it('records the review on the issue and says so in one line', async () => {
		await wip_verdict_carry.carry(ISSUE, IDENTITY.branch)

		expect(review_record_cli.run).toHaveBeenCalledExactlyOnceWith(
			['--issue', ISSUE, FINDING],
			expect.any(Date),
		)
		expect(console.info).toHaveBeenCalledExactlyOnceWith(
			'wip verdict: reused tree aaaaaaaaaaaa (gate + review rounds)',
		)
	})

	it("writes the records from this worktree's own tree, the review mark last", async () => {
		await wip_verdict_carry.carry(ISSUE, IDENTITY.branch)

		const { files, base } = GATE_TREE

		expect(review_stamps.round_one_stamp.write).toHaveBeenCalledWith(files, { base, blobs: {} })
		expect(review_stamps.gate_stamp.write).toHaveBeenCalledWith(files, { base })
		expect(check_reuse.write_green_labels).toHaveBeenCalledWith(['lint'], GATE_TREE)
		expect(review_attest.record_carried).toHaveBeenCalledWith(CHECKOUT, TAKEN_AT)
		expect(review_attest.record_carried).toHaveBeenCalledAfter(
			vi.mocked(review_stamps.gate_stamp.write),
		)
	})

	it('leaves the interaction review, E2E and the attestation alone', async () => {
		const e2e = vi.spyOn(review_stamps.e2e_stamp, 'write')
		const brief = vi.spyOn(review_attest, 'record_target')
		const pointer = review_attest.read_pointer(CHECKOUT.root)

		await wip_verdict_carry.carry(ISSUE, IDENTITY.branch)

		expect(e2e).not.toHaveBeenCalled()
		expect(brief).not.toHaveBeenCalled()
		expect(review_attest.read_pointer(CHECKOUT.root)).toStrictEqual(pointer)
	})
})

// A later brief in the lane is looked up by the lane branch, while the record names the wip branch.
describe('wip_verdict_carry.carry — the lane points at the wip branch it took in', () => {
	it('remembers the lane branch for the wip branch, on a match', async () => {
		await wip_verdict_carry.carry(ISSUE, IDENTITY.branch)

		expect(wip_verdict_resume.remember).toHaveBeenCalledExactlyOnceWith(
			CHECKOUT.branch,
			IDENTITY.branch,
		)
	})

	it('remembers it when nothing is carried, so the brief can still resume', async () => {
		vi.spyOn(wip_verdict_record, 'read').mockReturnValue({ miss: 'no record' })

		await wip_verdict_carry.carry(ISSUE, IDENTITY.branch)

		expect(wip_verdict_resume.remember).toHaveBeenCalledWith(CHECKOUT.branch, IDENTITY.branch)
	})
})

describe('wip_verdict_carry.carry — the reviewed-tree record', () => {
	it('drops the record an earlier run left before it writes its own', async () => {
		await wip_verdict_carry.carry(ISSUE, IDENTITY.branch)

		expect(review_stamps.reviewed_stamp.remove).toHaveBeenCalledBefore(
			vi.mocked(review_reviewed_tree.record),
		)
	})

	it('leaves a worktree with a review behind its own record alone', async () => {
		vi.mocked(review_attest.is_vouched_on).mockReturnValue(true)

		await expect_nothing_carried(VOUCHED)
		expect(review_attest.is_vouched_on).toHaveBeenCalledWith(CHECKOUT, TAKEN_AT, CHECKOUT.root)
	})

	it('asks the attestation alone where there is no record', async () => {
		vi.mocked(review_stamps.reviewed_stamp.read).mockReturnValue(undefined)
		vi.spyOn(review_attest, 'is_attested_on').mockReturnValue(true)

		await expect_nothing_carried(VOUCHED)
	})

	it('marks nothing and reports no reuse when it could not be written', async () => {
		vi.mocked(review_stamps.reviewed_stamp.read).mockReturnValue(undefined)
		vi.spyOn(review_attest, 'is_attested_on').mockReturnValue(false)

		await wip_verdict_carry.carry(ISSUE, IDENTITY.branch)

		expect(review_attest.record_carried).not.toHaveBeenCalled()
		expect(console.info).toHaveBeenCalledExactlyOnceWith(
			'wip verdict: not reused — the reviewed tree could not be recorded',
		)
	})
})

// The mark never vouches beside a code pointer, so a reuse reported there would be false.
describe('wip_verdict_carry.carry — a code brief an earlier run left', () => {
	it('carries nothing beside it, and keeps its pointer', async () => {
		const pointer = { nonce: 'n', taken_at: TAKEN_AT }
		const clear = vi.spyOn(review_attest, 'clear')

		vi.spyOn(review_attest, 'read_pointer').mockReturnValue(pointer)

		await expect_nothing_carried('wip verdict: not reused — a code brief is already open')
		expect(review_attest.read_pointer).toHaveBeenCalledWith(CHECKOUT.root)
		expect(clear).not.toHaveBeenCalled()
		expect(review_attest.drop_code).not.toHaveBeenCalled()
	})

	it('carries again the review that brief unmarked, recording nothing on the issue (ac-ed06e700)', async () => {
		vi.spyOn(review_attest, 'read_pointer').mockReturnValue({ nonce: 'n', taken_at: TAKEN_AT })
		vi.mocked(review_carried.is_lost_carry).mockResolvedValue(true)

		await wip_verdict_carry.carry(ISSUE, IDENTITY.branch)

		expect(review_carried.is_lost_carry).toHaveBeenCalledWith(CHECKOUT, Number(ISSUE), [FINDING])
		expect(review_record_cli.run).not.toHaveBeenCalled()
		expect(console.info).toHaveBeenCalledWith(expect.stringContaining('reused tree'))
	})

	it('drops the pointer only after the mark (ac-ed06e700)', async () => {
		vi.spyOn(review_attest, 'read_pointer').mockReturnValue({ nonce: 'n', taken_at: TAKEN_AT })
		vi.mocked(review_carried.is_lost_carry).mockResolvedValue(true)

		await wip_verdict_carry.carry(ISSUE, IDENTITY.branch)

		expect(review_attest.drop_code).toHaveBeenCalledExactlyOnceWith(CHECKOUT.root)
		expect(review_attest.drop_code).toHaveBeenCalledAfter(vi.mocked(review_attest.record_carried))
	})
})

describe('wip_verdict_carry.carry — anything else', () => {
	it('carries nothing from a worktree with uncommitted changes', async () => {
		vi.mocked(wip_verdict_here.read_identity).mockResolvedValue({ miss: 'uncommitted' })

		await expect_nothing_carried('wip verdict: not reused — uncommitted')
		expect(wip_verdict_record.read).not.toHaveBeenCalled()
	})

	it('carries nothing where the record does not match this tree', async () => {
		vi.mocked(wip_verdict_record.read).mockReturnValue({ miss: 'no record for tree' })

		await expect_nothing_carried('wip verdict: not reused — no record for tree')
		expect(wip_verdict_record.read).toHaveBeenCalledWith(IDENTITY)
	})

	it('carries nothing where a recorded High is open', async () => {
		const review = { rounds: 1, findings: ['bug-risks:high:a.ts:1'] }

		vi.mocked(wip_verdict_record.read).mockReturnValue({ record: { ...RECORD, review } })

		await expect_nothing_carried('neither fixed nor a false positive')
	})

	it('never overwrites a review record the issue already has', async () => {
		vi.mocked(review_record.check).mockResolvedValue({ status: 'ok', issue: Number(ISSUE) })

		await expect_nothing_carried('the issue already has a review record')
	})

	it('reports a failed read instead of stopping the entry', async () => {
		vi.mocked(wip_verdict_here.read_identity).mockRejectedValue(new Error('git failed'))

		await expect_nothing_carried('wip verdict: not reused — git failed')
	})

	it('writes no stamp when review:record refuses the findings', async () => {
		vi.mocked(review_record_cli.run).mockResolvedValue(1)

		await wip_verdict_carry.carry(ISSUE, IDENTITY.branch)

		expect(console.info).toHaveBeenCalledWith(expect.stringContaining('review:record refused'))
		expect_no_stamps()
	})
})
