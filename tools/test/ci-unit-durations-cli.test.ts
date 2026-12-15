import { describe, expect, it } from 'vitest'
import { ci_unit_durations_cli } from './ci-unit-durations-cli'

// `josh test:durations [--runs <n>] [--dry-run]`: the options the command line reads.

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
