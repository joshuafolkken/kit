import { scoped_green } from '#scripts/gate/scoped-green'
import { review_stamps } from '#scripts/review/review-stamps'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { test_no_base } from './test-no-base'
import { test_related_record } from './test-related-record'
import { test_related_red, type RelatedInput } from './test-related-red'
import { test_related_reuse } from './test-related-reuse'
import { test_related_run } from './test-related-run'

vi.mock('./test-related-record', () => ({
	test_related_record: { with_test_count: vi.fn(), record_run: vi.fn() },
}))
vi.mock('./test-related-reuse', () => ({
	test_related_reuse: {
		flags: vi.fn(() => []),
		digested: vi.fn(),
		retained: vi.fn(async () => []),
		carried: vi.fn(async () => []),
		touched: vi.fn(async () => []),
	},
}))
vi.mock('./test-related-red', () => ({
	test_related_red: {
		record_red: vi.fn(),
		no_base_files: vi.fn(() => []),
		failed_of: vi.fn(() => []),
	},
}))
vi.mock('./test-no-base', () => ({ test_no_base: { run_if_touched: vi.fn() } }))
vi.mock('./test-unit-guard', () => ({ test_unit_guard: { is_running: vi.fn(() => true) } }))
vi.mock('#scripts/gate/scoped-green', () => ({ scoped_green: { record_if_green: vi.fn() } }))

const SOURCE = 'source.ts'
const TEST = 'unit.test.ts'
const TREE = { files: { [SOURCE]: 'digest' }, base: 'base' }
const BLOBS = { [TEST]: 'unit-inputs' }
const CARRIED = 'carried.test.ts'
const REUSED = 'reused.test.ts'
const DEFERRED = ['src/a.test.ts', 'src/b.test.ts']

function input(): RelatedInput {
	return {
		root: process.cwd(),
		scope: { mode: 'none', files: [], reason: 'fixture' },
		changed: [],
		synced: [],
		since_map: [],
		owed: [],
	}
}

beforeEach(() => {
	vi.mocked(test_related_record.with_test_count).mockResolvedValue({
		exit_code: 0,
		test_files: 1,
		passed: [TEST],
	})
	vi.mocked(test_no_base.run_if_touched).mockResolvedValue(0)
	vi.mocked(test_related_reuse.digested).mockResolvedValue({ blobs: BLOBS, reason: undefined })
})

describe('test_related_run.run_and_vouch', () => {
	it('records only reported successful test inputs in the existing scoped stamp', async () => {
		await test_related_run.run_and_vouch(input(), [], TREE)
		expect(test_related_reuse.digested).toHaveBeenCalledWith(process.cwd(), [TEST])
		expect(scoped_green.record_if_green).toHaveBeenCalledWith(expect.anything(), {
			before: TREE,
			exit_code: 0,
			blobs: BLOBS,
		})
	})
	it.each([1, 2])('does not mint individual success evidence for exit %s', async (exit_code) => {
		vi.mocked(test_related_record.with_test_count).mockResolvedValue({
			exit_code,
			test_files: 1,
			passed: [TEST],
		})
		expect(await test_related_run.run_and_vouch(input(), [], TREE)).toBe(exit_code)
		expect(test_related_reuse.digested).not.toHaveBeenCalled()
		expect(scoped_green.record_if_green).toHaveBeenCalledWith(expect.anything(), {
			before: TREE,
			exit_code,
		})
	})
})

// joshuafolkken/kit#10049: an empty digest map says why instead of being skipped silently.
describe('test_related_run.run_and_vouch — empty digests', () => {
	it('says why no individual digest was recorded', async () => {
		const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

		vi.mocked(test_related_reuse.digested).mockResolvedValue({
			blobs: {},
			reason: 'inputs-not-closed',
		})
		await test_related_run.run_and_vouch(input(), [], TREE)
		expect(write).toHaveBeenCalledWith('no individual digest recorded: inputs-not-closed\n')
		expect(scoped_green.record_if_green).toHaveBeenCalledWith(expect.anything(), {
			before: TREE,
			exit_code: 0,
		})
	})
})

// joshuafolkken/kit#7966: a red run hands its passed files to the red record, not the green one.
describe('test_related_run.run_and_vouch — red carry', () => {
	it("hands a red run's passed files to the red record", async () => {
		vi.mocked(test_related_record.with_test_count).mockResolvedValue({
			exit_code: 1,
			test_files: 1,
			passed: [TEST],
		})
		await test_related_run.run_and_vouch(input(), [], TREE)
		expect(test_related_red.record_red).toHaveBeenCalledWith(
			expect.objectContaining({ before: TREE, first_exit: 1, passed: [TEST] }),
		)
	})
	it('records the files carried from a red run beside the ones this run proved', async () => {
		vi.mocked(test_related_reuse.carried).mockResolvedValue([CARRIED])
		await test_related_run.run_and_vouch(input(), [], TREE)
		expect(test_related_reuse.carried).toHaveBeenCalledWith(process.cwd(), TREE)
		expect(test_related_reuse.digested).toHaveBeenCalledWith(process.cwd(), [TEST, CARRIED])
	})
})

// joshuafolkken/kit#8095: a test the cap deferred never ran, so it is never green evidence.
describe('test_related_run.run_and_vouch — capped run', () => {
	it('records only the tests vitest passed and the reused ones, never a deferred one', async () => {
		const reuse = { excluded: [REUSED], reused: 1, missed: 1, reason: 'fixture', elapsed_ms: 0 }

		vi.mocked(test_related_reuse.carried).mockResolvedValue([])
		await test_related_run.run_and_vouch({ ...input(), deferred: DEFERRED, reuse }, [], TREE)
		expect(test_related_reuse.digested).toHaveBeenCalledWith(process.cwd(), [TEST, REUSED])
	})
})

function recorded_deferred(): unknown {
	return vi.mocked(scoped_green.record_if_green).mock.lastCall?.[1].deferred
}

// joshuafolkken/kit#10077: the green record carries how many related tests the cap left to CI.
describe('test_related_run.run_and_vouch — deferred count', () => {
	const RECORDED = 5

	it('records and prints the count a capped run deferred', async () => {
		const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

		await test_related_run.run_and_vouch({ ...input(), deferred: DEFERRED }, [], TREE)
		const printed = write.mock.calls.map(([chunk]) => String(chunk)).join('')

		write.mockRestore()
		expect(recorded_deferred()).toBe(DEFERRED.length)
		expect(printed).toContain(`${String(DEFERRED.length)} related test file(s)`)
	})

	it('carries the recorded count forward on a since-green run', async () => {
		vi.spyOn(review_stamps.test_related_stamp, 'read').mockReturnValue({
			...TREE,
			taken_at: 'now',
			deferred: RECORDED,
		})
		await test_related_run.run_and_vouch({ ...input(), since_green: true }, [], TREE)
		vi.restoreAllMocks()
		expect(recorded_deferred()).toBe(RECORDED)
	})

	it('drops the recorded count on a whole-change run that deferred nothing', async () => {
		vi.spyOn(review_stamps.test_related_stamp, 'read').mockReturnValue({
			...TREE,
			taken_at: 'now',
			deferred: RECORDED,
		})
		await test_related_run.run_and_vouch(input(), [], TREE)
		vi.restoreAllMocks()
		expect(recorded_deferred()).toBeUndefined()
	})
})

describe('test_related_run.run_and_vouch — no-base pass', () => {
	it('withholds individual evidence when the no-base pass fails', async () => {
		vi.mocked(test_no_base.run_if_touched).mockResolvedValue(1)
		expect(await test_related_run.run_and_vouch(input(), [], TREE)).toBe(1)
		expect(test_related_reuse.digested).not.toHaveBeenCalled()
	})
	// joshuafolkken/kit#7965: the row names how the run ended, not how its first pass did.
	it('records the no-base pass red exit on the ledger row after a green first pass', async () => {
		vi.mocked(test_no_base.run_if_touched).mockResolvedValue(1)
		await test_related_run.run_and_vouch(input(), [], TREE)
		expect(test_related_record.record_run).toHaveBeenLastCalledWith(
			expect.anything(),
			expect.objectContaining({ exit_code: 1 }),
		)
	})
})
