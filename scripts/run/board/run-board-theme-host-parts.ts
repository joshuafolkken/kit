import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import { run_board_theme_host_tube } from './run-board-theme-host-tube'
import type { Grid, ThemeLayout, ThemePart } from './run-board-theme-host-types'

// The theme host's openings and endings (joshuafolkken/kit#8917), ported from the confirmed theme
// demo: the picture tube switching on and off (`run-board-theme-host-tube.ts`), and the plain pair a
// theme without its own gets.

const { BOLD, blank_row, fg, put, restyle } = run_board_theme_host_grid
const { letters_at, typing_ticks } = run_board_theme_host_state

const WHITE = fg('255;255;255')
const HALF = 2

// The plain opening types the name, holds a second and brings the board in two rows a tick behind
// a bright leading row; the plain ending takes it away two rows a tick from the bottom.
const PLAIN_HOLD = 20
const PLAIN = { pace: 2, tail: 10, title_third: 3, title_x: 4 }
const PLAIN_LEAD = `${WHITE}${BOLD}`

function blank_screen(grid: Grid, layout: ThemeLayout): void {
	for (let y = 0; y < layout.h; y++) blank_row(grid, y, layout.w)
}

// The two rows the board has just reached, bright.
function plain_lead(grid: Grid, shown: number): void {
	restyle(
		grid,
		(_, __, y) => y === shown - 1 || y === shown - PLAIN.pace,
		() => PLAIN_LEAD,
	)
}

interface PlainTitle {
	title: string
	reveal_from: number
}

// The name typing at the board's pace `time` ticks in, its cursor after it through the tick it is
// whole on.
function plain_title(grid: Grid, layout: ThemeLayout, title: string, time: number): void {
	const cursor = Math.floor(time) < typing_ticks(title.length) ? '█' : ''

	put(
		grid,
		{ y: Math.floor(layout.h / PLAIN.title_third), x: PLAIN.title_x },
		`${title.slice(0, letters_at(time))}${cursor}`,
		'type',
	)
}

function plain_opening_draw(
	grid: Grid,
	layout: ThemeLayout,
	plain: PlainTitle,
	time: number,
): void {
	const { title, reveal_from } = plain
	const tick = Math.floor(time)
	const shown = Math.max(0, (tick - reveal_from) * PLAIN.pace)

	for (let y = shown; y < layout.h; y++) blank_row(grid, y, layout.w)
	if (shown > 0 && shown <= layout.h) plain_lead(grid, shown)
	if (tick < reveal_from) plain_title(grid, layout, title, time)
}

// A theme with no opening of its own: its name types on an empty screen, holds a second, and the
// board comes in two rows a tick behind a bright leading row.
function plain_opening(name: string, layout: ThemeLayout): ThemePart {
	const title = `> ${name}`
	const reveal_from = typing_ticks(title.length) + PLAIN_HOLD

	return {
		ticks: reveal_from + Math.ceil(layout.h / HALF) + PLAIN.tail,
		note: 'no opening of its own yet: the name types, then the board comes in from the top',
		draw: (grid, tick, state) => {
			plain_opening_draw(grid, layout, { title, reveal_from }, tick + state.time - state.tick)
		},
	}
}

// A theme with no ending of its own: the board leaves two rows a tick from the bottom, and the
// screen stays empty for a second.
function plain_ending(name: string, layout: ThemeLayout): ThemePart {
	return {
		ticks: Math.ceil(layout.h / HALF) + PLAIN_HOLD,
		note: `no ending of its own yet: ${name.toLowerCase()} leaves from the bottom, a second of empty screen`,
		draw: (grid, tick) => {
			for (let y = Math.max(0, layout.h - tick * PLAIN.pace); y < layout.h; y++) {
				blank_row(grid, y, layout.w)
			}
		},
	}
}

const run_board_theme_host_parts = {
	...run_board_theme_host_tube,
	blank_screen,
	plain_ending,
	plain_opening,
}

export { run_board_theme_host_parts }
