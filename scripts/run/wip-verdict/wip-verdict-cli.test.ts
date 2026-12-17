import { check_reuse } from '#scripts/gate/check-reuse'
import { gate_skip } from '#scripts/gate/gate-skip'
import { gate_tree } from '#scripts/gate/gate-tree'
import { whole_tree_reuse } from '#scripts/gate/whole-tree-reuse'
import { git_ancestor } from '#scripts/git/git-ancestor'
import { git_command } from '#scripts/git/git-command'
import { review_attest } from '#scripts/review/review-attest'
import { review_checkout } from '#scripts/review/review-checkout'
import { review_interaction } from '#scripts/review/review-interaction'
import { review_level_here } from '#scripts/review/review-level-here'
import { review_record_slot } from '#scripts/review/review-record-slot'
import { review_round } from '#scripts/review/review-round'
import { review_stamps } from '#scripts/review/review-stamps'
import { run_handoff_wip } from '#scripts/run/handoff/run-handoff-wip'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { wip_verdict_cli } from './wip-verdict-cli'
import { wip_verdict_here } from './wip-verdict-here'
import { wip_verdict_moved } from './wip-verdict-moved'
import { wip_verdict_record } from './wip-verdict-record'

const TAKEN_AT = '2026-11-30T00:00:00.000Z'
const HEAD = 'c'.repeat(40)
const GATE_TREE = { files: { 'a.ts': 'digest' }, base: 'base' }
const STAMP = { taken_at: TAKEN_AT, ...GATE_TREE }
const FINDING = 'fixed bug-risks:high:a.ts:1'
const IDENTITY = { tree: 'a'.repeat(40), inputs: 'inputs', branch: 'wip/x' }
const ARGV = ['--record', 'x', '--rounds', '2', FINDING]
const ROUND_ONE_REFUSAL =
	"the last review here is round 1: the round is read from the last code brief, not from this command's arguments — for round 2, compose the code brief with `pnpm josh review:brief --full-change` (or `--round 2`), for a later round up to 3 with `--round <n>`"
const NO_REVIEW = 'no attested review'
const OPEN_FINDING = 'neither fixed nor a false positive'
const OPEN_HIGH = 'bug-risks:high:a.ts:1'

function stub_review(): void {
	vi.spyOn(review_stamps.briefed_stamp, 'read').mockReturnValue(STAMP)
	vi.spyOn(review_attest, 'is_attested_on').mockReturnValue(true)
	vi.spyOn(review_attest, 'is_briefed_since').mockReturnValue(true)
	vi.spyOn(review_round, 'current').mockReturnValue('2')
	vi.spyOn(review_level_here, 'is_low').mockResolvedValue(false)
}

function stub_gate(): void {
	vi.spyOn(gate_tree, 'read_gate_tree').mockResolvedValue(GATE_TREE)
	vi.spyOn(gate_skip, 'gate_reuse').mockReturnValue({ stamp: STAMP })
	vi.spyOn(whole_tree_reuse, 'is_reused').mockResolvedValue(true)
	vi.spyOn(check_reuse, 'reusable_checks').mockResolvedValue(new Map([['lint', TAKEN_AT]]))
}

function stub_main(): void {
	vi.spyOn(git_command, 'get_default_branch').mockResolvedValue('main')
	vi.spyOn(git_command, 'fetch_branch').mockResolvedValue('')
	vi.spyOn(git_ancestor, 'is_ancestor').mockResolvedValue(true)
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
	vi.spyOn(review_interaction, 'pending').mockResolvedValue('not-required')
	stub_main()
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

	it('records a third round, the cap', async () => {
		vi.mocked(review_round.current).mockReturnValue('3')

		await expect(wip_verdict_cli.run(['--record', 'x', '--rounds', '3', FINDING])).resolves.toBe(0)
		expect(wip_verdict_record.write).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ review: { rounds: 3, findings: [FINDING] } }),
		)
	})

	it('records a branch that contains the freshly fetched main', async () => {
		await expect(wip_verdict_cli.run(ARGV)).resolves.toBe(0)

		expect(git_command.fetch_branch).toHaveBeenCalledExactlyOnceWith('main')
		expect(git_ancestor.is_ancestor).toHaveBeenCalledExactlyOnceWith('origin/main', HEAD)
	})
})

// joshuafolkken/kit#9670: the drift from main is fixed on the branch, not in the lane.
describe('wip_verdict_cli.run — the latest main', () => {
	it('refuses a branch that does not contain the latest main, naming the finish and the gate', async () => {
		vi.mocked(git_ancestor.is_ancestor).mockResolvedValue(false)

		await expect_refused(
			"run `pnpm josh wip:finish wip/x` (it merges main in), then `pnpm josh gate --whole-tree`, then record; the review is asked again only where the merge touched the branch's change",
		)
		expect(gate_tree.read_gate_tree).not.toHaveBeenCalled()
	})

	it('refuses when main cannot be fetched', async () => {
		vi.mocked(git_command.fetch_branch).mockRejectedValue(new Error('offline'))

		await expect_refused('could not fetch origin/main (offline)')
		expect(git_ancestor.is_ancestor).not.toHaveBeenCalled()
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
	])('refuses $name', async ({ stamp }) => {
		vi.mocked(review_stamps.briefed_stamp.read).mockReturnValue(stamp)

		await expect_refused(NO_REVIEW)
	})

	it('names the cap route for a branch edited after the attested review', async () => {
		vi.mocked(review_stamps.briefed_stamp.read).mockReturnValue({
			...STAMP,
			files: { 'a.ts': 'older' },
		})

		await expect_refused(
			"past the 3-round cap that review is the owner's call; without it, revert the post-review fix",
		)
	})

	it('refuses a review nobody attested', async () => {
		vi.mocked(review_attest.is_attested_on).mockReturnValue(false)

		await expect_refused(NO_REVIEW)
	})

	it('refuses the record of an earlier brief', async () => {
		vi.mocked(review_attest.is_briefed_since).mockReturnValue(false)

		await expect_refused(NO_REVIEW)
	})

	// joshuafolkken/kit#9892: the refusal says where the round is read from and how to get round 2.
	it('refuses a round count the review does not have', async () => {
		vi.mocked(review_round.current).mockReturnValue('1')

		await expect_refused(ROUND_ONE_REFUSAL)
	})

	it('refuses an open High', async () => {
		const argv = ['--record', 'x', '--rounds', '2', OPEN_HIGH]

		await expect_refused(OPEN_FINDING, argv)
	})
})

// Level `low` ran no review: no round is checked, and its record is the zero-finding round.
describe('wip_verdict_cli.run — level `low`', () => {
	beforeEach(() => {
		vi.mocked(review_level_here.is_low).mockResolvedValue(true)
	})

	it('records without an attested review or a matching round', async () => {
		vi.mocked(review_stamps.briefed_stamp.read).mockReturnValue(undefined)
		vi.mocked(review_round.current).mockReturnValue('1')

		await expect(wip_verdict_cli.run(['--record', 'x', '--rounds', '1'])).resolves.toBe(0)
		expect(wip_verdict_record.write).toHaveBeenCalledOnce()
	})

	it('still refuses an open High', async () => {
		await expect_refused(OPEN_FINDING, ['--record', 'x', '--rounds', '1', OPEN_HIGH])
	})
})

// joshuafolkken/kit#9327: the interaction review's findings, where the change needs the pass.
const INTERACTION_FINDING = 'fixed bug-risks:medium:scripts/run/a.ts:1'
const INTERACTION_FLAG = '--interaction'
const DISPOSITION = '1=false-positive'

function stub_interaction_slot(is_attested: boolean, findings: Array<string>): void {
	vi.mocked(review_interaction.pending).mockResolvedValue('missing')
	vi.mocked(review_attest.is_attested_on).mockImplementation(
		(_checkout, _root, slot) => slot !== review_attest.REVIEW_SLOT.INTERACTION || is_attested,
	)
	vi.spyOn(review_record_slot, 'expand').mockReturnValue({
		argv: [INTERACTION_FLAG, ...findings],
	})
}

describe('wip_verdict_cli.run — the interaction review', () => {
	it('records its findings when the change needs the pass', async () => {
		stub_interaction_slot(true, [INTERACTION_FINDING])

		await expect(wip_verdict_cli.run(ARGV)).resolves.toBe(0)

		expect(wip_verdict_record.write).toHaveBeenCalledWith(
			expect.objectContaining({ interaction: { findings: [INTERACTION_FINDING] } }),
		)
	})

	it('passes the dispositions to the submitted interaction lines', async () => {
		stub_interaction_slot(true, [INTERACTION_FINDING])

		await wip_verdict_cli.run([...ARGV, INTERACTION_FLAG, DISPOSITION])

		expect(review_record_slot.expand).toHaveBeenCalledWith(
			expect.arrayContaining([INTERACTION_FLAG, DISPOSITION]),
		)
	})

	it('refuses a due pass nobody attested', async () => {
		stub_interaction_slot(false, [])

		await expect_refused('needs the interaction review')
	})

	it('refuses an open interaction High', async () => {
		stub_interaction_slot(true, ['bug-risks:high:scripts/run/a.ts:1'])

		await expect_refused(OPEN_FINDING)
	})

	it('records no interaction field when the pass is not due', async () => {
		await expect(wip_verdict_cli.run(ARGV)).resolves.toBe(0)

		expect(wip_verdict_record.write).toHaveBeenCalledWith(
			expect.objectContaining({ interaction: undefined }),
		)
	})
})

describe('wip_verdict_cli.run — the interaction slot refused', () => {
	it('refuses what the slot expansion refuses', async () => {
		stub_interaction_slot(true, [])
		vi.mocked(review_record_slot.expand).mockReturnValue({ argv: [], refusal: 'no slot' })

		await expect_refused('no slot')
	})

	it.each([
		{ name: 'an invalid slot', refusal: 'the findings slot is not a review report' },
		{
			name: 'an unreadable override',
			refusal: 'unreadable override: x\nUsage: josh review:record',
		},
		{ name: 'an override past the slot', refusal: 'no finding 3 in the slot' },
	])('names no override route for $name', async ({ refusal }) => {
		stub_interaction_slot(true, [])
		vi.mocked(review_record_slot.expand).mockReturnValue({ argv: [], refusal })

		await expect(wip_verdict_cli.run(ARGV)).resolves.toBe(1)
		expect(console.error).toHaveBeenCalledExactlyOnceWith(`wip verdict: not recorded — ${refusal}`)
	})

	it('names the --interaction route for an override, not a bare positional', async () => {
		stub_interaction_slot(true, [])
		vi.mocked(review_record_slot.expand).mockReturnValue({
			argv: [],
			refusal: 'finding 1 is Low and has no disposition: give 1=fixed, 1=dropped',
		})

		await expect_refused(
			'has no disposition: give 1=fixed, 1=dropped — in wip:verdict pass each override as `--interaction <n>=<disposition>`',
		)
	})
})

// joshuafolkken/kit#9695: a review taken before a `main` merge stands when the merge left the change alone.
const MERGED_STAMP = { ...STAMP, base: 'older' }
const TOOLING = 'scripts/run/x.ts'
const MERGE_MISSES = [
	{
		name: "main moved a reader of the branch's change",
		miss: "main changed docs/m.md, a reader of the branch's change",
	},
	{
		name: 'a merge resolution edited a file main changed',
		miss: 'main and the branch both changed a.ts',
	},
	{
		name: "the branch's file was edited after the merge",
		miss: "a.ts moved outside main's changes",
	},
]

function stub_merge(read: { moved: Array<string> } | { miss: string }): void {
	vi.mocked(review_stamps.briefed_stamp.read).mockReturnValue(MERGED_STAMP)
	vi.spyOn(wip_verdict_moved, 'since_stamp').mockResolvedValue(read)
}

describe('wip_verdict_cli.run — the review across a main merge', () => {
	it('records without a new review when main moved only unrelated files', async () => {
		stub_merge({ moved: ['docs/m.md'] })

		await expect(wip_verdict_cli.run(ARGV)).resolves.toBe(0)

		expect(wip_verdict_moved.since_stamp).toHaveBeenCalledExactlyOnceWith(MERGED_STAMP, GATE_TREE)
		expect(wip_verdict_record.write).toHaveBeenCalledOnce()
	})

	it.each(MERGE_MISSES)('asks for the review again when $name', async ({ miss }) => {
		stub_merge({ miss })

		await expect_refused(
			`${NO_REVIEW} of this branch read this exact tree: brief, review and attest it (${miss})`,
		)
	})

	it('does not measure a merge when the base has not moved', async () => {
		vi.spyOn(wip_verdict_moved, 'since_stamp')

		await expect(wip_verdict_cli.run(ARGV)).resolves.toBe(0)

		expect(wip_verdict_moved.since_stamp).not.toHaveBeenCalled()
	})
})

const BEFORE_MERGE = 'd'.repeat(40)

// The interaction brief taken on `head`, after a merge that moved the run tooling; only HEAD holds it.
function stub_tooling_merge(head: string): void {
	stub_interaction_slot(true, [INTERACTION_FINDING])
	stub_merge({ moved: [TOOLING] })
	vi.spyOn(review_interaction, 'due_paths').mockReturnValue([TOOLING])
	vi.spyOn(review_attest, 'attested_head').mockReturnValue(head)
	vi.mocked(git_ancestor.is_ancestor).mockImplementation(async (_sha, of) => of !== BEFORE_MERGE)
}

describe('wip_verdict_cli.run — the interaction review across a main merge', () => {
	it('records the interaction review when main moved only unrelated files', async () => {
		stub_interaction_slot(true, [INTERACTION_FINDING])
		stub_merge({ moved: ['docs/m.md'] })

		await expect(wip_verdict_cli.run(ARGV)).resolves.toBe(0)

		expect(wip_verdict_record.write).toHaveBeenCalledWith(
			expect.objectContaining({ interaction: { findings: [INTERACTION_FINDING] } }),
		)
	})

	it.each(MERGE_MISSES)('records nothing when $name', async ({ miss }) => {
		stub_interaction_slot(true, [INTERACTION_FINDING])
		stub_merge({ miss })

		await expect_refused(miss)
	})

	it('asks for the interaction review again when main moved the run tooling', async () => {
		stub_tooling_merge(BEFORE_MERGE)

		await expect_refused(`main moved ${TOOLING} — run the interaction review again`)
		expect(review_interaction.due_paths).toHaveBeenCalledExactlyOnceWith([TOOLING])
		expect(git_ancestor.is_ancestor).toHaveBeenCalledWith(GATE_TREE.base, BEFORE_MERGE)
	})

	it('records the interaction review briefed again on the merged head', async () => {
		stub_tooling_merge(HEAD)

		await expect(wip_verdict_cli.run(ARGV)).resolves.toBe(0)

		expect(review_attest.attested_head).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ branch: 'wip/x' }),
			'/producer',
			review_attest.REVIEW_SLOT.INTERACTION,
		)
		expect(wip_verdict_record.write).toHaveBeenCalledOnce()
	})
})

describe('wip_verdict_cli.run — the command line', () => {
	it.each([{ argv: [] }, { argv: ['--record', 'x'] }, { argv: ['--rounds', '1'] }])(
		'prints the usage for $argv',
		async ({ argv }) => {
			await expect_refused('Usage: josh wip:verdict', argv)
		},
	)

	it('names the interaction flag in the usage', async () => {
		await expect_refused('[--interaction <n>=<disposition>...]', [])
	})
})
