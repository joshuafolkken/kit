import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { run_board_web_asset } from './run-board-web-asset'

// joshuafolkken/kit#9182: the board's browser bundle as a served board answers it
// (`scripts/build/build-board-web.ts`): read once as the server starts, from beside the built commands
// — this file's own directory once built, `dist/commands` from the sources — and answered under a name
// carrying a digest of its text, so a browser keeps it until it changes. With no bundle built the page
// loads none and says so (`run-board-serve-page.ts`).
//
// joshuafolkken/kit#9349: the icons built beside it are read from the same places (`built_of`).

const DIGEST_LENGTH = 12
const DIRECTORIES = [
	new URL('./', import.meta.url),
	new URL('../../../dist/commands/', import.meta.url),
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

// The bundle and the path it is answered on; none where it is not built.
async function bundle_of(
	directories: ReadonlyArray<URL> = DIRECTORIES,
): Promise<Bundle | undefined> {
	const body = await built_of(run_board_web_asset.BUNDLE_FILE, directories)

	if (body === undefined) return undefined
	const digest = createHash('sha256').update(body).digest('hex').slice(0, DIGEST_LENGTH)

	return { path: `/${run_board_web_asset.BUNDLE_NAME}.${digest}.js`, body }
}

// The path a page loads when there is no bundle: one nothing is served on.
const NO_BUNDLE = `/${run_board_web_asset.BUNDLE_NAME}.missing.js`

const run_board_serve_bundle = { NO_BUNDLE, built_of, bundle_of }

export { run_board_serve_bundle }
export type { Bundle }
