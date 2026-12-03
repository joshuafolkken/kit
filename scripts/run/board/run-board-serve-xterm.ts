import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { run_board_serve_digest } from './run-board-serve-digest'
import type { Route } from './run-board-serve-icons'

// joshuafolkken/kit#9182: xterm.js's files as a served board answers them — its stylesheet, the terminal
// and the two addons, as their packages ship them, read where this install keeps them as the server
// starts. Each is answered under a name carrying a digest of its content
// (`run-board-serve-digest.ts`), so a browser keeps it for good and an xterm.js upgrade is a new name;
// the page links them by those names (`tags`). A file this install lacks is linked under a name
// nothing is served on.

interface XtermFile {
	stem: string
	extension: 'css' | 'js'
	module: string
}

// The routes the files are answered on, and the tags that load them: the stylesheet's `<link>` for the
// page's `<head>`, the scripts' `<script>`s for its body, in the order they must run.
interface Xterm {
	routes: ReadonlyMap<string, Route>
	style: string
	scripts: string
}

type Read = (module: string) => Promise<Buffer | undefined>

const SCRIPT = 'text/javascript; charset=utf-8'
const STYLE = 'text/css; charset=utf-8'
const MISSING = 'missing'
const STYLESHEET: XtermFile = {
	stem: 'xterm',
	extension: 'css',
	module: '@xterm/xterm/css/xterm.css',
}
const SCRIPTS: ReadonlyArray<XtermFile> = [
	{ stem: 'xterm', extension: 'js', module: '@xterm/xterm/lib/xterm.js' },
	{ stem: 'addon-fit', extension: 'js', module: '@xterm/addon-fit/lib/addon-fit.js' },
	{ stem: 'addon-webgl', extension: 'js', module: '@xterm/addon-webgl/lib/addon-webgl.js' },
]
// Every file, the stylesheet first (`tags_of`); also read by the third-party notices that name the
// packages they come from (`tools/license/`).
const FILES: ReadonlyArray<XtermFile> = [STYLESHEET, ...SCRIPTS]
const REQUIRE = createRequire(import.meta.url)

// A file this install does not have reads as none.
async function installed(module: string): Promise<Buffer | undefined> {
	try {
		return await readFile(REQUIRE.resolve(module))
	} catch {
		return undefined
	}
}

function path_of(file: XtermFile, body: Buffer | undefined): string {
	if (body === undefined) return `/${file.stem}.${MISSING}.${file.extension}`

	return run_board_serve_digest.digested_path(file.stem, file.extension, body)
}

function route_of(file: XtermFile, body: Buffer): Route {
	return { type: file.extension === 'css' ? STYLE : SCRIPT, body, digested: true }
}

// A file as `read` found it, and the path it is linked under.
interface Found {
	file: XtermFile
	body: Buffer | undefined
	path: string
}

async function found_of(file: XtermFile, read: Read): Promise<Found> {
	const body = await read(file.module)

	return { file, body, path: path_of(file, body) }
}

// The files found, each answered under its path.
function routes_of(found: ReadonlyArray<Found>): Map<string, Route> {
	return new Map(
		found.flatMap(({ file, body, path }): Array<[string, Route]> =>
			body === undefined ? [] : [[path, route_of(file, body)]],
		),
	)
}

function tags_of(paths: ReadonlyArray<string>): { style: string; scripts: string } {
	const [style = '', ...scripts] = paths

	return {
		style: `<link rel="stylesheet" href="${style}">`,
		scripts: scripts.map((path) => `<script src="${path}"></script>`).join('\n'),
	}
}

// xterm.js's files as this install has them, read by `read`.
async function served_of(read: Read = installed): Promise<Xterm> {
	const found = await Promise.all(FILES.map(async (file) => await found_of(file, read)))

	return { routes: routes_of(found), ...tags_of(found.map((each) => each.path)) }
}

// What a page links before the files are read: names nothing is served on.
const NO_XTERM: Xterm = {
	routes: new Map(),
	...tags_of(FILES.map((file) => path_of(file, undefined))),
}

const run_board_serve_xterm = { FILES, NO_XTERM, served_of }

export { run_board_serve_xterm }
export type { Xterm }
