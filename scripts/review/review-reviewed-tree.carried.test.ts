import type { FileMapStamp } from '#scripts/josh/file-map-stamp'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const gate_tree_mock = vi.hoisted(() => vi.fn())
const git_read_mock = vi.hoisted(() => vi.fn())
const attested_mock = vi.hoisted(() => vi.fn())
const read_mock = vi.hoisted(() => vi.fn())

vi.mock('#scripts/gate/gate-tree', () => ({ gate_tree: { read_gate_tree: gate_tree_mock } }))
vi.mock('#scripts/git/git-spawn', () => ({ git_spawn: { read: git_read_mock } }))
vi.mock('./review-stamps', () => ({
	review_stamps: { reviewed_stamp: { read: read_mock }, round_one_stamp: { read: read_mock } },
}))
vi.mock('./review-attest', () => ({
	review_attest: { is_attested_on: attested_mock, is_vouched_on: () => true },
}))
vi.mock('./review-checkout', () => ({
	review_checkout: { read_checkout: async () => ({ root: '/lanes/9236' }) },
}))

const { review_reviewed_tree } = await import('./review-reviewed-tree')

// joshuafolkken/kit#9236: a review carried in from a wip branch stands for the identical tree alone —
// none of the moves an attested round is still reused over.

const BASE = 'base-sha'
const CODE = 'a.ts'
const PROMPT = 'prompts/a.md'
const TEST = 'a.test.ts'
const FILES = { [CODE]: 'x', [PROMPT]: 'p', [TEST]: 't' }
const STAMP: FileMapStamp = {
	taken_at: '2026-11-30T00:00:00.000Z',
	files: FILES,
	base: BASE,
}
const CARRIED = { movement: 'unsettled', cause: expect.stringContaining('was carried in') }

const MOVES = [
	['code', { files: { ...FILES, [CODE]: 'y' }, base: BASE }],
	['a prompt', { files: { ...FILES, [PROMPT]: 'q' }, base: BASE }],
	['a test', { files: { ...FILES, [TEST]: 'u' }, base: BASE }],
	['the base', { files: FILES, base: 'new' }],
] as const

beforeEach(() => {
	read_mock.mockReset().mockReturnValue(STAMP)
	attested_mock.mockReset().mockReturnValue(false)
	gate_tree_mock.mockReset().mockResolvedValue({ files: FILES, base: BASE })
	git_read_mock.mockReset().mockResolvedValue('')
})

describe('review_reviewed_tree.standing_here — a carried review no one attested here', () => {
	const { HELD, UNSETTLED } = review_reviewed_tree.MOVEMENT

	it('holds on the identical tree', async () => {
		expect(await review_reviewed_tree.standing_here()).toStrictEqual({ movement: HELD })
	})

	it.each(MOVES)('reviews again once %s moved', async (_case, tree) => {
		gate_tree_mock.mockResolvedValue(tree)

		expect(await review_reviewed_tree.standing_here()).toMatchObject(CARRIED)
	})

	it.each(MOVES)(
		'leaves an attested review to its own rules once %s moved',
		async (_case, tree) => {
			attested_mock.mockReturnValue(true)
			gate_tree_mock.mockResolvedValue(tree)

			const standing = await review_reviewed_tree.standing_here()

			expect(standing.movement).not.toBe(UNSETTLED)
		},
	)
})
