import { review_round2 } from '#scripts/review/review-round2'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// joshuafolkken/kit#9267: an owed final round reads the whole change, whatever `review:round2` answers.

const josh_run_mock = vi.hoisted(() => vi.fn())
const launch = vi.hoisted(() => vi.fn())
const final_read = vi.hoisted(() => vi.fn())
const final_round = vi.hoisted(() => ({
	STATE: { OWED: 'owed', SPENT: 'spent' },
	clear: vi.fn(),
	read: final_read,
	is_owed: (): boolean => final_read() === 'owed',
	mark: vi.fn(() => true),
}))
const stamps = vi.hoisted(() => ({
	read_stamp_text: vi.fn(() => ''),
	remove_stamp: vi.fn(),
	stamp_path: vi.fn((prefix: string) => `stamps/${prefix}x`),
	write_stamp: vi.fn(),
	write_text_stamp: vi.fn(),
}))

vi.mock('#scripts/josh/josh-run', () => ({ josh_command: { josh_run: josh_run_mock } }))
vi.mock('#scripts/review/review-level-here', () => ({
	review_level_here: { LOW_LINE: 'low: no review', is_low: async () => false },
}))
vi.mock('#scripts/josh/stamp-file', () => ({ stamp_file: stamps }))
vi.mock('#scripts/agent/agent-argv', () => ({
	agent_argv: {
		review_in: () => ({
			kind: 'argv',
			argv: { command: 'claude', args: [] },
			profile: {
				provider: 'anthropic',
				role: 'reviewer',
				model: 'claude-opus-5-5',
				effort: 'high',
			},
		}),
	},
}))
vi.mock('#scripts/run/detached-launch', () => ({ detached_launch: { launch_attached: launch } }))
vi.mock('#scripts/gate/gate-tree', () => ({
	gate_tree: { read_gate_tree: vi.fn(async () => ({ files: {}, base: 'base' })) },
}))
vi.mock('#scripts/gate/scoped-green', () => ({ scoped_green: { missing_scripts: () => [] } }))
vi.mock('#scripts/lane/lane-child-marker', () => ({
	lane_child_marker: { is_child_of: () => false },
}))
vi.mock('#scripts/review/review-final-round', () => ({ review_final_round: final_round }))
vi.mock('#scripts/lane/lane-ledger-write', async (import_original) => {
	const { lane_ledger_write } = await import_original<Record<'lane_ledger_write', object>>()

	return { lane_ledger_write: { ...lane_ledger_write, record_round_two: vi.fn() } }
})

const { run_ship_review_steps } = await import('./run-ship-review-steps')

const ISSUE = '9267'
const DECIDE = `review:round2 --record ${ISSUE} --json`
const WHOLE_BRIEF = 'review:brief --full-change'
const ATTEST = 'review:attest --check'
const RECORD = `review:record --issue ${ISSUE}`
const SKIP = review_round2.to_json({ verdict: 'skip', code: 'empty', reason: 'nothing moved' })

function answer_josh(failing?: string): void {
	josh_run_mock.mockImplementation(async (argv: ReadonlyArray<string>) => {
		const command = argv.join(' ')

		return { code: command === failing ? 1 : 0, out: command === DECIDE ? SKIP : 'brief' }
	})
}

function commands(): ReadonlyArray<string> {
	return josh_run_mock.mock.calls.map((call) => (call[0] as ReadonlyArray<string>).join(' '))
}

function checkpoints(): ReadonlyArray<string> {
	return stamps.stamp_path.mock.calls.map(([prefix]) => prefix)
}

beforeEach(() => {
	answer_josh()
	final_read.mockReset().mockReturnValue('owed')
	launch.mockReset().mockResolvedValue({ kind: 'completed', pid: 1, exit_code: 0 })
})

describe('run_ship_review_steps.round_two_stage — an owed whole-change round', () => {
	it('briefs the whole change under its own checkpoint, asking no delta decision', async () => {
		expect(await run_ship_review_steps.round_two_stage(ISSUE)).toHaveProperty('code', 0)
		expect(commands()).toStrictEqual([WHOLE_BRIEF, ATTEST, RECORD])
		expect(checkpoints()).toContainEqual(expect.stringContaining('-two-whole-'))
	})

	it('leaves the delta decision to review:round2 when nothing is owed', async () => {
		final_read.mockReturnValue(undefined)
		await run_ship_review_steps.round_two_stage(ISSUE)

		expect(commands()).toStrictEqual([DECIDE])
		expect(launch).not.toHaveBeenCalled()
	})
})

// The record step alone spends the round, so a round that did not reach it is still owed.
describe('run_ship_review_steps.round_two_stage — a whole-change round that failed', () => {
	it('records nothing after a failed attest', async () => {
		answer_josh(ATTEST)

		expect(await run_ship_review_steps.round_two_stage(ISSUE)).toHaveProperty('code', 1)
		expect(commands()).not.toContainEqual(expect.stringContaining(RECORD))
		expect(final_round.mark).not.toHaveBeenCalled()
		expect(final_round.clear).not.toHaveBeenCalled()
	})

	it('records nothing when the reviewer never started', async () => {
		launch.mockResolvedValue({ kind: 'failed', note: 'spawn ENOENT' })

		expect(await run_ship_review_steps.round_two_stage(ISSUE)).not.toHaveProperty('code', 0)
		expect(commands()).not.toContainEqual(expect.stringContaining(RECORD))
		expect(final_round.mark).not.toHaveBeenCalled()
	})
})
