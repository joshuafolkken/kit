import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { unit_durations } from '#scripts/test/unit-durations'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ci_unit_durations_cli } from './ci-unit-durations-cli'
import { ci_unit_durations_fetch } from './ci-unit-durations-fetch'

vi.mock(import('node:fs'), async (original) => ({ ...(await original()), writeFileSync: vi.fn() }))
vi.mock(import('./ci-unit-durations-fetch'), () => ({
	ci_unit_durations_fetch: { recent_durations: vi.fn(), unit_jobs_of: vi.fn() },
}))

// `josh test:durations [--runs <n>] [--dry-run]`: the options the command line reads, and the record
// it writes whole — or prints, on a dry run — from the runs the fetch returns.

const ROOT = '/repo'
const RUNS = [{ 'b.test.ts': 30, 'a.test.ts': 10 }, { 'a.test.ts': 20 }, { 'a.test.ts': 40 }]
const RECORD = '{\n\t"a.test.ts": 20,\n\t"b.test.ts": 30\n}\n'

describe('ci_unit_durations_cli.options_of — the command line', () => {
	it('reads five runs and a write when no flag is given', () => {
		expect(ci_unit_durations_cli.options_of([])).toStrictEqual({ runs: 5, is_dry_run: false })
	})

	it('reads the run count and the dry run', () => {
		expect(ci_unit_durations_cli.options_of(['--runs', '10', '--dry-run'])).toStrictEqual({
			runs: 10,
			is_dry_run: true,
		})
	})

	it('refuses a run count that is not positive, and an unknown flag or positional', () => {
		expect(ci_unit_durations_cli.options_of(['--runs', '0'])).toBeUndefined()
		expect(ci_unit_durations_cli.options_of(['--write'])).toBeUndefined()
		expect(ci_unit_durations_cli.options_of(['extra'])).toBeUndefined()
	})
})

beforeEach(() => {
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
	vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
})

afterEach(() => {
	vi.restoreAllMocks()
	vi.mocked(writeFileSync).mockReset()
})

describe('ci_unit_durations_cli.run — the record', () => {
	it('rewrites the record whole from the median of the runs it asked for', async () => {
		vi.mocked(ci_unit_durations_fetch.recent_durations).mockResolvedValue(RUNS)

		expect(await ci_unit_durations_cli.run(['--runs', '3'], ROOT)).toBe(0)
		expect(ci_unit_durations_fetch.recent_durations).toHaveBeenCalledWith(3)
		expect(writeFileSync).toHaveBeenCalledWith(path.join(ROOT, unit_durations.RECORD_FILE), RECORD)
	})

	it('prints the record and writes nothing on a dry run', async () => {
		vi.mocked(ci_unit_durations_fetch.recent_durations).mockResolvedValue(RUNS)

		expect(await ci_unit_durations_cli.run(['--dry-run'], ROOT)).toBe(0)
		expect(process.stdout.write).toHaveBeenCalledWith(RECORD)
		expect(writeFileSync).not.toHaveBeenCalled()
	})
})

describe('ci_unit_durations_cli.run — a failure', () => {
	it('fails and writes nothing when no run timed its unit files', async () => {
		vi.mocked(ci_unit_durations_fetch.recent_durations).mockResolvedValue([])

		expect(await ci_unit_durations_cli.run([], ROOT)).toBe(1)
		expect(writeFileSync).not.toHaveBeenCalled()
	})

	it('prints one line, not a stack trace, when gh fails', async () => {
		vi.mocked(ci_unit_durations_fetch.recent_durations).mockRejectedValue(new Error('gh: 502'))

		expect(await ci_unit_durations_cli.run([], ROOT)).toBe(1)
		expect(console.error).toHaveBeenCalledWith('test:durations — gh: 502')
	})

	it('prints the usage for an option the usage line does not name', async () => {
		expect(await ci_unit_durations_cli.run(['--write'], ROOT)).toBe(1)
		expect(console.error).toHaveBeenCalledWith(ci_unit_durations_cli.USAGE)
	})
})
