import { describe, expect, it } from 'vitest'
import { run_board_serve_icons, type Icons } from './run-board-serve-icons'

// joshuafolkken/kit#9349: what makes a served board installable — a manifest naming `josh-kit`, its
// window and colours, and icons each answered on a route; a favicon whether the PNGs are built or not.

const { FAVICON_PATH, ICONS, MANIFEST_PATH, NAME } = run_board_serve_icons
const PNG = 'image/png'
const SVG = 'image/svg+xml'

interface ManifestIcon {
	src: string
	sizes: string
	type: string
	purpose: string
}

interface Manifest {
	name: string
	short_name: string
	display: string
	background_color: string
	theme_color: string
	icons: Array<ManifestIcon>
}

function built(): Icons {
	return run_board_serve_icons.icons_of(
		ICONS.map((icon) => ({ icon, body: Buffer.from(icon.stem) })),
	)
}

function manifest_of(icons: Icons): Manifest {
	const body = icons.routes.get(MANIFEST_PATH)?.body

	return JSON.parse(String(body)) as Manifest
}

describe('run_board_serve_icons.icons_of — the manifest', () => {
	it('names the app josh-kit, standalone on black', () => {
		const manifest = manifest_of(built())

		expect(manifest).toMatchObject({
			name: NAME,
			short_name: NAME,
			display: 'standalone',
			background_color: '#000000',
			theme_color: '#000000',
		})
		expect(NAME).toBe('josh-kit')
	})

	it('names every icon but the apple touch one, each on a route of its own', () => {
		const icons = built()
		const manifest = manifest_of(icons)

		expect(manifest.icons.map((icon) => [icon.sizes, icon.purpose])).toStrictEqual([
			['192x192', 'any'],
			['512x512', 'any'],
			['512x512', 'maskable'],
		])

		for (const icon of manifest.icons) {
			expect(icons.routes.get(icon.src)).toMatchObject({ type: PNG, digested: true })
		}
	})

	it('names no icon where none is built, and is kept by no browser', () => {
		const icons = run_board_serve_icons.icons_of([])

		expect(manifest_of(icons).icons).toStrictEqual([])
		expect(icons.routes.get(MANIFEST_PATH)).toMatchObject({
			type: 'application/manifest+json',
			digested: false,
		})
	})
})

describe('run_board_serve_icons.icons_of — the favicon and head', () => {
	it('answers /favicon.ico with the first PNG where built, else the SVG', () => {
		const [first] = ICONS

		expect(built().routes.get(FAVICON_PATH)).toStrictEqual({
			type: PNG,
			body: Buffer.from(first?.stem ?? ''),
			digested: false,
		})
		expect(run_board_serve_icons.icons_of([]).routes.get(FAVICON_PATH)).toMatchObject({ type: SVG })
	})

	it('points the head at the manifest, the SVG favicon and the apple touch icon', () => {
		const icons = built()
		const links = [...icons.head.matchAll(/href="([^"]+)"/gu)].map(([, href = '']) => href)

		expect(links[0]).toBe(MANIFEST_PATH)
		expect(links).toHaveLength(3)
		for (const href of links) expect(icons.routes.has(href)).toBe(true)
		expect(icons.head).toContain('<meta name="apple-mobile-web-app-title" content="josh-kit">')
	})

	it('names a route by a digest of its content', () => {
		const changed = run_board_serve_icons.icons_of(
			ICONS.map((icon) => ({ icon, body: Buffer.from(`${icon.stem}!`) })),
		)
		const paths = new Set(built().routes.keys())

		expect([...changed.routes.keys()].filter((path) => !paths.has(path))).toHaveLength(ICONS.length)
	})
})

describe('run_board_serve_icons.served_of', () => {
	it('serves the icons read, skipping one not built', async () => {
		const [first] = ICONS
		const icons = await run_board_serve_icons.served_of(async (file) => {
			await Promise.resolve()

			return file === `${first?.stem ?? ''}.png` ? Buffer.from('one') : undefined
		})

		expect(manifest_of(icons).icons).toHaveLength(1)
		expect(icons.routes.get(FAVICON_PATH)?.body).toStrictEqual(Buffer.from('one'))
	})
})
