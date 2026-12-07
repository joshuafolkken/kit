import { describe, expect, it } from 'vitest'
import { run_board_serve_dom_fixture } from './run-board-serve-dom-fixture'
import { run_board_serve_logo } from './run-board-serve-logo'

// joshuafolkken/kit#9182: the splash's logo, inline — its box as drawn, its filter an id of this page's
// own, no size or name of its own.

const { BOX, LOGO_SVG, MARK } = run_board_serve_logo
const { by_id, parsed } = run_board_serve_dom_fixture
// The `<svg …>` opening tag alone; the fixture's parser reads lower-case attributes only.
const OPENING = /^<svg[^>]*>/u.exec(LOGO_SVG)?.[0] ?? ''

function svg_attribute(name: string): string | undefined {
	return parsed(LOGO_SVG)
		.all()
		.find((node) => node.tag === 'svg')
		?.getAttribute(name)
}

describe('run_board_serve_logo', () => {
	it('draws in the box its view box names', () => {
		expect(OPENING).toContain(`viewBox="20 18 ${String(BOX.width)} ${String(BOX.height)}"`)
	})

	it('leaves its size to the page and its name to the splash', () => {
		expect(OPENING).not.toMatch(/\s(?:width|height)=/u)
		expect(svg_attribute('aria-hidden')).toBe('true')
	})

	it('outlines its mark through a filter of the page’s own id', () => {
		const root = parsed(LOGO_SVG)

		expect(by_id(root, 'josh-kit-logo-outline')?.tag).toBe('filter')
		expect(LOGO_SVG).toContain('filter="url(#josh-kit-logo-outline)"')
	})

	it('fills the box’s height with its mark, a margin above its foot', () => {
		const marks = parsed(LOGO_SVG)
			.all()
			.filter((node) => node.tag === 'rect')
		const foot = Math.max(
			...marks.map((rect) => Number(rect.getAttribute('y')) + Number(rect.getAttribute('height'))),
		)
		const top = Math.min(...marks.map((rect) => Number(rect.getAttribute('y'))))

		expect(foot - top).toBe(MARK.height)
		// The box starts the margin above the mark's top and ends the margin below its foot.
		expect(foot + MARK.foot_margin).toBe(top - MARK.foot_margin + BOX.height)
	})
})
