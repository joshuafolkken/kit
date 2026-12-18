import { readFileSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { file_reader } from '#scripts/lib/read-file'
import { run_board_serve_icons } from '#scripts/run/board/serve/run-board-serve-icons'
import { run_board_sound_sources } from '#scripts/run/board/sound/run-board-sound-sources'
import { run_board_theme_addon_fixture } from '#scripts/run/board/theme/addon/run-board-theme-addon-fixture'
import { run_board_theme_addon_code } from '#scripts/run/board/theme/run-board-theme-addon-code'
import { build, type OnResolveArgs } from 'esbuild'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { board_web_boundary, build_board_web } from './build-board-web'

// joshuafolkken/kit#9182: nothing of Node reaches the browser bundle — the board's own imports of Node
// resolve to its browser stand-ins, and any other `node:` import fails the build naming its importer.

const {
	BOARD_DIR,
	BOUNDARY,
	WEB_DIR,
	STAND_INS,
	browser_sources,
	node_boundary,
	resolved,
	sources_digest,
} = board_web_boundary
const WEB_SOUND_STORE_FILE = 'run-board-web-sound-store.ts'
const WEB_SOUND_STORE = path.join(WEB_DIR, WEB_SOUND_STORE_FILE)
const WEB_SOUND_PLAYER = path.join(WEB_DIR, 'run-board-web-sound-player.ts')
const BOARD_FILE = path.join(BOARD_DIR, 'run-board-paint.ts')
const OUTSIDE_FILE = path.join(BOARD_DIR, '..', '..', 'lib', 'home-tilde.ts')
const SOUND_STORE_KEY = 'run-board-sound-store'
const SOUND_STORE = `./sound/${SOUND_STORE_KEY}`
const made: Array<string> = []
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function import_of(specifier: string, importer: string): Pick<OnResolveArgs, 'importer' | 'path'> {
	return { path: specifier, importer }
}

async function removed(directory: string): Promise<void> {
	await rm(directory, { recursive: true })
}

// Every source read as it is, but the browser's sound store's text changed.
function with_store_changed(file: string): string | undefined {
	const text = readFileSync(file, 'utf8')

	return file === WEB_SOUND_STORE ? `${text}\n// changed` : text
}

afterEach(async () => {
	vi.restoreAllMocks()
	await Promise.all(made.splice(0).map(async (directory) => await removed(directory)))
})

// joshuafolkken/kit#9398: the browser names its stored sounds by a digest that covers the stand-ins
// deciding what it stores; a terminal's digest, and so its stored sounds, stay as they were.
describe('board_web_boundary.sources_digest', () => {
	it("changes with the browser's sound store, and the terminal's digest does not", () => {
		const browser = sources_digest()
		const terminal = run_board_sound_sources.digest()

		vi.spyOn(file_reader, 'read_if_readable').mockImplementation(with_store_changed)

		expect(sources_digest()).not.toBe(browser)
		expect(run_board_sound_sources.digest()).toBe(terminal)
	})

	it('covers every stand-in that stores, and each other one says why it cannot', () => {
		const browser = browser_sources()

		for (const stand_in of STAND_INS.values()) {
			const file = path.join(WEB_DIR, stand_in.file)

			if (stand_in.stores) expect(browser).toContain(file)
			else expect(stand_in.because).not.toBe('')
		}

		expect(STAND_INS.get(SOUND_STORE_KEY)).toStrictEqual({
			file: WEB_SOUND_STORE_FILE,
			stores: true,
		})
		expect(browser).toStrictEqual(expect.arrayContaining(run_board_sound_sources.sources()))
		expect(run_board_sound_sources.sources()).not.toContain(WEB_SOUND_STORE)
	})
})

describe('board_web_boundary.resolved', () => {
	it("resolves the board's Node imports to their browser stand-ins", () => {
		expect(resolved(import_of('node:util', BOARD_FILE))).toStrictEqual({
			path: path.join(WEB_DIR, 'run-board-web-style-text.ts'),
		})
		expect(resolved(import_of(SOUND_STORE, BOARD_FILE))).toStrictEqual({
			path: WEB_SOUND_STORE,
		})
	})
})

// joshuafolkken/kit#9512: the sound store's importers sit in different board directories.
describe('board_web_boundary.resolved by name', () => {
	it('stands in for the sound store and player by name, from any board directory', () => {
		const sound_file = path.join(BOARD_DIR, 'sound', 'run-board-sound-desk.ts')
		const web_file = path.join(WEB_DIR, 'run-board-web-main.ts')

		expect(resolved(import_of(`./${SOUND_STORE_KEY}`, sound_file))).toStrictEqual({
			path: WEB_SOUND_STORE,
		})
		expect(resolved(import_of('../sound/run-board-sound-player', web_file))).toStrictEqual({
			path: WEB_SOUND_PLAYER,
		})
	})

	it('stands in for the sound player named by the #scripts alias', () => {
		const web_file = path.join(WEB_DIR, 'run-board-web-ports.ts')
		const specifier = '#scripts/run/board/sound/run-board-sound-player'

		expect(BOUNDARY.test(specifier)).toBe(true)
		expect(resolved(import_of(specifier, web_file))).toStrictEqual({ path: WEB_SOUND_PLAYER })
	})

	// The loader's top-level await is one the bundle's `iife` format does not hold.
	it('stands in for the theme add-on loader with the add-ons bundled with the view', () => {
		const theme_file = path.join(BOARD_DIR, 'theme', 'run-board-theme-addons.ts')
		const specifier = './run-board-theme-addon-load'

		expect(BOUNDARY.test(specifier)).toBe(true)
		expect(resolved(import_of(specifier, theme_file))).toStrictEqual({
			path: path.join(WEB_DIR, 'run-board-web-theme-addon-load.ts'),
		})
	})

	// The finder reads the project's package.json from disk, which a browser has none of.
	it('stands in for the theme add-on finder with one that finds none', () => {
		const theme_file = path.join(BOARD_DIR, 'theme', 'run-board-theme-names.ts')
		const specifier = './run-board-theme-addon-find'

		expect(BOUNDARY.test(specifier)).toBe(true)
		expect(resolved(import_of(specifier, theme_file))).toStrictEqual({
			path: path.join(WEB_DIR, 'run-board-web-theme-addon-find.ts'),
		})
	})
})

describe('board_web_boundary.resolved outside the stand-ins', () => {
	it('fails a Node import no stand-in answers, naming its importer', () => {
		expect(resolved(import_of('node:fs', BOARD_FILE))).toStrictEqual({
			errors: [
				{ text: 'node:fs is not in a browser: imported by scripts/run/board/run-board-paint.ts' },
			],
		})
	})

	it('answers no Node import from outside the board, even one the board has a stand-in for', () => {
		expect(resolved(import_of('node:util', OUTSIDE_FILE))).toHaveProperty('errors')
	})

	// joshuafolkken/kit#9377: no dependency of the view asks for `buffer` now, so none is stood in for.
	it('leaves a dependency import and any other relative import to esbuild', () => {
		expect(resolved(import_of('buffer', OUTSIDE_FILE))).toBeUndefined()
		expect(resolved(import_of('./run-board-paint', BOARD_FILE))).toBeUndefined()
	})

	it("stands in for no board file's `buffer`", () => {
		expect(resolved(import_of('buffer', BOARD_FILE))).toBeUndefined()
	})

	it('stands in for no import from outside the board, a sound store specifier included', () => {
		expect(resolved(import_of(SOUND_STORE, OUTSIDE_FILE))).toBeUndefined()
	})
})

// The bundle's sounds are named by the sources built into it, as a terminal's are by the sources beside it.
describe('build_board_web', () => {
	it('builds the digest of the sound sources into the bundle', async () => {
		const directory = await mkdtemp(path.join(tmpdir(), 'board-web-digest-'))

		made.push(directory)

		const files = await build_board_web(directory, new Map())
		const text = files.map((file) => Buffer.from(file.contents).toString()).join('')

		expect(text).toContain(sources_digest())
	})

	it("records the first-party sources it bundles, the page's and the worker's entries among them", async () => {
		const directory = await mkdtemp(path.join(tmpdir(), 'board-web-sources-'))
		const sources = new Map<string, Uint8Array>()

		made.push(directory)

		await build_board_web(directory, sources)

		expect([...sources.keys()]).toEqual(
			expect.arrayContaining([
				'scripts/run/board/web/run-board-web-main.ts',
				'scripts/run/board/web/run-board-web-sound-worker.ts',
			]),
		)
		expect([...sources.keys()]).not.toContainEqual(expect.stringContaining('node_modules'))
	})

	it('places every icon beside the bundle as a PNG', async () => {
		const directory = await mkdtemp(path.join(tmpdir(), 'board-web-icons-'))

		made.push(directory)

		const files = await build_board_web(directory, new Map())
		const icons = files.filter((file) => file.path.endsWith('.png'))

		expect(icons.map((file) => file.path)).toStrictEqual(
			run_board_serve_icons.ICONS.map((icon) => path.join(directory, `${icon.stem}.png`)),
		)

		for (const icon of icons) {
			expect(Buffer.from(icon.contents).subarray(0, 8)).toStrictEqual(PNG_SIGNATURE)
		}
	})
})

// An add-on's import of a kit entry the host hands it builds kit's own source in, so the bundle holds one
// kit; any other kit entry is left to esbuild, which finds the add-on's own copy.
describe('board_web_boundary.host_entry', () => {
	it('builds the theme entry from kit’s own source', () => {
		expect(board_web_boundary.host_entry('@joshuafolkken/kit/theme')).toStrictEqual({
			path: path.join(BOARD_DIR, 'theme', 'addon', 'run-board-theme-addon-api.ts'),
		})
	})

	it.each(['@joshuafolkken/kit/theme/testing', '@joshuafolkken/kit/version', '@joshuafolkken/kit'])(
		'leaves %s to esbuild',
		(specifier) => {
			expect(board_web_boundary.host_entry(specifier)).toBeUndefined()
		},
	)
})

// The browser reads no add-on file, so the installed list carries each add-on's code digest as data —
// the one the terminal's loader attaches, so the two name the add-on's WAVs alike.
describe('board_web_boundary.installed_source', () => {
	it('carries each add-on’s code digest, the one the terminal’s loader attaches', async () => {
		const directory = await mkdtemp(path.join(tmpdir(), 'board-web-addon-'))
		const file = path.join(directory, 'index.js')

		made.push(directory)
		await writeFile(file, 'export const ADDON = {}\n')
		const { ADDON } = run_board_theme_addon_fixture
		const { code_digest = '' } = run_board_theme_addon_code.with_code(ADDON, file)

		expect(code_digest).not.toBe('')
		expect(board_web_boundary.installed_source([file])).toContain(
			`{ ...addon_0, code_digest: ${JSON.stringify(code_digest)} }`,
		)
	})
})

describe('board_web_boundary.node_boundary', () => {
	it('fails a build whose source imports Node', async () => {
		const directory = await mkdtemp(path.join(tmpdir(), 'board-web-'))
		const entry = path.join(directory, 'entry.ts')

		made.push(directory)
		await writeFile(entry, "import { readFileSync } from 'node:fs'\nconsole.log(readFileSync)\n")

		await expect(
			build({
				entryPoints: [entry],
				bundle: true,
				write: false,
				logLevel: 'silent',
				plugins: [node_boundary()],
			}),
		).rejects.toThrow('node:fs is not in a browser')
	})
})
