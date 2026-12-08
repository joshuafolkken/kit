import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// The ghost add-on's boundary: its source files reach kit through one entry, the add-on API, and
// otherwise only their own directory; its tests through the API and the testing entry. Type imports
// count too: the contract they name is the API. A test may import its runner and node's own modules.

const GHOST_DIR = import.meta.dirname
const ENTRY = '#scripts/run/board/theme/addon/run-board-theme-addon-api'
const TESTING = '#scripts/run/board/theme/addon/run-board-theme-addon-testing'
const OWN = './'
const TEST_FILE = '.test.ts'
const TEST_PACKAGES = new Set(['vitest', 'node:fs', 'node:path'])

function sources(): Array<string> {
	return readdirSync(GHOST_DIR).filter((name) => name.endsWith('.ts') && !name.endsWith(TEST_FILE))
}

function tests(): Array<string> {
	return readdirSync(GHOST_DIR).filter((name) => name.endsWith(TEST_FILE))
}

function specs_of(name: string): Array<string> {
	const source = readFileSync(path.join(GHOST_DIR, name), 'utf8')

	return [...source.matchAll(/from\s+['"]([^'"]+)['"]/gu)]
		.map((match) => match[1])
		.filter((spec): spec is string => spec !== undefined)
}

function is_allowed(spec: string): boolean {
	return spec === ENTRY || (spec.startsWith(OWN) && !spec.includes('..'))
}

function is_test_allowed(spec: string): boolean {
	return is_allowed(spec) || spec === TESTING || TEST_PACKAGES.has(spec)
}

describe('the ghost add-on boundary', () => {
	it('has source files to check', () => {
		expect(sources().length).toBeGreaterThan(0)
	})

	it.each(sources())('%s imports kit only through the add-on API entry', (name) => {
		expect(specs_of(name).filter((spec) => !is_allowed(spec))).toStrictEqual([])
	})

	it.each(tests())('%s imports kit only through the API and testing entries', (name) => {
		expect(specs_of(name).filter((spec) => !is_test_allowed(spec))).toStrictEqual([])
	})
})
