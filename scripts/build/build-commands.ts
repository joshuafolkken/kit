import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { COMMAND_MAP } from '#scripts/josh/josh-command-map'
import { BUNDLED_COMMAND_DIRECTORY, josh_in_process } from '#scripts/josh/josh-in-process'
import { run_board_worker_entry } from '#scripts/run/board/run-board-worker-entry'
import { run_board_sound_prepare_thread } from '#scripts/run/board/sound/run-board-sound-prepare-thread'
import { cost_audit_read_pool } from '#tools/cost-audit/cost-audit-read-pool'
import { build } from 'esbuild'
import { build_board_web } from './build-board-web'
import { build_inputs, dependency_boundary, place_build, source_recorder } from './build-hooks'
import { bundle_flag } from './bundle-flag'
import { hook_bundle_stamp } from './hook-bundle-stamp'
import { source_location, SOURCE_LOCATION_DEFINE } from './source-location'

const PACKAGE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT_DIR = path.join(PACKAGE_DIR, BUNDLED_COMMAND_DIRECTORY)

// Every script command is pre-built to its own `dist/commands/<script basename>.js` in one build, so
// `dist/josh.js` imports it under plain node instead of spawning tsx for its `.ts`
// (`docs/maintainers/runtime-bundling.md`). Code splitting moves what the commands share into
// `chunk-*.js` files beside them, so the common code is built once rather than into every command.
//
// **Each module keeps its source location** (`source-location.ts`): its `import.meta.url` names its
// source file, not the chunk it landed in, so a main guard fires only for the launched script and a
// path worked out from the module's own location resolves as it does from the source.
//
// **The light dependencies are inlined as the hooks' are** (`dependency_boundary`, `build-hooks.ts`):
// loading execa's, zod's and semver's graphs file by file from node_modules was most of a command's
// start, and twice over for the live board, whose worker thread loads its graph again. Every other bare
// dependency stays a runtime import.
function bundled_scripts(): Array<string> {
	const scripts = Object.values(COMMAND_MAP).flatMap((entry) => entry.script ?? [])

	return [...new Set(scripts)]
}

// Entries a bundled command starts itself rather than the dispatcher: the live board's worker thread
// (`run-board-worker-entry.ts`), its sound preparer (`run-board-sound-prepare-thread.ts`) and the cost
// audit's transcript readers (`cost-audit-read-pool.ts`), so a command built into `dist/` never starts
// tsx for them.
const THREAD_SCRIPTS = [
	run_board_worker_entry.WORKER_SCRIPT,
	run_board_sound_prepare_thread.WORKER_SCRIPT,
	cost_audit_read_pool.WORKER_SCRIPT,
]

function built_scripts(): Array<string> {
	return [...bundled_scripts(), ...THREAD_SCRIPTS]
}

function entry_point(script: string): { in: string; out: string } {
	const out = path.basename(josh_in_process.bundled_script_path(PACKAGE_DIR, script), '.js')

	return { in: path.join(PACKAGE_DIR, script), out }
}

// Place complete files before the stamp: kit's own dispatcher may launch these during a build.
// Prune removed entries after placement so a launch never finds an emptied directory.
async function build_commands(out_directory: string = OUT_DIR): Promise<string> {
	const sources = build_inputs(fileURLToPath(import.meta.url))
	const { outputFiles: files } = await build({
		absWorkingDir: PACKAGE_DIR,
		entryPoints: built_scripts().map((script) => entry_point(script)),
		outdir: out_directory,
		bundle: true,
		splitting: true,
		platform: 'node',
		format: 'esm',
		target: 'node22',
		define: { ...SOURCE_LOCATION_DEFINE, ...bundle_flag.BUNDLED_DEFINE },
		write: false,
		plugins: [dependency_boundary(), source_recorder(sources, source_location(out_directory))],
	})
	const placed = [...files, ...(await build_board_web(out_directory, sources))]
	const stamp = hook_bundle_stamp.stamp_text(
		sources,
		placed.map((file) => file.path),
	)

	place_build(out_directory, placed, stamp)

	return out_directory
}

export { build_commands, built_scripts, bundled_scripts, OUT_DIR }
