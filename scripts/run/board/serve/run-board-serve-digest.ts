import { createHash } from 'node:crypto'

// joshuafolkken/kit#9182: the name a served board answers a file under that a browser may keep for good —
// its stem, a digest of its content and its extension (`run-board-web.1a2b3c4d5e6f.js`), so a changed
// file is a new name and a kept one is never stale. The bundle (`run-board-serve-bundle.ts`), the icons
// (`run-board-serve-icons.ts`) and xterm.js's files (`run-board-serve-xterm.ts`) are all named here.

const DIGEST_LENGTH = 12

function digested_path(stem: string, extension: string, body: string | Buffer): string {
	const digest = createHash('sha256').update(body).digest('hex').slice(0, DIGEST_LENGTH)

	return `/${stem}.${digest}.${extension}`
}

const run_board_serve_digest = { digested_path }

export { run_board_serve_digest }
