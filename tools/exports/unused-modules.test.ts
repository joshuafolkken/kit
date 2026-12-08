import { unused_modules, type ModuleScan } from '#tools/exports/unused-modules'
import { describe, expect, it } from 'vitest'

const MODULE = 'scripts/area/library.ts'
const IMPORTER = 'scripts/area/reader.ts'
const OWN_TEST = 'scripts/area/library.test.ts'
const OWN_ASPECT_TEST = 'scripts/area/library-edge.test.ts'
const OTHER_TEST = 'scripts/other/reader.test.ts'
const REGISTRY = 'scripts/josh/josh-commands-area.ts'
const SIBLING = 'scripts/area/spawner.ts'
const TOOL = 'tools/zeta.ts'
const PUBLIC_SOURCE = 'scripts/public/index.ts'

function scan_of(overrides: Partial<ModuleScan>): ModuleScan {
	return {
		files: [MODULE],
		imports: new Map(),
		texts: new Map(),
		public_targets: [],
		...overrides,
	}
}

function unused(overrides: Partial<ModuleScan>): Array<string> {
	return unused_modules.find(scan_of(overrides))
}

describe('unused_modules.find — importers', () => {
	it('lists a module nothing imports or names', () => {
		expect(unused({})).toStrictEqual([MODULE])
	})

	it('keeps a module another file imports', () => {
		expect(unused({ imports: new Map([[IMPORTER, [MODULE]]]) })).toStrictEqual([])
	})

	it('lists a module only its own tests import', () => {
		const imports = new Map([
			[OWN_TEST, [MODULE]],
			[OWN_ASPECT_TEST, [MODULE]],
		])

		expect(unused({ imports })).toStrictEqual([MODULE])
	})

	it('keeps a module its own non-test CLI imports, though the CLI is named after it', () => {
		const imports = new Map([['scripts/area/library-cli.ts', [MODULE]]])

		expect(unused({ imports })).toStrictEqual([])
	})

	it('keeps a test helper another module’s test imports', () => {
		expect(unused({ imports: new Map([[OTHER_TEST, [MODULE]]]) })).toStrictEqual([])
	})

	it('keeps nothing for the module importing or naming itself', () => {
		const imports = new Map([[MODULE, [MODULE]]])
		const texts = new Map([[MODULE, `see ${MODULE}`]])

		expect(unused({ imports, texts })).toStrictEqual([MODULE])
	})
})

describe('unused_modules.find — named paths', () => {
	it('keeps a CLI a registry names by its path', () => {
		const texts = new Map([[REGISTRY, `script: 'scripts/area/library.ts',`]])

		expect(unused({ texts })).toStrictEqual([])
	})

	it('keeps a module a sentence names with its closing full stop', () => {
		const texts = new Map([['docs/area.md', 'Read scripts/area/library.']])

		expect(unused({ texts })).toStrictEqual([])
	})

	it('keeps a module named through the subpath import map, with no extension', () => {
		const texts = new Map([[REGISTRY, `await import('#scripts/area/library')`]])

		expect(unused({ texts })).toStrictEqual([])
	})

	it('keeps a worker a sibling names by its file name alone', () => {
		const texts = new Map([[SIBLING, `new URL('library.ts', import.meta.url)`]])

		expect(unused({ texts })).toStrictEqual([])
	})

	it('does not read a file name named in another directory as this module', () => {
		const texts = new Map([['scripts/other/spawner.ts', `new URL('library.ts', import.meta.url)`]])

		expect(unused({ texts })).toStrictEqual([MODULE])
	})

	it('does not read a longer name as this module', () => {
		const texts = new Map([[REGISTRY, 'scripts/area/library-cli.ts and library-cli.ts']])

		expect(unused({ texts })).toStrictEqual([MODULE])
	})
})

describe('unused_modules.find — scope', () => {
	it('skips tests, fixtures, declarations and files outside scripts/ and tools/', () => {
		const files = [
			OWN_TEST,
			'scripts/area/library-fixture.ts',
			'scripts/area/types.d.ts',
			'src/lib/page.ts',
			'scripts/area/run.sh',
		]

		expect(unused({ files })).toStrictEqual([])
	})

	it('skips a public export target and sorts the rest', () => {
		const files = [TOOL, MODULE, PUBLIC_SOURCE]

		expect(unused({ files, public_targets: [PUBLIC_SOURCE] })).toStrictEqual([MODULE, TOOL])
	})
})

describe('unused_modules.package_targets', () => {
	it('collects the string leaves of exports and bin, without the leading ./', () => {
		const manifest = {
			name: 'kit',
			bin: { josh: './dist/josh.js' },
			exports: { '.': { types: './index.d.ts', default: './index.js' }, './version': './v.js' },
		}

		expect(unused_modules.package_targets(manifest)).toStrictEqual([
			'index.d.ts',
			'index.js',
			'v.js',
			'dist/josh.js',
		])
	})

	it('reads a string bin and nothing from a non-object manifest', () => {
		expect(unused_modules.package_targets({ bin: 'cli.js' })).toStrictEqual(['cli.js'])
		expect(unused_modules.package_targets('kit')).toStrictEqual([])
	})
})
