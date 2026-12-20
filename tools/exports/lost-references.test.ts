import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { lost_references } from '#tools/exports/lost-references'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'

const FILE = 'user.ts'
const make_directory = temporary_directory()

function lost(before: string, after: string): Array<string> {
	return [...lost_references.lost_names(FILE, before, after)].toSorted((left, right) =>
		left.localeCompare(right),
	)
}

describe('lost_references.lost_names', () => {
	it.each<[string, string, string, Array<string>]>([
		['a dropped member access', 'ns.a()\nns.b()', 'ns.a()', ['b', 'ns']],
		['a dropped string element access', "ns['b']", '', ['b', 'ns']],
		['a dropped escape of the whole namespace', 'take(ns)\nns.a()', 'ns.a()', ['ns', 'take']],
		['a nested path', 'outer.inner.c', '', ['c', 'inner', 'outer']],
	])('names every segment of %s', (_label, before, after, expected) => {
		expect(lost(before, after)).toStrictEqual(expected)
	})

	it('keeps a member access lost while a local of the same name stays', () => {
		expect(lost('ns.output\nconst output = 1', 'const output = 1')).toStrictEqual(['ns', 'output'])
	})

	it('names nothing where every access stays, whatever else changed', () => {
		expect(lost('ns.a()', 'ns.a()\nconst more = 1')).toStrictEqual([])
	})

	it('ignores the import declarations, so a kept import hides no lost escape', () => {
		const IMPORT = "import { ns } from './ns'\n"

		expect(lost(`${IMPORT}take(ns)`, IMPORT)).toStrictEqual(['ns', 'take'])
	})

	it('adds the original name of an import alias whose escape was dropped', () => {
		const IMPORT = "import { spare as s } from './spare'\n"

		expect(lost(`${IMPORT}take(s)`, IMPORT)).toStrictEqual(['s', 'spare', 'take'])
	})
})

function written_file(name: string, text: string): string {
	const file = path.join(make_directory('lost-references-'), name)

	writeFileSync(file, text)

	return file
}

function namespace_file(): string {
	return written_file('ns.ts', 'const ns = { a: 1 }\nexport { ns }')
}

describe('lost_references.declares_any', () => {
	it.each<[string, Array<string>, boolean]>([
		['its member name', ['a'], true],
		['its namespace name', ['ns'], true],
		['no name it declares', ['other'], false],
		['no name at all', [], false],
	])('answers for %s', (_label, names, expected) => {
		expect(lost_references.declares_any(namespace_file(), new Set(names))).toBe(expected)
	})

	it('answers false for a file that cannot be read', () => {
		const missing = path.join(path.dirname(namespace_file()), 'missing.ts')

		expect(lost_references.declares_any(missing, new Set(['a']))).toBe(false)
	})

	it('answers true for the alias a namespace is exported under', () => {
		const file = written_file('spare.ts', 'const spare = { a: 1 }\nexport { spare as tools }')

		expect(lost_references.declares_any(file, new Set(['tools']))).toBe(true)
	})
})
