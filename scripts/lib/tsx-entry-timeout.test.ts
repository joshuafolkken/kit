import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// #9252: a unit test that starts a real `tsx` process spends seconds loading the entry — about 4s
// unloaded, about 12s when several lanes share the machine — so the 10s default of the unit projects
// is a coin flip for it. Each such file declares `vi.setConfig({ testTimeout: TSX_ENTRY_TEST_TIMEOUT_MS })`
// (`scripts/lib/timeouts.ts`), and this scan is what keeps a new one from arriving without it.
// It is textual: a file that spawns `tsx` through a helper module that holds the spelling is not seen.

const REPO_ROOT = path.resolve(import.meta.dirname, '../..')
const TSX_START = /tsx\/cli|\.bin\/tsx|'--import', 'tsx'/u
const PROCESS_START = /\b(?:spawnSync|spawn|execFileSync|execFile|execa)\b/u
// A file that mocks a module names `tsx` and the spawn call only to assert on them (the argv a mocked
// `execa` received), so it starts no process.
const MOCKS_A_MODULE = /\bvi\.mock\(/u
const DECLARATION = /vi\.setConfig\(\{ testTimeout: TSX_ENTRY_TEST_TIMEOUT_MS \}\)/u
const THIS_FILE = 'scripts/lib/tsx-entry-timeout.test.ts'

function test_files(): ReadonlyArray<string> {
	const listed = execFileSync('git', ['ls-files', '*.test.ts'], {
		cwd: REPO_ROOT,
		encoding: 'utf8',
	})

	// A file the work tree deleted is still in the index until the commit stages the deletion.
	return listed
		.split('\n')
		.filter((file) => file !== '' && file !== THIS_FILE && existsSync(path.join(REPO_ROOT, file)))
}

function starts_tsx(source: string): boolean {
	return TSX_START.test(source) && PROCESS_START.test(source) && !MOCKS_A_MODULE.test(source)
}

function undeclared(): ReadonlyArray<string> {
	return test_files().filter((file) => {
		const source = readFileSync(path.join(REPO_ROOT, file), 'utf8')

		return starts_tsx(source) && !DECLARATION.test(source)
	})
}

describe('tsx entry test time limit', () => {
	it('declares the shared limit in every test file that starts a tsx process', () => {
		expect(undeclared()).toStrictEqual([])
	})

	it('detects a file that spawns tsx', () => {
		expect(starts_tsx("spawnSync(process.execPath, ['--import', 'tsx', entry])")).toBe(true)
	})

	it('leaves a file that only names tsx alone', () => {
		expect(starts_tsx("const note = 'tsx/cli is the entry'")).toBe(false)
	})
})
