import { createHash } from 'node:crypto'
import { run_board_serve_icon_png } from './run-board-serve-icon-png'
import { run_board_serve_logo } from './run-board-serve-logo'

// joshuafolkken/kit#9349: what makes a served board an app a browser installs — the manifest, the
// favicon and the icons, all named `josh-kit` and drawn from the logo's mark (`run-board-serve-logo.ts`).
//
// The PNGs are drawn at build time beside the browser bundle (`scripts/build/build-board-web.ts` →
// `board_web_icons`) and read as the server starts; the favicon's SVG is drawn here. Each is answered
// under a name carrying a digest of its content, so a browser keeps it until it changes; the manifest
// and `/favicon.ico`, at fixed names, are kept by none. With no PNG built the page still opens, its
// favicon the SVG, and the manifest names no icon.

interface Icon {
	stem: string
	size: number
	// The share of the side the logo's box is drawn within (`run-board-serve-icon-png.ts` → `Frame`).
	fill: number
	purpose: 'any' | 'maskable'
}

// A built icon, read back.
interface Drawn {
	icon: Icon
	body: Buffer
}

interface Route {
	type: string
	body: string | Buffer
	// Answered under a digest of its content, so a browser may keep it.
	digested: boolean
}

// The routes the icons are answered on, and the `<head>` lines that point a page at them.
interface Icons {
	routes: ReadonlyMap<string, Route>
	head: string
}

type Read = (file: string) => Promise<Buffer | undefined>

const NAME = 'josh-kit'
const COLOR = '#000000'
const MANIFEST_PATH = '/manifest.webmanifest'
const FAVICON_PATH = '/favicon.ico'
const PNG = 'image/png'
const SVG = 'image/svg+xml'
const MANIFEST = 'application/manifest+json'
const DIGEST_LENGTH = 12
// The box's diagonal spans 90% of an icon's side; a maskable icon keeps it within the central 80%,
// the safe zone a platform's mask never cuts.
const FULL = 0.9
const SAFE = 0.8
const SMALL = 192
const LARGE = 512
const APPLE = 180
const APPLE_TOUCH: Icon = {
	stem: `${NAME}-apple-touch-icon`,
	size: APPLE,
	fill: FULL,
	purpose: 'any',
}
const ICONS: ReadonlyArray<Icon> = [
	{ stem: `${NAME}-icon-${String(SMALL)}`, size: SMALL, fill: FULL, purpose: 'any' },
	{ stem: `${NAME}-icon-${String(LARGE)}`, size: LARGE, fill: FULL, purpose: 'any' },
	{ stem: `${NAME}-icon-maskable-${String(LARGE)}`, size: LARGE, fill: SAFE, purpose: 'maskable' },
	APPLE_TOUCH,
]

function file_of(icon: Icon): string {
	return `${icon.stem}.png`
}

// Every icon drawn, under the file name the server reads it by.
function drawn_files(): Array<{ file: string; contents: Buffer }> {
	return ICONS.map((icon) => ({
		file: file_of(icon),
		contents: run_board_serve_icon_png.png_of(icon.size, icon.fill),
	}))
}

// The favicon: the mark on a black square, as the PNGs draw it.
function favicon_svg(): string {
	const { x, y, side } = run_board_serve_icon_png.frame_of(FULL)
	const square = `x="${String(x)}" y="${String(y)}" width="${String(side)}" height="${String(side)}"`

	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${String(x)} ${String(y)} ${String(side)} ${String(side)}">
<rect ${square} fill="${COLOR}"></rect>
${run_board_serve_logo.rects_svg()}
</svg>`
}

function digested_path(stem: string, extension: string, body: string | Buffer): string {
	const digest = createHash('sha256').update(body).digest('hex').slice(0, DIGEST_LENGTH)

	return `/${stem}.${digest}.${extension}`
}

function png_path(drawn: Drawn): string {
	return digested_path(drawn.icon.stem, 'png', drawn.body)
}

// The manifest: the app's name, its window and colours, and the icons a launcher shows it by.
function manifest_of(drawn: ReadonlyArray<Drawn>): string {
	const icons = drawn
		.filter((entry) => entry.icon !== APPLE_TOUCH)
		.map((entry) => ({
			src: png_path(entry),
			sizes: `${String(entry.icon.size)}x${String(entry.icon.size)}`,
			type: PNG,
			purpose: entry.icon.purpose,
		}))
	const manifest = { name: NAME, short_name: NAME, id: '/', start_url: '/', scope: '/' }

	return JSON.stringify({
		...manifest,
		display: 'standalone',
		background_color: COLOR,
		theme_color: COLOR,
		icons,
	})
}

const STANDALONE_META = `<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<meta name="apple-mobile-web-app-title" content="${NAME}">`

function head_of(favicon_path: string, apple: Drawn | undefined): string {
	const touch =
		apple === undefined ? '' : `\n<link rel="apple-touch-icon" href="${png_path(apple)}">`

	return `<link rel="manifest" href="${MANIFEST_PATH}">
<meta name="theme-color" content="${COLOR}">
<link rel="icon" type="${SVG}" href="${favicon_path}">${touch}
${STANDALONE_META}`
}

// `/favicon.ico`, asked for by a client that reads no `<head>`: the first PNG built in `ICONS`' order, else the SVG.
function favicon_route(drawn: ReadonlyArray<Drawn>, svg: string): Route {
	const [first] = drawn

	return first === undefined
		? { type: SVG, body: svg, digested: false }
		: { type: PNG, body: first.body, digested: false }
}

// The routes and `<head>` of the icons that were built; the SVG favicon and the manifest always.
function icons_of(drawn: ReadonlyArray<Drawn>): Icons {
	const svg = favicon_svg()
	const svg_path = digested_path(`${NAME}-icon`, 'svg', svg)
	const images = drawn.map((entry): [string, Route] => [
		png_path(entry),
		{ type: PNG, body: entry.body, digested: true },
	])
	const routes = new Map<string, Route>([
		...images,
		[svg_path, { type: SVG, body: svg, digested: true }],
		[MANIFEST_PATH, { type: MANIFEST, body: manifest_of(drawn), digested: false }],
		[FAVICON_PATH, favicon_route(drawn, svg)],
	])
	const apple = drawn.find((entry) => entry.icon === APPLE_TOUCH)

	return { routes, head: head_of(svg_path, apple) }
}

// The icons as the server answers them, each read by `read` from where the build put it.
async function served_of(read: Read): Promise<Icons> {
	const read_icons = await Promise.all(
		ICONS.map(async (icon) => ({ icon, body: await read(file_of(icon)) })),
	)
	const drawn = read_icons.filter((entry): entry is Drawn => entry.body !== undefined)

	return icons_of(drawn)
}

const run_board_serve_icons = {
	FAVICON_PATH,
	ICONS,
	MANIFEST_PATH,
	NAME,
	drawn_files,
	icons_of,
	served_of,
}

export { run_board_serve_icons }
export type { Icon, Icons, Route }
