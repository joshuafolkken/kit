import type { Point } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_draw } from '#scripts/run/board/theme/run-board-theme-draw'
import { run_board_theme_ghost_data } from './run-board-theme-ghost-data'

// When the ghost theme's ring of text next moves a letter to another cell. A letter at turn `t` sits at
// the rounded point (x + sin(t) radius.x, y - cos(t) radius.y) (`run_board_theme_draw.ring_point`): its
// cell changes only where the sine or the cosine carries it across a cell's edge, at turns found once
// with asin and acos. The letters stand a `1 / count` turn apart, so every edge comes round to one of
// them once every such turn.

const { PAIR } = run_board_theme_draw

const { RING } = run_board_theme_ghost_data

const HALF = 0.5
const TURN = Math.PI * PAIR

// The ring's letters for its radius: as many as its width carries.
function letter_count(radius: Point): number {
	return Math.max(1, Math.round(radius.x * RING.density))
}

// `value` modulo `by`, never negative.
function modulo(value: number, by: number): number {
	return ((value % by) + by) % by
}

// The cell edges, half way between whole cells, a coordinate `center` ± `radius` crosses, each as its
// share of the radius from the centre (-1 to 1).
function edges(center: number, radius: number): Array<number> {
	const first = Math.ceil(center - radius - HALF)
	const last = Math.floor(center + radius - HALF)
	const length = Math.max(0, last - first + 1)

	return Array.from({ length }, (_, index) => (first + index + HALF - center) / radius)
}

// The turns, within one, at which a point on the ellipse crosses a cell's edge: a column's where its
// sine, a row's where its cosine passes one.
function edge_turns(center: Point, radius: Point): Array<number> {
	const columns = edges(center.x, radius.x).flatMap((share) => {
		const turn = Math.asin(share) / TURN

		return [turn, HALF - turn]
	})
	const rows = edges(center.y, radius.y).flatMap((share) => {
		const turn = Math.acos(-share) / TURN

		return [turn, -turn]
	})

	return [...columns, ...rows]
}

// How much further than `spin` the ring turns before any of its letters next moves to another cell.
function turns_to_move(center: Point, radius: Point, spin: number): number {
	const gap = 1 / letter_count(radius)
	const at = modulo(spin, gap)
	const ahead = edge_turns(center, radius).map((turn) => modulo(turn - at, gap) || gap)

	return Math.min(gap, ...ahead)
}

const run_board_theme_ghost_ring = { letter_count, turns_to_move }

export { run_board_theme_ghost_ring }
