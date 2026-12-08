import { readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// joshuafolkken/kit#9560: the root holds what kit ships and configures, not the tests of it — the
// Playwright config's tests and fixture live beside this file.
const REPO_ROOT = path.resolve(import.meta.dirname, '../..')
const TEST_ONLY_FILE = /(?:\.test\.ts|-fixture\.ts)$/u

function root_test_only_files(): Array<string> {
	return readdirSync(REPO_ROOT).filter((entry) => TEST_ONLY_FILE.test(entry))
}

describe('the repository root', () => {
	it('holds no test or fixture file (ac-4c6d889c)', () => {
		expect(root_test_only_files()).toStrictEqual([])
	})

	it('matches a test and a fixture name and leaves the config alone', () => {
		const names = [
			'playwright.config.test.ts',
			'playwright-config-fixture.ts',
			'playwright.config.ts',
		]

		expect(names.filter((name) => TEST_ONLY_FILE.test(name))).toStrictEqual(names.slice(0, 2))
	})
})
