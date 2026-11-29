import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { run_board_web_asset } from '#scripts/run/board/run-board-web-asset'
import { build, type OnResolveArgs, type OutputFile, type Plugin, type PluginBuild } from 'esbuild'
import { source_recorder } from './build-hooks'

// joshuafolkken/kit#9182: the live board's view bundled for a browser — `run_board_live.watch` and
// everything it draws with, the code a terminal board runs, behind browser-side ports
// (`run-board-web-main.ts`) — so a served board's server sends the round and every frame is drawn
// where it is watched.
//
// **Not part of `pnpm build` yet: the bundle does not build.** The view's import closure leaves the
// board directory for modules that read the disk, start processes and call GitHub — the lane, backlog,
// issue and run-event modules a draw-side file takes a constant or a predicate from — so this build
// fails on every such import, each named with its importer. `build-commands.ts` is to call it and
// place its file under the commands' stamp, so `pnpm josh` rebuilds it as it does a command, once the
// closure is cut.
//
// **Nothing of Node is bundled.** `node:util` is the one built-in the view itself imports —
// `styleText` and `stripVTControlCharacters`, in the files that paint — and resolves to their browser
// stand-in (`run-board-web-style-text.ts`); any other `node:` import fails the build and names its
// importer, so the gather side, the host's sound player or a file read can never ride in unnoticed.
// A `process` the view reads is the stand-in injected here (`run-board-web-process.ts`).

const PACKAGE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const BOARD_DIR = path.join(PACKAGE_DIR, 'scripts', 'run', 'board')
const ENTRY = path.join(BOARD_DIR, 'run-board-web-main.ts')
const STYLE_STAND_IN = path.join(BOARD_DIR, 'run-board-web-style-text.ts')
const PROCESS_STAND_IN = path.join(BOARD_DIR, 'run-board-web-process.ts')
const NODE_UTIL = 'node:util'
// esbuild compiles a plugin filter as a Go regexp, which rejects the `u` flag.
// eslint-disable-next-line require-unicode-regexp
const NODE_BUILTIN = /^node:/

type Resolved = { path: string } | { errors: Array<{ text: string }> }

// The stand-in serves the board's own files alone: a module outside them that imports `node:util` is
// one the view must not reach.
function resolved(args: OnResolveArgs): Resolved {
	if (args.path === NODE_UTIL && args.importer.startsWith(BOARD_DIR)) {
		return { path: STYLE_STAND_IN }
	}

	const importer = path.relative(PACKAGE_DIR, args.importer)

	return { errors: [{ text: `${args.path} is not in a browser: imported by ${importer}` }] }
}

function node_boundary(): Plugin {
	return {
		name: 'board-web-node-boundary',
		setup(plugin_build: PluginBuild): void {
			plugin_build.onResolve({ filter: NODE_BUILTIN }, resolved)
		},
	}
}

function unchanged(source: string): string {
	return source
}

// The bundle's one file, its first-party sources recorded in `sources` as the commands' are.
async function build_board_web(
	out_directory: string,
	sources: Map<string, Uint8Array>,
): Promise<ReadonlyArray<OutputFile>> {
	const { outputFiles: files } = await build({
		absWorkingDir: PACKAGE_DIR,
		entryPoints: [{ in: ENTRY, out: run_board_web_asset.BUNDLE_NAME }],
		outdir: out_directory,
		bundle: true,
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
		minify: true,
		legalComments: 'none',
		inject: [PROCESS_STAND_IN],
		write: false,
		plugins: [node_boundary(), source_recorder(sources, unchanged)],
	})

	return files
}

export { build_board_web }
