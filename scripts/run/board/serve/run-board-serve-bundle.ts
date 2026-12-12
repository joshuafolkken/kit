import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { JOSH_TMP_DIRECTORY } from '#scripts/lib/josh-temporary-directory'
import { run_board_theme_names } from '#scripts/run/board/theme/run-board-theme-names'
import { run_board_web_asset } from '#scripts/run/board/web/run-board-web-asset'
import { run_board_serve_digest } from './run-board-serve-digest'

// joshuafolkken/kit#9182: the board's browser bundle as a served board answers it
// (`scripts/build/build-board-web.ts`): read once as the server starts, from beside the built commands
// — this file's own directory once built, `dist/commands` from the sources — and answered under a name
// carrying a digest of its text, so a browser keeps it until it changes. With no bundle built the page
// loads none and says so (`run-board-serve-page.ts`).
//
// joshuafolkken/kit#9349: the icons built beside it are read from the same places (`built_of`).

const DIRECTORIES = [
	new URL('./', import.meta.url),
	new URL('../../../../dist/commands/', import.meta.url),
]

interface Bundle {
	path: string
	body: Buffer
}

async function read_first(candidates: ReadonlyArray<URL>): Promise<Buffer | undefined> {
	const [first, ...rest] = candidates

	if (first === undefined) return undefined

	try {
		return await readFile(first)
	} catch {
		return await read_first(rest)
	}
}

// A file the build placed beside the commands, from the first of `directories` that has it; none where
// it is not built.
async function built_of(
	file: string,
	directories: ReadonlyArray<URL> = DIRECTORIES,
): Promise<Buffer | undefined> {
	return await read_first(directories.map((directory) => new URL(file, directory)))
}

// The script built as `<name>.js` and the path it is answered on; none where it is not built.
async function script_of(
	name: string,
	directories: ReadonlyArray<URL>,
): Promise<Bundle | undefined> {
	const body = await built_of(`${name}.js`, directories)

	if (body === undefined) return undefined

	return { path: run_board_serve_digest.digested_path(name, 'js', body), body }
}

// The bundle and the path it is answered on; none where it is not built.
async function bundle_of(
	directories: ReadonlyArray<URL> = DIRECTORIES,
): Promise<Bundle | undefined> {
	return await script_of(run_board_web_asset.BUNDLE_NAME, directories)
}

// The sound preparer's worker script (`run-board-web-sound-worker.ts`), answered as the bundle is;
// none where it is not built, and every ask the page makes then fails: it plays only what its store
// holds.
async function worker_of(
	directories: ReadonlyArray<URL> = DIRECTORIES,
): Promise<Bundle | undefined> {
	return await script_of(run_board_web_asset.WORKER_NAME, directories)
}

// The path a page loads when there is no bundle: one nothing is served on.
const NO_BUNDLE = `/${run_board_web_asset.BUNDLE_NAME}.missing.js`

// The project's own build (`run:board:build`, `run-board-build-main.ts`): the files kit's build places
// beside the commands, built with the theme add-ons the project installs, under the project's
// git-ignored `.josh/tmp/` — never in kit's install, which another project may share. Beside them, the
// stamp of the kit build it was made for: the digest of kit's own bundle, so a kit updated or rebuilt
// since is told apart, whatever its version says.
const PROJECT_BUILD_DIRECTORY = path.join(JOSH_TMP_DIRECTORY, 'board-web')
const STAMP_FILE = 'run-board-web.kit'

// Where the project at `root` (the one its theme add-ons are found in) keeps its build.
function project_directory(
	root: string = run_board_theme_names.FOUND.root ?? process.cwd(),
): string {
	return path.join(root, PROJECT_BUILD_DIRECTORY)
}

// The stamp of kit's own build: its bundle's digest; empty where none is built.
async function kit_stamp(directories: ReadonlyArray<URL> = DIRECTORIES): Promise<string> {
	const body = await built_of(run_board_web_asset.BUNDLE_FILE, directories)

	return body === undefined ? '' : createHash('sha256').update(body).digest('hex')
}

async function text_of(file: string): Promise<string | undefined> {
	try {
		return await readFile(file, 'utf8')
	} catch {
		return undefined
	}
}

// The directories a served board reads from: the project's build first where it was made for this
// kit build, then kit's own. One made for another is passed over with a warning to rebuild it.
async function served_directories(
	directory: string = project_directory(),
): Promise<ReadonlyArray<URL>> {
	const stamp = await text_of(path.join(directory, STAMP_FILE))

	if (stamp === undefined) return DIRECTORIES

	if (stamp === (await kit_stamp())) {
		return [pathToFileURL(`${directory}${path.sep}`), ...DIRECTORIES]
	}

	console.warn(
		`run:board: the web board in ${directory} was built for another kit build; serving kit's own without theme add-ons — rerun \`pnpm josh run:board:build\``,
	)

	return DIRECTORIES
}

const run_board_serve_bundle = {
	NO_BUNDLE,
	STAMP_FILE,
	built_of,
	bundle_of,
	kit_stamp,
	project_directory,
	served_directories,
	worker_of,
}

export { run_board_serve_bundle }
export type { Bundle }
