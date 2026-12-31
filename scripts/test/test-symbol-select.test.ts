import { readFileSync } from 'node:fs'
import ts from '@typescript/typescript6'
import { describe, expect, it } from 'vitest'
import { test_pinned_logic } from './test-pinned-logic'
import { test_symbol_facts } from './test-symbol-facts'
import { test_symbol_select, type ChangedLines, type SymbolInput } from './test-symbol-select'
import type { Source } from './test-symbol-users'

const LIB = 'src/lib.ts'
const MID = 'src/mid.ts'
const ONE_TEST = 'src/one.test.ts'
const TWO_TEST = 'src/two.test.ts'
const MOCKING_TEST = 'src/mocking.test.ts'
const REGISTRY = 'scripts/josh/josh-commands-thing.ts'
const SOLO = 'src/solo.ts'
const FAR_TEST = 'src/far-0.test.ts'
const RELAY = 'src/relay.ts'
const RELAY_TEST = 'src/relay.test.ts'

const LIB_SOURCE: Source = {
	file: LIB,
	text: 'function one() { return 1 }\nfunction two() { return 2 }\nexport { one, two }\n',
}
const ONE_SOURCE: Source = { file: ONE_TEST, text: `import { one } from './lib'\nit('o', one)\n` }
const TWO_SOURCE: Source = { file: TWO_TEST, text: `import { two } from './lib'\nit('t', two)\n` }
const MOCKING_SOURCE: Source = {
	file: MOCKING_TEST,
	text: `import { one } from './lib'\nvi.mock('./lib')\nit('m', one)\n`,
}
const LIB_SOURCES: ReadonlyArray<Source> = [LIB_SOURCE, ONE_SOURCE, TWO_SOURCE, MOCKING_SOURCE]
const MID_SOURCE: Source = {
	file: MID,
	text: `import { one } from './lib'\nfunction mid() { return one() }\nexport { mid }\n`,
}

function input_of(
	sources: ReadonlyArray<Source>,
	changed: ReadonlyArray<string>,
	lines: ChangedLines = new Map(),
): SymbolInput {
	return { typescript: ts, sources, changed, lines, imports: {} }
}

function by_name(left: string, right: string): number {
	return left.localeCompare(right)
}

function far_tests(count: number): Array<Source> {
	return Array.from({ length: count }, (_, index) => ({
		file: `src/far-${String(index)}.test.ts`,
		text: `import { mid } from './mid'\nit('f', mid)\n`,
	}))
}

describe('test_symbol_select.select_from', () => {
	it('selects the tests using a changed declaration and counts them for the file', () => {
		const input = input_of(LIB_SOURCES, [LIB], new Map([[LIB, [1]]]))

		expect(test_symbol_select.select_from(input)).toEqual({
			tests: [ONE_TEST],
			reach: [{ file: LIB, count: 1 }],
			direct: [ONE_TEST],
			rings: [[ONE_TEST]],
		})
	})

	it('reads a file with no lines listed as changed whole, less the test mocking it', () => {
		const { tests } = test_symbol_select.select_from(input_of(LIB_SOURCES, [LIB]))

		expect(tests.toSorted(by_name)).toEqual([ONE_TEST, TWO_TEST])
	})

	it('follows every user while the selection stays within the cap', () => {
		const sources = [LIB_SOURCE, ONE_SOURCE, MID_SOURCE, ...far_tests(1)]
		const { tests } = test_symbol_select.select_from(
			input_of(sources, [LIB], new Map([[LIB, [1]]])),
		)

		expect(tests.toSorted(by_name)).toEqual([FAR_TEST, ONE_TEST])
	})

	// joshuafolkken/kit#8570: the one-hop fallback dropped the far users unseen, never deferred.
	it('follows every user past the cap, ring by ring, nearest first', () => {
		const far = far_tests(test_pinned_logic.MAX_TEST_FILES)
		const sources = [LIB_SOURCE, ONE_SOURCE, MID_SOURCE, ...far]
		const { tests, direct, rings } = test_symbol_select.select_from(
			input_of(sources, [LIB], new Map([[LIB, [1]]])),
		)

		expect(tests).toHaveLength(test_pinned_logic.MAX_TEST_FILES + 1)
		expect(direct).toEqual([ONE_TEST])
		expect(rings.map((ring) => ring.toSorted(by_name))).toEqual([
			[ONE_TEST],
			far.map(({ file }) => file).toSorted(by_name),
		])
	})
})

// joshuafolkken/kit#8570: `const { one } = pack` read as a load-time statement stopped the chain there.
describe('test_symbol_select.select_from — a destructured member', () => {
	const pack: Source = {
		file: 'src/pack.ts',
		text: 'function one() { return 1 }\nconst pack = { one }\nexport { pack }\n',
	}
	const opened: Source = {
		file: 'src/open.ts',
		text: `import { pack } from './pack'\nconst { one } = pack\nfunction opened() { return one() }\nexport { opened }\n`,
	}
	const relay: Source = {
		file: RELAY,
		text: `import { opened } from './open'\nfunction relay() { return opened() }\nexport { relay }\n`,
	}
	const relay_test: Source = {
		file: RELAY_TEST,
		text: `import { relay } from './relay'\nit('r', relay)\n`,
	}

	it('follows the users of the destructured name past the file destructuring it', () => {
		const sources = [pack, opened, relay, relay_test]
		const input = input_of(sources, [pack.file], new Map([[pack.file, [1]]]))

		expect(test_symbol_select.select_from(input).tests).toEqual([relay_test.file])
	})

	it('leaves out the users of a destructured name when another member changes', () => {
		const pair: Source = {
			file: pack.file,
			text: 'function one() { return 1 }\nfunction two() { return 2 }\nconst pack = { one, two }\nexport { pack }\n',
		}
		const sources = [pair, opened, relay, relay_test]
		const input = input_of(sources, [pair.file], new Map([[pair.file, [2]]]))

		expect(test_symbol_select.select_from(input).tests).toEqual([])
	})
})

// joshuafolkken/kit#9612: a new row of `durable-state-root.ts`'s `PREFIX` reached 1511 test files.
describe('test_symbol_select.select_from — a new row of a nested `as const` table', () => {
	const root: Source = {
		file: 'src/root.ts',
		text: `const PREFIX = {\n\tlog: 'log-',\n\tnew: 'new-',\n} as const\nconst root = { PREFIX }\nexport { root }\n`,
	}
	const reader: Source = {
		file: 'src/log.test.ts',
		text: `import { root } from './root'\nit('l', () => root.PREFIX.log)\n`,
	}

	it('reaches none of the readers of the other rows', () => {
		const input = input_of([root, reader], [root.file], new Map([[root.file, [3]]]))

		expect(test_symbol_select.select_from(input).tests).toEqual([])
	})
})

describe('test_symbol_select.HUB_KEYS', () => {
	it('names a declaration the repository has, so a rename cannot drop a stop unseen', () => {
		const missing = [...test_symbol_select.HUB_KEYS].filter((key) => {
			const [file = '', name = ''] = key.split('::', 2)
			const text = readFileSync(file, 'utf8')

			return !test_symbol_facts.read_file(ts, () => undefined, file, text).declarations.has(name)
		})

		expect(missing).toEqual([])
	})
})

// joshuafolkken/kit#8090: only the lines a run changed are the selection's input.
describe('test_symbol_select.with_lines', () => {
	const lines: ChangedLines = new Map([[LIB, [1]]])

	it('leaves out a tracked file with no line changed, keeping an untracked one', () => {
		const code = [LIB, MID, SOLO]

		expect(test_symbol_select.with_lines(code, lines, new Set([SOLO]))).toEqual([LIB, SOLO])
	})

	it('selects no user of a tracked file with no line changed', () => {
		const mid_lines: ChangedLines = new Map([[MID, [2]]])
		const changed = test_symbol_select.with_lines([LIB, MID], mid_lines, new Set())
		const sources = [...LIB_SOURCES, MID_SOURCE, ...far_tests(1)]
		const { tests } = test_symbol_select.select_from(input_of(sources, changed, mid_lines))

		expect(tests).toEqual([FAR_TEST])
	})

	it('selects the users of the one function changed, not those of the others', () => {
		const changed = test_symbol_select.with_lines([LIB], lines, new Set())
		const { tests } = test_symbol_select.select_from(input_of(LIB_SOURCES, changed, lines))

		expect(tests).toEqual([ONE_TEST])
		expect(tests).not.toContain(TWO_TEST)
	})
})

describe('test_symbol_select.select_from — the direct users', () => {
	it('reads the users within one file boundary as direct while following every user', () => {
		const sources = [LIB_SOURCE, ONE_SOURCE, MID_SOURCE, ...far_tests(1)]
		const { tests, direct } = test_symbol_select.select_from(
			input_of(sources, [LIB], new Map([[LIB, [1]]])),
		)

		expect(tests.toSorted(by_name)).toEqual([FAR_TEST, ONE_TEST])
		expect(direct).toEqual([ONE_TEST])
	})
})

describe('test_symbol_select.select_from — a command registry', () => {
	it('selects the tests naming a command whose registry entry changed', () => {
		const registry: Source = {
			file: REGISTRY,
			text: `const THING_COMMANDS = {\n\t'thing:do': { run: do_thing },\n}\nexport { THING_COMMANDS }\n`,
		}
		const naming: Source = { file: 'scripts/thing.test.ts', text: `run(['thing:do'])\n` }
		const input = input_of([registry, naming], [REGISTRY], new Map([[REGISTRY, [2]]]))

		expect(test_symbol_select.select_from(input).tests).toEqual([naming.file])
	})
})

describe('test_symbol_select.counts_from', () => {
	it('counts each file’s every user as though it changed alone, unswayed by a wide neighbor', () => {
		const solo: Array<Source> = [
			{ file: SOLO, text: 'function s() { return 1 }\nexport { s }\n' },
			{
				file: RELAY,
				text: `import { s } from './solo'\nexport function r() { return s() }\n`,
			},
			{ file: RELAY_TEST, text: `import { r } from './relay'\nit('r', r)\n` },
		]
		const far = far_tests(test_pinned_logic.MAX_TEST_FILES)
		const sources = [...LIB_SOURCES, MID_SOURCE, ...far, ...solo]
		const input = input_of(sources, [LIB, SOLO])

		expect(test_symbol_select.counts_from(input)).toEqual([
			{ file: LIB, count: 2 + test_pinned_logic.MAX_TEST_FILES },
			{ file: SOLO, count: 1 },
		])
	})
})

describe('test_symbol_select.changed_lines', () => {
	it('reads the added lines of a hunk and the lines either side of a pure deletion', () => {
		const diff = [
			'diff --git a/x.ts b/x.ts',
			'--- a/x.ts',
			'+++ b/x.ts',
			'@@ -3,0 +4,2 @@',
			'+a',
			'+b',
			'@@ -10,2 +11,0 @@',
			'-c',
			'-d',
			'',
		].join('\n')

		expect(test_symbol_select.changed_lines(diff)).toEqual(new Map([['x.ts', [4, 5, 11, 12]]]))
	})
})
