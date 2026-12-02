import { check_reuse } from '#scripts/gate/check-reuse'
import { gate_skip } from '#scripts/gate/gate-skip'
import { gate_tree } from '#scripts/gate/gate-tree'
import { whole_tree_reuse } from '#scripts/gate/whole-tree-reuse'
import { review_attest } from '#scripts/review/review-attest'
import { review_checkout } from '#scripts/review/review-checkout'
import { review_round } from '#scripts/review/review-round'
import { review_stamps } from '#scripts/review/review-stamps'
import { run_handoff_wip } from '#scripts/run/handoff/run-handoff-wip'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { wip_verdict_cli } from './wip-verdict-cli'
import { wip_verdict_here } from './wip-verdict-here'
import { wip_verdict_record } from './wip-verdict-record'

const TAKEN_AT = '2026-11-30T00:00:00.000Z'
const HEAD = 'c'.repeat(40)
const GATE_TREE = { files: { 'a.ts': 'digest' }, base: 'base' }
const STAMP = { taken_at: TAKEN_AT, ...GATE_TREE }
const FINDING = 'fixed bug-risks:high:a.ts:1'
const IDENTITY = { tree: 'a'.repeat(40), inputs: 'inputs', branch: 'wip/x' }
const ARGV = ['--record', 'x', '--rounds', '2', FINDING]
const NO_REVIEW = 'no attested review'

function stub_review(): void {
	vi.spyOn(review_stamps.briefed_stamp, 'read').mockReturnValue(STAMP)
	vi.spyOn(review_attest, 'is_attested_on').mockReturnValue(true)
	vi.spyOn(review_attest, 'is_briefed_since').mockReturnValue(true)
	vi.spyOn(review_round, 'current').mockReturnValue('2')
}

function stub_gate(): void {
	vi.spyOn(gate_tree, 'read_gate_tree').mockResolvedValue(GATE_TREE)
	vi.spyOn(gate_skip, 'gate_reuse').mockReturnValue({ stamp: STAMP })
	vi.spyOn(whole_tree_reuse, 'is_reused').mockResolvedValue(true)
	vi.spyOn(check_reuse, 'reusable_checks').mockResolvedValue(new Map([['lint', TAKEN_AT]]))
}

beforeEach(() => {
	vi.spyOn(console, 'info').mockReturnValue()
	vi.spyOn(console, 'error').mockReturnValue()
	vi.spyOn(review_checkout, 'read_checkout').mockResolvedValue({
		root: '/producer',
		branch: 'wip/x',
		head: HEAD,
	})
	vi.spyOn(run_handoff_wip, 'resolve_commit').mockResolvedValue(HEAD)
	vi.spyOn(wip_verdict_here, 'read_identity').mockResolvedValue({ identity: IDENTITY })
	vi.spyOn(wip_verdict_record, 'write').mockReturnValue('/common/record.json')
	stub_gate()
	stub_review()
})

afterEach(() => {
	vi.restoreAllMocks()
})

async function expect_refused(reason: string, argv: Array<string> = ARGV): Promise<void> {
	await expect(wip_verdict_cli.run(argv)).resolves.toBe(1)
	expect(console.error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(reason))
	expect(wip_verdict_record.write).not.toHaveBeenCalled()
}

describe('wip_verdict_cli.run — every verdict stands', () => {
	it('records the tree, the green checks and the review', async () => {
		await expect(wip_verdict_cli.run(ARGV)).resolves.toBe(0)

		expect(wip_verdict_record.write).toHaveBeenCalledExactlyOnceWith({
			...IDENTITY,
			gate: { taken_at: TAKEN_AT, checks: ['lint'] },
			review: { rounds: 2, findings: [FINDING] },
			created_at: expect.any(String),
			base: undefined,
			files: GATE_TREE.files,
		})
		expect(run_handoff_wip.resolve_commit).toHaveBeenCalledWith('refs/heads/wip/x')
	})
})

describe('wip_verdict_cli.run — the tree and the gate', () => {
	it('refuses a HEAD that is not the tip of the branch', async () => {
		vi.mocked(run_handoff_wip.resolve_commit).mockResolvedValue(undefined)

		await expect_refused('HEAD is not the tip of wip/x')
	})

	it('refuses uncommitted changes', async () => {
		vi.mocked(wip_verdict_here.read_identity).mockResolvedValue({ miss: 'uncommitted' })

		await expect_refused('uncommitted')
	})

	it('refuses a tree with no gate pass', async () => {
		vi.mocked(gate_skip.gate_reuse).mockReturnValue({ miss: 'no-record' })

		await expect_refused('pnpm josh gate --whole-tree')
	})

	it('refuses a gate that left the whole-tree checks out', async () => {
		vi.mocked(whole_tree_reuse.is_reused).mockResolvedValue(false)

		await expect_refused('a whole-tree check has no reusable pass')
	})
})

describe('wip_verdict_cli.run — the review', () => {
	it.each([
		{ name: 'no brief', stamp: undefined },
		{ name: 'a brief of other content', stamp: { ...STAMP, files: { 'a.ts': 'older' } } },
		{ name: 'a brief on another base', stamp: { ...STAMP, base: 'older' } },
	])('refuses $name', async ({ stamp }) => {
		vi.mocked(review_stamps.briefed_stamp.read).mockReturnValue(stamp)

		await expect_refused(NO_REVIEW)
	})

	it('refuses a review nobody attested', async () => {
		vi.mocked(review_attest.is_attested_on).mockReturnValue(false)

		await expect_refused(NO_REVIEW)
	})

	it('refuses the record of an earlier brief', async () => {
		vi.mocked(review_attest.is_briefed_since).mockReturnValue(false)

		await expect_refused(NO_REVIEW)
	})

	it('refuses a round count the review does not have', async () => {
		vi.mocked(review_round.current).mockReturnValue('1')

		await expect_refused('the last review here is round 1')
	})

	it('refuses an open High', async () => {
		const argv = ['--record', 'x', '--rounds', '2', 'bug-risks:high:a.ts:1']

		await expect_refused('neither fixed nor a false positive', argv)
	})
})

describe('wip_verdict_cli.run — the command line', () => {
	it.each([{ argv: [] }, { argv: ['--record', 'x'] }, { argv: ['--rounds', '1'] }])(
		'prints the usage for $argv',
		async ({ argv }) => {
			await expect_refused('Usage: josh wip:verdict', argv)
		},
	)
})
