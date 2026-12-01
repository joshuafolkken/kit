import { describe, expect, it } from 'vitest'
import { run_ship_synced_scope } from './run-ship-synced-scope'

const LINT = 'lint:related'
const TEST = 'test:related'
const CONFIG = 'osv-scanner.toml'
const CODE = 'scripts/own.ts'
const READING = { checks: [], synced: [CONFIG], overlap: [CONFIG], test_overlap: [CONFIG] }

// joshuafolkken/kit#9255: a merge of `osv-scanner.toml` alone had `lint:related` refuse its arguments.
describe('run_ship_synced_scope.files_for — a file lint cannot read', () => {
	it('keeps it for test:related and names nothing to lint:related', () => {
		expect(run_ship_synced_scope.files_for(READING, TEST, [])).toStrictEqual([CONFIG])
		expect(run_ship_synced_scope.files_for(READING, LINT, [])).toStrictEqual([])
	})

	it('names only the readable files to lint:related when no merge was read', () => {
		const files = [CONFIG, CODE]

		expect(run_ship_synced_scope.files_for(undefined, LINT, files)).toStrictEqual([CODE])
		expect(run_ship_synced_scope.files_for(undefined, TEST, files)).toStrictEqual(files)
	})
})
