import path from 'node:path'
import { board_web_boundary } from '#scripts/build/build-board-web'
import { package_name } from '#scripts/build/build-hooks'
import { build } from 'esbuild'
import { notices_graph } from './notices-graph'

// The npm packages the served board's browser bundle carries, read off esbuild's own account of the
// bundle's inputs (its metafile) rather than off the imports, so the notices cannot disagree with what
// is sent: a package reached through a dependency, or one a stand-in replaces, is counted as esbuild
// counts it. Built in memory, with no network, and from the installed files only.

const NODE_MODULES_SEGMENT = 'node_modules/'
const ENTRY_FILE = 'run-board-web-main.ts'
const PROCESS_STAND_IN = 'run-board-web-process.ts'
const { BOARD_DIR, node_boundary } = board_web_boundary

// The installed files the bundle reads, relative to `root_directory`.
async function bundle_inputs(root_directory: string): Promise<Array<string>> {
	const { metafile } = await build({
		absWorkingDir: root_directory,
		entryPoints: [path.join(BOARD_DIR, ENTRY_FILE)],
		bundle: true,
		platform: 'browser',
		format: 'iife',
		write: false,
		metafile: true,
		logLevel: 'silent',
		inject: [path.join(BOARD_DIR, PROCESS_STAND_IN)],
		plugins: [node_boundary()],
	})

	return Object.keys(metafile.inputs).filter((file) => file.includes(NODE_MODULES_SEGMENT))
}

// The directory of the package an installed file belongs to: its last `node_modules/` and the name.
function package_directory(file: string): string {
	const at = file.lastIndexOf(NODE_MODULES_SEGMENT) + NODE_MODULES_SEGMENT.length

	return file.slice(0, at) + package_name(file.slice(at))
}

// `name@version` of each package the installed `inputs` belong to.
function bundled_keys(root_directory: string, inputs: ReadonlyArray<string>): Set<string> {
	const directories = new Set(inputs.map((file) => package_directory(file)))

	return new Set(
		[...directories].map((directory) =>
			notices_graph.key_of(notices_graph.read_manifest(path.join(root_directory, directory))),
		),
	)
}

const notices_browser = { bundle_inputs, bundled_keys }

export { notices_browser }
