import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { Grid, ThemeLayout } from './run-board-theme-host-types'
import type { Area } from './run-board-theme-skynet-circuit'

// The small text blocks left and right of the reboot's panel (YouTube D8kezWRetKA, 1080p, from 7.47 s;
// https://youtu.be/D8kezWRetKA?t=7), built at the user's direction (2026-12-06): a label and five rows
// of figures on the left, three lines top right and three lower right, each typing in at the film's
// instants and typed again where the film clears and retypes it (read as the share of light pixels in
// each block's place on every 60 fps frame), hidden on the glitch frames as the film's are. The film's
// glyphs could not be read at 1080p: every word is a dim mark of the word's read length, no film text.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a timetable is its numbers: ms from the cut */

const { bg, fg, put } = run_board_theme_host_grid

// A typing: the block clears at `[0]` and its letters arrive one by one from `[1]` to `[2]`.
type Typing = readonly [clear: number, from: number, to: number]

interface Block {
	side: 'left' | 'right'
	// The first line's row as a share of the screen's height.
	top: number
	// Each line's words, by their read lengths.
	lines: ReadonlyArray<ReadonlyArray<number>>
	is_label: boolean
	typings: ReadonlyArray<Typing>
}

const BLOCKS: ReadonlyArray<Block> = [
	{ side: 'left', top: 0.35, lines: [[5]], is_label: true, typings: [[633, 633, 717]] },
	{
		side: 'left',
		top: 0.43,
		lines: [
			[2, 2, 2],
			[2, 2, 2],
			[2, 2, 2],
			[2, 2, 2],
			[2, 2, 2],
		],
		is_label: false,
		typings: [
			[667, 667, 800],
			[2450, 2567, 2717],
			[3417, 3483, 3700],
			[4383, 4467, 4583],
			[5083, 5117, 5450],
		],
	},
	{
		side: 'right',
		top: 0.35,
		lines: [[6], [8], [5, 3]],
		is_label: false,
		typings: [
			[633, 633, 767],
			[1117, 1167, 1283],
			[2733, 2783, 2983],
			[3483, 3550, 3700],
		],
	},
	{
		side: 'right',
		top: 0.7,
		lines: [[8], [6], [10]],
		is_label: false,
		typings: [
			[583, 633, 800],
			[1033, 1167, 1300],
			[1850, 1867, 2433],
			[2517, 2650, 2850],
			[3017, 3433, 3617],
		],
	},
]

const MARK = '▪'
// The film's blocks are cyan on the red vision, the label a light bar with dark letters; the marks
// dimmed, as they stand for unread words.
const STYLES = {
	text: fg('96;160;180'),
	label: `${fg('40;70;80')}${bg('150;210;225')}`,
}
const GAP = 1

function shown(line: ReadonlyArray<number>): string {
	return line.map((length) => MARK.repeat(length)).join(' ')
}

function letters_of(block: Block): number {
	return block.lines.flat().reduce((sum, length) => sum + length, 0)
}

// The letters `block` shows at `ms`: none before its first typing, those typed so far in the typing
// under way, all once it is typed.
function typed(block: Block, ms: number): number {
	const typing = block.typings.findLast(([clear]) => clear <= ms)

	if (!typing) return 0
	const [, from, to] = typing
	const share = (ms - from) / Math.max(1, to - from)

	return Math.max(0, Math.min(letters_of(block), Math.floor(share * letters_of(block)) + 1))
}

// Each letter's moment over every typing, in order.
function letter_moments(): Array<number> {
	return BLOCKS.flatMap((block) => {
		const count = letters_of(block)

		return block.typings.flatMap(([, from, to]) =>
			Array.from({ length: count }, (_, index) => from + ((to - from) * index) / count),
		)
	}).toSorted((left, right) => left - right)
}

// Where `block` stands beside `panel`, or undefined where it does not fit whole (it is dropped).
function place_of(
	block: Block,
	panel: Area,
	layout: ThemeLayout,
): { x: number; y: number } | undefined {
	const width = Math.max(...block.lines.map((line) => shown(line).length))
	const y = Math.round(block.top * (layout.h - 1))
	const x = block.side === 'left' ? panel.x - GAP - 1 - width : panel.x + panel.w + GAP + 1
	const is_in = x >= 0 && x + width <= layout.w && y + block.lines.length <= layout.h

	return is_in ? { x, y } : undefined
}

function draw_block(grid: Grid, block: Block, at: { x: number; y: number }, count: number): void {
	let left = count

	for (const [row, line] of block.lines.entries()) {
		const text = shown(line)
		const letters = [...text].filter((ch) => ch === MARK).length
		const part = text.slice(0, text.length - Math.max(0, letters - left) * MARK.length)

		left -= letters
		put(grid, { x: at.x, y: at.y + row }, part, block.is_label ? STYLES.label : STYLES.text)
		if (left <= 0) return
	}
}

// Every block as typed at `ms`, beside the panel's place.
function draw_blocks(grid: Grid, place: { panel: Area; layout: ThemeLayout }, ms: number): void {
	for (const block of BLOCKS) {
		const at = place_of(block, place.panel, place.layout)
		const count = typed(block, ms)

		if (at && count > 0) draw_block(grid, block, at, count)
	}
}

const run_board_theme_skynet_blocks = { draw_blocks, letter_moments }

export { run_board_theme_skynet_blocks }
