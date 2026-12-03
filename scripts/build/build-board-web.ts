import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { run_board_serve_icons } from '#scripts/run/board/run-board-serve-icons'
import { run_board_sound_sources } from '#scripts/run/board/run-board-sound-sources'
import { run_board_web_asset } from '#scripts/run/board/run-board-web-asset'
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
const ENTRY = path.join(BOARD_DIR, 'run-board-web-main.ts')
const PROCESS_STAND_IN = path.join(BOARD_DIR, 'run-board-web-process.ts')
// What an import of the board's own files resolves to in a browser, by its specifier.
const STAND_INS: ReadonlyMap<string, string> = new Map([
	['node:util', 'run-board-web-style-text.ts'],
	['node:tty', 'run-board-web-node.ts'],
	['./run-board-sound-store', 'run-board-web-sound-store.ts'],
	['./run-board-sound-player', 'run-board-web-sound-player.ts'],
])
const NODE_PREFIX = 'node:'
// The specifiers a stand-in may answer: Node's own, and the board's sound store and player.
// esbuild compiles a plugin filter as a Go regexp, which rejects the `u` flag.
// eslint-disable-next-line require-unicode-regexp
const BOUNDARY = /^(node:|\.\/run-board-sound-(store|player)$)/
// The define the browser's sound store reads the sources' digest by (`run-board-web-sound-store.ts`):
// the sound cache names a sound by it, and a browser cannot read the sources.
const SOURCES_DIGEST_DEFINE = 'process.env.JOSH_SOUND_SOURCES'

type Resolved = { path: string } | { errors: Array<{ text: string }> } | undefined
// What of an import the boundary reads.
type Import = Pick<OnResolveArgs, 'importer' | 'path'>

// A stand-in, the import left as it is for esbuild (a relative one no stand-in answers), or — for one
// of Node's — the build's failure. Only a board file's import is stood in for: a module outside the
// board that imports Node is one the view must not reach.
function resolved(args: Import): Resolved {
	const stand_in = args.importer.startsWith(BOARD_DIR) ? STAND_INS.get(args.path) : undefined

	if (stand_in !== undefined) return { path: path.join(BOARD_DIR, stand_in) }
	if (!args.path.startsWith(NODE_PREFIX)) return undefined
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

// What the bundle is built with, in memory. The third-party notices read the bundle's inputs under the
// same options (`tools/license/notices-browser.ts`), so what they name is what is sent.
function bundle_options(): BuildOptions & { plugins: Array<Plugin>; write: false } {
	return {
		absWorkingDir: PACKAGE_DIR,
		entryPoints: [{ in: ENTRY, out: run_board_web_asset.BUNDLE_NAME }],
		bundle: true,
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
		minify: true,
		legalComments: 'none',
		inject: [PROCESS_STAND_IN],
		define: { [SOURCES_DIGEST_DEFINE]: JSON.stringify(run_board_sound_sources.digest()) },
		write: false,
		plugins: [node_boundary()],
	}
}

// The bundle's one file, its first-party sources recorded in `sources` as the commands' are.
async function bundle_of(
	out_directory: string,
	sources: Map<string, Uint8Array>,
): Promise<ReadonlyArray<OutputFile>> {
	const options = bundle_options()
	const { outputFiles: files } = await build({
		...options,
		outdir: out_directory,
		plugins: [...options.plugins, source_recorder(sources, unchanged)],
	})

	return files
}

// What the board's browser side places beside the commands: the bundle and its icons.
async function build_board_web(
	out_directory: string,
	sources: Map<string, Uint8Array>,
): Promise<ReadonlyArray<Placed>> {
	return [...(await bundle_of(out_directory, sources)), ...board_web_icons(out_directory)]
}

// The boundary the bundle is built behind, for its own suite, and the options it is built with.
const board_web_boundary = { BOARD_DIR, bundle_options, node_boundary, resolved }

export { board_web_boundary, build_board_web }
