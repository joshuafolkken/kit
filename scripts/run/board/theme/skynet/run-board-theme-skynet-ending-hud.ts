import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import type { Grid, ThemeLayout } from '#scripts/run/board/theme/host/run-board-theme-host-types'

// The HUD over the vision as the shutdown begins (YouTube cmmbBo8RYoE, the red shot from 160.27 s;
// https://youtu.be/cmmbBo8RYoE?t=160), read on the 1080p frames: each text where the film has it, as
// shares of the picture, and the film's grids of "0" glyph blocks. A line is used only where every
// glyph was read; FKE VALUES / NOMINAL, ALL ??/?? SECTORS, MODE LEVELS ??? and the labels HV?R, ???,
// ?RAM are not. Placed in order, an item that would leave the screen or overlap one placed before it
// is dropped whole, so the least important come last.

const { BOLD, fg, put } = run_board_theme_host_grid

interface Item {
	// The first line's left column and row, as shares of the picture.
	x: number
	y: number
	lines: ReadonlyArray<string>
	// The rows between lines, for the label column (its rows spread over its height); 1 else.
	step?: number
}

const LABELS = 'BATT RESV FRAM INIT REGU SERV PSTN HDSK VLSI OPTC ORGN'.split(' ')
const SHUTDOWN = ['IMMINENT SHUTDOWN']

const TEXTS: ReadonlyArray<Item> = [
	{ x: 0.04, y: 0.96, lines: SHUTDOWN },
	{ x: 0.715, y: 0.96, lines: SHUTDOWN },
	{ x: 0.21, y: 0.03, lines: ['AMBIENT', 'TEMPERATURE', 'OVERLOAD'] },
	{ x: 0.445, y: 0.03, lines: ['SYSTEM FAILURE IN'] },
	{ x: 0.755, y: 0.16, lines: ['FUNCTION LEVELS:', '················'] },
	{ x: 0.455, y: 0.36, lines: ['SYSTEMS FAILURE'] },
	{ x: 0.03, y: 0.51, lines: ['NEURAL NET MISFIRE', 'AT NODE ADDRESSING'] },
	{ x: 0.035, y: 0.04, lines: ['CODE'] },
	{ x: 0.455, y: 0.47, lines: LABELS, step: 0.049 },
]

interface Shares {
	left: number
	top: number
	right: number
	bottom: number
}

// The grids of "0" blocks, as shares of the picture.
const GRIDS: ReadonlyArray<Shares> = [
	{ left: 0.035, top: 0.12, right: 0.145, bottom: 0.45 },
	{ left: 0.21, top: 0.18, right: 0.31, bottom: 0.42 },
	{ left: 0.335, top: 0.18, right: 0.39, bottom: 0.86 },
	{ left: 0.475, top: 0.13, right: 0.66, bottom: 0.32 },
	{ left: 0.55, top: 0.45, right: 0.7, bottom: 0.97 },
	{ left: 0.755, top: 0.29, right: 0.96, bottom: 0.89 },
	{ left: 0.045, top: 0.61, right: 0.27, bottom: 0.8 },
]
// The film's blocks stand every other column.
const ZERO_EVERY = 2

// White-cyan on the red vision (read #9FD0F5-#A6D7FF); the vision's wash stays behind it.
const TEXT = `${fg('166;215;255')}${BOLD}`
// Ghosting back through the hatch: the same, dimmed toward the red.
const GHOST = fg('170;120;130')
const ZERO = '0'

interface Box {
	x: number
	y: number
	w: number
	h: number
}

interface Placed {
	item: Item
	box: Box
}

function step_of(item: Item, layout: ThemeLayout): number {
	return Math.max(1, Math.round((item.step ?? 0) * layout.h))
}

function box_of(item: Item, layout: ThemeLayout): Box {
	return {
		x: Math.round(item.x * layout.w),
		y: Math.round(item.y * (layout.h - 1)),
		w: Math.max(...item.lines.map((line) => line.length)),
		h: (item.lines.length - 1) * step_of(item, layout) + 1,
	}
}

function is_overlapping(one: Box, other: Box): boolean {
	const is_across = one.x < other.x + other.w && other.x < one.x + one.w

	return is_across && one.y < other.y + other.h && other.y < one.y + one.h
}

function is_inside(box: Box, layout: ThemeLayout): boolean {
	return box.x >= 0 && box.y >= 0 && box.x + box.w <= layout.w && box.y + box.h <= layout.h
}

// The texts that fit at `layout`, in order, each with its box.
function placed(layout: ThemeLayout): Array<Placed> {
	const kept: Array<Placed> = []

	for (const item of TEXTS) {
		const box = box_of(item, layout)
		const is_free = kept.every((other) => !is_overlapping(box, other.box))

		if (is_free && is_inside(box, layout)) kept.push({ item, box })
	}

	return kept
}

function grid_box({ left, top, right, bottom }: Shares, layout: ThemeLayout): Box {
	const x = Math.round(left * layout.w)
	const y = Math.round(top * (layout.h - 1))
	const rows = Math.round(bottom * (layout.h - 1)) - y + 1

	return { x, y, w: Math.round(right * layout.w) - x, h: rows }
}

// The grids that overlap no placed text, every other column a "0" as the film's blocks are spaced.
function draw_grids(
	grid: Grid,
	layout: ThemeLayout,
	texts: ReadonlyArray<Box>,
	style: string,
): void {
	const boxes = GRIDS.map((spec) => grid_box(spec, layout))
	const free = boxes.filter((box) => texts.every((text) => !is_overlapping(box, text)))

	for (const box of free) {
		const row = Array.from({ length: box.w }, (_, index) => (index % ZERO_EVERY === 0 ? ZERO : ' '))

		for (let { y } = box; y < box.y + box.h; y++) put(grid, { x: box.x, y }, row.join(''), style)
	}
}

function draw_item(grid: Grid, layout: ThemeLayout, text: Placed, style: string): void {
	const step = step_of(text.item, layout)

	for (const [index, line] of text.item.lines.entries()) {
		put(grid, { x: text.box.x, y: text.box.y + index * step }, line, style)
	}
}

// The HUD over the board: whole on a clean frame, `is_ghost` dimmed through the hatch.
function draw_hud(grid: Grid, layout: ThemeLayout, is_ghost: boolean): void {
	const style = is_ghost ? GHOST : TEXT
	const texts = placed(layout)

	draw_grids(
		grid,
		layout,
		texts.map(({ box }) => box),
		style,
	)
	for (const text of texts) draw_item(grid, layout, text, style)
}

const run_board_theme_skynet_ending_hud = { draw_hud, placed }

export { run_board_theme_skynet_ending_hud }
