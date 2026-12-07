import { describe, expect, it } from 'vitest'
import { run_board_serve_digest } from './run-board-serve-digest'
import { run_board_serve_xterm } from './run-board-serve-xterm'

const { FILES, NO_XTERM, served_of } = run_board_serve_xterm
const SCRIPT_TYPE = 'text/javascript; charset=utf-8'
const STYLE_TYPE = 'text/css; charset=utf-8'
const XTERM_JS = '@xterm/xterm/lib/xterm.js'

// Each module's body is its own name, so every file has its own digest.
async function read_all(module: string): Promise<Buffer> {
	return await Buffer.from(module)
}

async function read_but_xterm(module: string): Promise<Buffer | undefined> {
	return module === XTERM_JS ? undefined : await read_all(module)
}

function digested(stem: string, extension: string, module: string): string {
	return run_board_serve_digest.digested_path(stem, extension, Buffer.from(module))
}

describe('run_board_serve_xterm.FILES', () => {
	it('lists the stylesheet first, then the terminal and its two addons in the order they run', () => {
		expect(FILES.map((file) => `${file.stem}.${file.extension}`)).toStrictEqual([
			'xterm.css',
			'xterm.js',
			'addon-fit.js',
			'addon-webgl.js',
		])
	})
})

describe('run_board_serve_xterm.served_of', () => {
	it('answers every file under its digested name, typed by its extension', async () => {
		const { routes } = await served_of(read_all)
		const types = FILES.map((file) => routes.get(digested(file.stem, file.extension, file.module)))

		expect(types.map((route) => route?.type)).toStrictEqual([
			STYLE_TYPE,
			SCRIPT_TYPE,
			SCRIPT_TYPE,
			SCRIPT_TYPE,
		])
		expect(types.every((route) => route?.digested === true)).toBe(true)
	})

	it('links the stylesheet in the head and the scripts in their order', async () => {
		const xterm = await served_of(read_all)
		const [style, ...scripts] = FILES.map((file) =>
			digested(file.stem, file.extension, file.module),
		)

		expect(xterm.style).toBe(`<link rel="stylesheet" href="${String(style)}">`)
		expect(xterm.scripts).toBe(scripts.map((path) => `<script src="${path}"></script>`).join('\n'))
	})

	it('links a file this install lacks under a name nothing is served on', async () => {
		const xterm = await served_of(read_but_xterm)

		expect(xterm.scripts).toContain('<script src="/xterm.missing.js"></script>')
		expect(xterm.routes.has('/xterm.missing.js')).toBe(false)
		expect(xterm.routes.size).toBe(FILES.length - 1)
	})

	it('reads this install’s own xterm.js files by default', async () => {
		const xterm = await served_of()

		expect(xterm.routes.size).toBe(FILES.length)
	})
})

describe('run_board_serve_xterm.NO_XTERM', () => {
	it('serves nothing and links every file under its missing name', () => {
		expect(NO_XTERM.routes.size).toBe(0)
		expect(NO_XTERM.style).toBe('<link rel="stylesheet" href="/xterm.missing.css">')
		expect(NO_XTERM.scripts.split('\n')).toHaveLength(FILES.length - 1)
	})
})
