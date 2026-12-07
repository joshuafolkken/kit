import { readFile } from 'node:fs/promises'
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

const run_board_serve_bundle = { NO_BUNDLE, built_of, bundle_of, worker_of }

export { run_board_serve_bundle }
export type { Bundle }
