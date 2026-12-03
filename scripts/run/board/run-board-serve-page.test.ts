import vm from 'node:vm'
import { describe, expect, it } from 'vitest'
import { run_board_serve_bundle } from './run-board-serve-bundle'
import { run_board_serve_icons } from './run-board-serve-icons'
import { run_board_serve_page } from './run-board-serve-page'
import { run_board_serve_xterm } from './run-board-serve-xterm'

// joshuafolkken/kit#9182: the page a served board is watched on — every inline script it carries
// parses, it loads the bundle from the path it is handed, and with no bundle built it says so over a
// page that draws nothing.

const BUNDLE_PATH = '/run-board-web.abcdef012345.js'
const INLINE_SCRIPT = /<script>([\s\S]*?)<\/script\s*>/giu
const APPLE_SIZE = 180
const ATTACH_CLIENT = 'function attach_client()'
const SPLASH_WAIT = 'board_splash.wait('

const NO_ICONS_HEAD = run_board_serve_icons.icons_of([]).head

function page_of(bundle_path: string, head: string = NO_ICONS_HEAD): string {
	return run_board_serve_page.page_of(bundle_path, head)
}

function inline_scripts(page: string): Array<string> {
	return [...page.matchAll(INLINE_SCRIPT)].map(([, body = '']) => body)
}

// joshuafolkken/kit#9349: the page is the app `josh-kit`, its `<head>` pointing at the manifest and icons.
describe('run_board_serve_page — the installable app', () => {
	it('is titled josh-kit and carries the icons head it is handed', () => {
		const apple = run_board_serve_icons.ICONS.find((icon) => icon.size === APPLE_SIZE)
		const drawn = apple === undefined ? [] : [{ icon: apple, body: Buffer.from('png') }]
		const page = page_of(BUNDLE_PATH, run_board_serve_icons.icons_of(drawn).head)

		expect(page).toContain('<title>josh-kit</title>')
		expect(page).toContain('<link rel="manifest" href="/manifest.webmanifest">')
		expect(page).toMatch(
			/<link rel="icon" type="image\/svg\+xml" href="\/josh-kit-icon\.\w+\.svg">/u,
		)
		expect(page).toMatch(
			/<link rel="apple-touch-icon" href="\/josh-kit-apple-touch-icon\.\w+\.png">/u,
		)
		expect(page).toContain('<meta name="theme-color" content="#000000">')
	})
})

describe('run_board_serve_page — the splash where no bundle is built', () => {
	it('hides the splash, never waits on it, while a bundle keeps waiting on it', () => {
		const page = page_of(run_board_serve_bundle.NO_BUNDLE)
		const no_client = page.slice(
			page.indexOf('function no_client()'),
			page.indexOf('if (client ==='),
		)

		expect(no_client).toContain('board_splash.skip()')
		expect(no_client).not.toContain('board_splash.wait')
		expect(page.slice(page.indexOf(ATTACH_CLIENT))).toContain(SPLASH_WAIT)
	})
})

describe('run_board_serve_page', () => {
	it('carries inline scripts that every parse', () => {
		const scripts = inline_scripts(page_of(BUNDLE_PATH))

		expect(scripts.length).toBeGreaterThan(1)
		// Compiled, never run: a parse of the page's own scripts.
		// eslint-disable-next-line sonarjs/code-eval -- the board's own page scripts, parsed alone
		for (const script of scripts) expect(() => new vm.Script(script)).not.toThrow()
	})

	it('loads the bundle from the path it is handed, a `$` in it kept as it is', () => {
		expect(page_of(BUNDLE_PATH)).toContain(`<script src="${BUNDLE_PATH}">`)
		expect(page_of('/a$&b.js')).toContain('<script src="/a$&b.js">')
	})

	it('says no bundle is built where the page loads none, and draws nothing', () => {
		const page = page_of(run_board_serve_bundle.NO_BUNDLE)

		expect(page).toContain(
			'run:board has no browser bundle here — run pnpm build, then reload the page',
		)
		expect(page).toContain('if (client === undefined) no_client()\nelse attach_client()')
	})

	// The board's own width provider (`run-board-web-widths.ts`) lays the cells out, in the bundle.
	it('loads no Unicode 11 width addon', () => {
		expect(page_of(BUNDLE_PATH)).not.toMatch(/unicode11/iu)
	})

	it('keeps its own store key and version, and sends nothing but draw', () => {
		const page = page_of(BUNDLE_PATH)

		expect(page).toContain(`const STORE_KEY = '${run_board_serve_page.STORE_KEY}'`)
		expect(page).not.toContain('binaryType')
	})

	// joshuafolkken/kit#9315: the power button's quit, its ending played, reloads the page to its splash.
	it('hands the client a reload of the page for the board’s quit', () => {
		expect(page_of(BUNDLE_PATH)).toContain('reload: () => location.reload()')
	})
})

// The page loads xterm.js's files by the tags it is handed — under their digests' names — the
// stylesheet in the `<head>`, the scripts before the board's bundle.
describe('run_board_serve_page — xterm.js', () => {
	const XTERM = {
		style: '<link rel="stylesheet" href="/xterm.abc.css">',
		scripts: '<script src="/xterm.abc.js"></script>',
	}

	it('links the stylesheet in the head and the scripts before the bundle', () => {
		const page = run_board_serve_page.page_of(BUNDLE_PATH, NO_ICONS_HEAD, XTERM)

		expect(page.indexOf(XTERM.style)).toBeLessThan(page.indexOf('</head>'))
		expect(page.indexOf(XTERM.scripts)).toBeGreaterThan(page.indexOf('<body>'))
		expect(page.indexOf(XTERM.scripts)).toBeLessThan(page.indexOf(`<script src="${BUNDLE_PATH}">`))
	})

	it('links names nothing is served on where it is handed no files', () => {
		expect(page_of(BUNDLE_PATH)).toContain(run_board_serve_xterm.NO_XTERM.style)
	})
})

// The socket opens and takes the rounds while the splash shows; the click starts the board, timed.
describe('run_board_serve_page — under the splash', () => {
	it('opens the client before it waits on the splash, and marks the click for the stats', () => {
		const page = page_of(BUNDLE_PATH)
		const attach = page.slice(page.indexOf(ATTACH_CLIENT))
		const waited = attach.slice(attach.indexOf(SPLASH_WAIT))

		expect(attach.indexOf('client.open(page_ports)')).toBeLessThan(attach.indexOf(SPLASH_WAIT))
		expect(waited.indexOf('board_stats?.passed()')).toBeLessThan(waited.indexOf('start_client()'))
	})

	it('starts the client with the same ports it opened with', () => {
		expect(page_of(BUNDLE_PATH)).toContain('client.start(page_ports)')
	})
})

// joshuafolkken/kit#9341: the notice bar's alarm and its calm word for a clean server stop.
describe('run_board_serve_page — notice', () => {
	it('says the lost alarm and the calm stopped word, the calm one in its own colors', () => {
		const page = page_of(BUNDLE_PATH)

		expect(page).toContain(
			"const NOTICES = { lost: 'run:board is not running here — retrying…', stopped: 'run:board has stopped — it starts again here when the server is back' }",
		)
		expect(page).toContain('function show_notice(shown) {')
		expect(page).toContain("notice.classList.toggle('calm', shown === 'stopped')")
		expect(page).toContain('#notice.calm { background: #2b3038; color: #b4bcc8; }')
		expect(page).toContain('notice: show_notice,')
	})

	it('drops the calm colors when the board stops drawing', () => {
		expect(page_of(BUNDLE_PATH)).toMatch(
			/stopped: \(reason\) => \{\n\t+notice\.classList\.remove\('calm'\)/u,
		)
	})
})
