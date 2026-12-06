import { describe, expect, it } from 'vitest'
import { run_board_theme_skynet_route } from './run-board-theme-skynet-route'

// The panel's white route to its triangle node, and the white pads, in the area above the words.

const { pads_of, route_of } = run_board_theme_skynet_route
// The route's area at 80x24: under the panel's top row, over a clear row above the words.
const AREA = { x: 12, y: 4, w: 55, h: 5 }

function is_inside({ x, y }: { x: number; y: number }): boolean {
	return x >= AREA.x && x < AREA.x + AREA.w && y >= AREA.y && y < AREA.y + AREA.h
}

// The route's end column: 0.56 of the area's width.
function at_end_x(): number {
	return AREA.x + Math.round(0.56 * (AREA.w - 1))
}

describe('run_board_theme_skynet_route', () => {
	it('draws the label box at the area’s left edge', () => {
		const { label } = route_of(AREA)

		expect(label.map(({ ch }) => ch).join('')).toBe('╭──╮│▪▪┝╰──╯')
		expect(Math.min(...label.map(({ x }) => x))).toBe(13)
	})

	it('runs the band from the label box to under the node, left to right, in heavy lines', () => {
		const { band, node } = route_of(AREA)
		const xs = band.map(({ x }) => x)

		expect(xs[0]).toBe(17)
		expect(Math.max(...xs)).toBe(at_end_x())
		expect(band.at(-1)?.y).toBe(node.base_y)
		expect(band.every(({ ch }) => '━┃▚▞┓┛┏┗'.includes(ch))).toBe(true)
	})

	it('draws the node’s outline with a marker inside, all within the area', () => {
		const { node } = route_of(AREA)

		expect(node.outline.some(({ ch }) => ch === '╱')).toBe(true)
		expect(node.outline.some(({ ch }) => ch === '╲')).toBe(true)
		expect(node.region.filter(({ ch }) => ch === '▪')).toHaveLength(1)
		expect([...node.outline, ...node.region].every((mark) => is_inside(mark))).toBe(true)
	})

	it('scatters seven pads, the larger near the read place', () => {
		const pads = pads_of(AREA)

		expect(pads).toHaveLength(7)
		expect(pads[1]).toStrictEqual({ x: 35, y: 5, ch: '██' })
	})
})
