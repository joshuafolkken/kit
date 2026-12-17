import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { atomic_write } from '#scripts/lib/atomic-write'
import { import_closure } from '#scripts/lib/import-closure'
import { run_board_serve_icons } from '#scripts/run/board/serve/run-board-serve-icons'
import { run_board_sound_sources } from '#scripts/run/board/sound/run-board-sound-sources'
import { run_board_theme_addon_code } from '#scripts/run/board/theme/run-board-theme-addon-code'
import { run_board_theme_addon_host } from '#scripts/run/board/theme/run-board-theme-addon-host'
import { run_board_web_asset } from '#scripts/run/board/web/run-board-web-asset'
import {
	build,
	type BuildOptions,
	type OnResolveArgs,
	type OutputFile,
	type Plugin,
	type PluginBuild,
} from 'esbuild'
import { source_recorder, type Placed } from './build-hooks'

// joshuafolkken/kit#9182: the live board's view bundled for a browser — `run_board_live.watch` and
// everything it draws with, the code a terminal board runs, behind browser-side ports
// (`run-board-web-main.ts`) — so a served board's server sends the round and every frame is drawn
// where it is watched.
//
// It is built with the commands (`build-commands.ts`) and placed beside them under their stamp: its
// sources are inputs of `dist/commands`, so `pnpm josh` rebuilds it as it does a command.
//
// **Nothing of Node is bundled.** What the view imports of Node resolves to a browser stand-in, each
// named in `STAND_INS`: `node:util`'s `styleText` and `stripVTControlCharacters`, in the files that
// paint; `node:tty`'s colour depth; and the two modules through which
// the board's sounds reach the machine — the WAV cache and the OS player — which in a browser are the
// synth's samples played by the page. Any other `node:` import fails the build and names its importer,
// so the gather side or a file read can never ride in unnoticed. A `process` the view reads is the
// stand-in injected here (`run-board-web-process.ts`).

const PACKAGE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const BOARD_DIR = path.join(PACKAGE_DIR, 'scripts', 'run', 'board')
const WEB_DIR = path.join(BOARD_DIR, 'web')
const ENTRY = path.join(WEB_DIR, 'run-board-web-main.ts')
// The sound preparer's worker, built beside the page's bundle in the same build — the same stand-ins,
// `process` and sources digest — so its sounds carry the names the page's do.
const WORKER_ENTRY = path.join(WEB_DIR, 'run-board-web-sound-worker.ts')
const PROCESS_STAND_IN = path.join(WEB_DIR, 'run-board-web-process.ts')
// joshuafolkken/kit#9398: a stand-in that writes, reads back or names what the browser stores seeds the
// browser's sound digest (`sources_digest`), so changing how it stores names every stored sound anew;
// any other says why it cannot change a stored sound's bytes or name.
type StandIn = { file: string; stores: true } | { file: string; stores: false; because: string }

// What an import of the board's own files resolves to in a browser, by its specifier — a board file's
// by its name, as its importers sit in different directories (joshuafolkken/kit#9512). The stand-ins
// are in `web/`.
const STAND_INS: ReadonlyMap<string, StandIn> = new Map([
	[
		'node:util',
		{ file: 'run-board-web-style-text.ts', stores: false, because: 'paints text; stores nothing' },
	],
	[
		'node:tty',
		{ file: 'run-board-web-node.ts', stores: false, because: 'answers the colour depth only' },
	],
	['run-board-sound-store', { file: 'run-board-web-sound-store.ts', stores: true }],
	[
		'run-board-sound-player',
		{
			file: 'run-board-web-sound-player.ts',
			stores: false,
			because: 'plays what the store holds, by the key the store names; never writes it',
		},
	],
	[
		'run-board-theme-addon-load',
		{
			file: 'run-board-web-theme-addon-load.ts',
			stores: false,
			because: 'lists the theme add-ons bundled with the view; stores nothing',
		},
	],
	[
		'run-board-theme-addon-find',
		{
			file: 'run-board-web-theme-addon-find.ts',
			stores: false,
			because: 'finds no installed add-on, the browser having no package.json; stores nothing',
		},
	],
])
const NODE_PREFIX = 'node:'
// The specifiers a stand-in may answer: Node's own, the board's sound store and player, and its theme
// add-on loader, whose top-level await the bundle's `iife` format does not hold, and finder, which reads
// the consumer's package.json from disk.
// esbuild compiles a plugin filter as a Go regexp, which rejects the `u` flag.
const SPECIFIER = String.raw`^(node:|(?:\.{1,2}|#scripts)/(?:[\w.-]+/)*run-board-(sound-store|sound-player|theme-addon-load|theme-addon-find)$)`
// eslint-disable-next-line require-unicode-regexp
const BOUNDARY = new RegExp(SPECIFIER)
// The define the browser's sound store reads the sources' digest by (`run-board-web-sound-store.ts`):
// the sound cache names a sound by it, and a browser cannot read the sources.
const SOURCES_DIGEST_DEFINE = 'process.env.JOSH_SOUND_SOURCES'
// The installed theme add-ons `run:board:build` bundles: the list the browser's loader reads
// (`run-board-web-theme-addon-installed.ts`), replaced by one importing each add-on's file, and the
// add-on API entry each imports kit by, read from kit's own source so the bundle holds one copy of it
// and its imports meet the boundary above.
// eslint-disable-next-line require-unicode-regexp
const INSTALLED_LIST = /(?:^|\/)run-board-web-theme-addon-installed$/
// eslint-disable-next-line require-unicode-regexp
const KIT_SPECIFIER = /^@joshuafolkken\/kit\//
// The source each kit entry an add-on imports is built from, so the bundle holds one kit: the one it
// builds itself (`run-board-theme-addon-host.ts`).
const HOST_FILES = run_board_theme_addon_host.files()
const INSTALLED_NAMESPACE = 'board-web-installed-addons'

type Resolved = { path: string } | { errors: Array<{ text: string }> } | undefined
// What of an import the boundary reads.
type Import = Pick<OnResolveArgs, 'importer' | 'path'>

// A stand-in, the import left as it is for esbuild (a relative or `#scripts` one no stand-in answers), or — for one
// of Node's — the build's failure. Only a board file's import is stood in for: a module outside the
// board that imports Node is one the view must not reach.
function resolved(args: Import): Resolved {
	const is_node = args.path.startsWith(NODE_PREFIX)
	const key = is_node ? args.path : path.posix.basename(args.path)
	const stand_in = args.importer.startsWith(BOARD_DIR) ? STAND_INS.get(key) : undefined

	if (stand_in !== undefined) return { path: path.join(WEB_DIR, stand_in.file) }
	if (!is_node) return undefined
	const importer = path.relative(PACKAGE_DIR, args.importer)

	return { errors: [{ text: `${args.path} is not in a browser: imported by ${importer}` }] }
}

function node_boundary(): Plugin {
	return {
		name: 'board-web-node-boundary',
		setup(plugin_build: PluginBuild): void {
			plugin_build.onResolve({ filter: BOUNDARY }, resolved)
		},
	}
}

// The add-on imported from `file` as the `index`th, with the digest of its code as data: the browser
// reads no file, so its WAV names match the terminal's (`run-board-theme-addon-code.ts`).
function installed_entry(file: string, index: number): string {
	const digest = JSON.stringify(run_board_theme_addon_code.digest_of(file))

	return `{ ...addon_${String(index)}, code_digest: ${digest} }`
}

// The installed add-ons' list as a module: each of `files` imported for its `ADDON`, in order.
function installed_source(files: ReadonlyArray<string>): string {
	const imports = files.map(
		(file, index) => `import { ADDON as addon_${String(index)} } from ${JSON.stringify(file)}`,
	)
	const names = files.map((file, index) => installed_entry(file, index)).join(', ')

	return [
		...imports,
		`export const run_board_web_theme_addon_installed = { ADDONS: [${names}] }`,
	].join('\n')
}

// The source `specifier` is built from where it names a kit entry the host hands an add-on; none leaves
// it to esbuild, the add-on's own copy.
function host_entry(specifier: string): { path: string } | undefined {
	const file = HOST_FILES.get(specifier)

	return file === undefined ? undefined : { path: file }
}

// The installed add-ons at `files` bundled with the view; none leaves kit's own list, empty, as it is.
function installed_addons(files: ReadonlyArray<string>): Plugin {
	return {
		name: INSTALLED_NAMESPACE,
		setup(plugin_build: PluginBuild): void {
			if (files.length === 0) return
			plugin_build.onResolve({ filter: INSTALLED_LIST }, (args) => ({
				path: path.posix.basename(args.path),
				namespace: INSTALLED_NAMESPACE,
			}))
			plugin_build.onResolve({ filter: KIT_SPECIFIER }, (args) => host_entry(args.path))
			plugin_build.onLoad({ filter: INSTALLED_LIST, namespace: INSTALLED_NAMESPACE }, () => ({
				contents: installed_source(files),
				loader: 'js',
				resolveDir: PACKAGE_DIR,
			}))
		},
	}
}

// The sources the browser's stored sounds depend on, in a stable order: the terminal's, and the closure
// of the stand-ins that decide what the browser stores. Composed here rather than in
// `run-board-sound-sources.ts`, which hashes its own text: changing it would rename a terminal's sounds.
function browser_sources(): Array<string> {
	const stored = [...STAND_INS.values()]
		.filter((stand_in) => stand_in.stores)
		.map((stand_in) => path.join(WEB_DIR, stand_in.file))
	const files = new Set([...run_board_sound_sources.sources(), ...import_closure.closure(stored)])

	return [...files].toSorted((left, right) => left.localeCompare(right))
}

// The digest the browser's stored sounds are named by; a terminal's leaves the stand-ins out, so its
// stored sounds are kept.
function sources_digest(): string {
	return run_board_sound_sources.digest(browser_sources())
}

function unchanged(source: string): string {
	return source
}

// joshuafolkken/kit#9349: the served board's icons, drawn from the logo and placed beside the bundle,
// where the server reads them (`run-board-serve-icons.ts`).
function board_web_icons(out_directory: string): Array<Placed> {
	return run_board_serve_icons.drawn_files().map(({ file, contents }) => ({
		path: path.join(out_directory, file),
		contents,
	}))
}

// What the bundle is built with, in memory, its files named under `out_directory` — required, as the
// page and its worker are two entries. The third-party notices read the bundle's inputs under the same
// options (`tools/license/notices-browser.ts`), so what they name is what is sent. `installed` names
// the installed add-ons' files bundled with the view (`installed_addons`); kit's own build has none.
function bundle_options(
	out_directory: string,
	installed: ReadonlyArray<string> = [],
): BuildOptions & { plugins: Array<Plugin>; write: false } {
	return {
		absWorkingDir: PACKAGE_DIR,
		outdir: out_directory,
		entryPoints: [
			{ in: ENTRY, out: run_board_web_asset.BUNDLE_NAME },
			{ in: WORKER_ENTRY, out: run_board_web_asset.WORKER_NAME },
		],
		bundle: true,
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
		minify: true,
		legalComments: 'none',
		inject: [PROCESS_STAND_IN],
		define: { [SOURCES_DIGEST_DEFINE]: JSON.stringify(sources_digest()) },
		write: false,
		plugins: [node_boundary(), installed_addons(installed)],
	}
}

// The bundle's one file, its first-party sources recorded in `sources` as the commands' are.
async function bundle_of(
	out_directory: string,
	sources: Map<string, Uint8Array>,
	installed: ReadonlyArray<string>,
): Promise<ReadonlyArray<OutputFile>> {
	const options = bundle_options(out_directory, installed)
	const { outputFiles: files } = await build({
		...options,
		plugins: [...options.plugins, source_recorder(sources, unchanged)],
	})

	return files
}

// What the board's browser side places beside the commands: the bundle and its icons.
async function build_board_web(
	out_directory: string,
	sources: Map<string, Uint8Array>,
	installed: ReadonlyArray<string> = [],
): Promise<ReadonlyArray<Placed>> {
	return [
		...(await bundle_of(out_directory, sources, installed)),
		...board_web_icons(out_directory),
	]
}

// The board's browser side rebuilt in a project with the installed add-ons at `installed`
// (`run:board:build`) and written to `out_directory`, the project's own, where a served board reads it
// before kit's (`run-board-serve-bundle.ts`); the files written.
async function rebuild_board_web(
	installed: ReadonlyArray<string>,
	out_directory: string,
): Promise<ReadonlyArray<string>> {
	const placed = await build_board_web(out_directory, new Map(), installed)

	for (const file of placed) atomic_write.replace_file(file.path, file.contents)

	return placed.map((file) => file.path)
}

// The boundary the bundle is built behind, for its own suite, and the options it is built with.
const board_web_boundary = {
	BOARD_DIR,
	BOUNDARY,
	WEB_DIR,
	STAND_INS,
	browser_sources,
	bundle_options,
	host_entry,
	installed_source,
	node_boundary,
	resolved,
	sources_digest,
}

export { board_web_boundary, build_board_web, rebuild_board_web }
