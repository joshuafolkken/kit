import { run_board_theme_host_fonts } from '#scripts/run/board/theme/host/run-board-theme-host-fonts'
import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_hash } from '#scripts/run/board/theme/host/run-board-theme-host-hash'
import type { Channel, Grid, Point } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_codec_call } from './run-board-theme-codec-call'
import type { Codec, Paint } from './run-board-theme-codec-context'
import { run_board_theme_codec_data } from './run-board-theme-codec-data'
import { run_board_theme_codec_face_cells } from './run-board-theme-codec-face-cells'
import { run_board_theme_codec_face_fit, type FaceLook } from './run-board-theme-codec-face-fit'
import { run_board_theme_codec_face_shapes, type Mouth } from './run-board-theme-codec-face-shapes'
import { run_board_theme_codec_unit } from './run-board-theme-codec-unit'

// The codec theme's call (joshuafolkken/kit#8917), ported from the confirmed theme demo's
// `fixed-v22-theme-demo.mjs` (`panel_codec`): PROGRESS calls inside the panel, the THROUGHPUT and
// USAGE data left as they are — a bust portrait at either end of the panel's rows, and between
// them PTT over a narrowed display (two whole bars, then the frequency with a stub of the lower
// bars beside it) over MEMORY.

const { codec_freq, voice_level } = run_board_theme_codec_call
const { STYLE } = run_board_theme_codec_data
const { BUST } = run_board_theme_codec_face_cells
const { bust_portrait } = run_board_theme_codec_face_fit
const { MOUTH_SHAPE } = run_board_theme_codec_face_shapes
const { hash } = run_board_theme_host_hash
const { big_number, big_width } = run_board_theme_host_fonts
const { bg, fg, put, repeated } = run_board_theme_host_grid
const { MG_LINE } = run_board_theme_codec_unit

const HALF = 2
const LEVEL_FULL = 10
// The codec shutting to a line as the call ends: the closing sound's static burst.
const SHUT_TICKS = 6
// The display between the portraits: a cell's gap either side of it.
const GAP = 1
const LABEL = { ptt: '   PTT   ', memory: '  MEMORY  ' }
const ROWS = { bars: 1, freq: 3 }
const FREQ = { head: 2, gap: 8 }
const BLINK = { every: 53, ticks: 2 }
const RULE = fg('28;84;48')
// A bar's color, lit or not; every second bar a shade darker, so bars that touch still read apart.
const BAR_COLORS = { lit: ['200;255;215', '150;225;175'], unlit: ['40;95;60', '26;68;42'] }
// The stub lengths of the lower eight bars, their ends following the curve the frequency sits in.
const STUB = { sweep: 13, inner: 7, mid: 3, low: 2 }
const BAR_STUBS: ReadonlyArray<number> = [
	STUB.sweep,
	STUB.inner,
	STUB.mid,
	STUB.mid,
	STUB.mid,
	STUB.low,
	STUB.low,
	STUB.low,
]

function display_w(pw: number): number {
	return pw - HALF * BUST.columns - HALF * GAP
}

// The panel's level bars: two to a row with no gap between them, ten in all.
function panel_bars(width: number): ReadonlyArray<number> {
	return [width, width, ...BAR_STUBS]
}

function bar_color(lengths: ReadonlyArray<number>, level: number, index: number): string {
	const is_on = lengths.length - 1 - index < Math.round((level / LEVEL_FULL) * lengths.length)

	return (is_on ? BAR_COLORS.lit : BAR_COLORS.unlit)[index % HALF] ?? ''
}

// A cell holds the upper bar as its top half and the lower bar as its bottom half.
function bar_pair(
	grid: Grid,
	at: Point,
	upper: { length: number; color: string },
	lower: { length: number; color: string },
): void {
	const both = Math.min(upper.length, lower.length)

	put(grid, at, repeated('▀', both), `${fg(upper.color)}${bg(lower.color)}`)

	if (upper.length > both) {
		put(grid, { y: at.y, x: at.x + both }, repeated('▀', upper.length - both), fg(upper.color))
	}

	if (lower.length > both) {
		put(grid, { y: at.y, x: at.x + both }, repeated('▄', lower.length - both), fg(lower.color))
	}
}

function fine_bars(grid: Grid, at: Point, lengths: ReadonlyArray<number>, level: number): void {
	for (let index = 0; index < lengths.length; index += HALF) {
		const upper = { length: lengths[index] ?? 0, color: bar_color(lengths, level, index) }
		const lower = { length: lengths[index + 1] ?? 0, color: bar_color(lengths, level, index + 1) }

		bar_pair(grid, { y: at.y + index / HALF, x: at.x }, upper, lower)
	}
}

// The talking mouth (uTocTDcE0PY, left portrait, measured frame by frame): three shapes, each held
// two to four frames, changing eight to ten times a second; open and half mostly alternate,
// closed now and then. Here a 5-tick block splits 2+3 or 3+2 ticks by a hash of the
// block: the first part open (closed a quarter of the time), the second half open.
const MOUTH_BLOCK = { ticks: 5, short: 2, long: 3, closed: 0.25, salt: 71, pepper: 29 }

function talk_mouth(tick: number): Mouth {
	const block = Math.floor(tick / MOUTH_BLOCK.ticks)
	const first = hash(block, MOUTH_BLOCK.salt) < 1 / HALF ? MOUTH_BLOCK.short : MOUTH_BLOCK.long

	if (tick % MOUTH_BLOCK.ticks >= first) return MOUTH_SHAPE.half

	return hash(block, MOUTH_BLOCK.salt, MOUTH_BLOCK.pepper) < MOUTH_BLOCK.closed
		? MOUTH_SHAPE.closed
		: MOUTH_SHAPE.open
}

function face_look(is_talking: boolean, tick: number, open = 1): FaceLook {
	return {
		is_talking,
		tick,
		open,
		mouth: is_talking ? talk_mouth(tick) : MOUTH_SHAPE.closed,
		is_blink: tick % BLINK.every < BLINK.ticks,
	}
}

// Both portraits open together as a line starts (uTocTDcE0PY 14.63-14.83 s, measured at 30 fps):
// from a strip a sixth of their height about their middle — 31 of 182 px on the first frame — to
// the whole height in 0.2 s, here 4 ticks, the picture squashed into the strip.
const OPEN = { ticks: 4, from: 0.17 }

// The share of the portraits' height shown `talk.age` ticks into a line; 1 once open.
function open_share(talk: Pick<Channel, 'age' | 'is_typing'>): number {
	if (!talk.is_typing) return 1

	return OPEN.from + (1 - OPEN.from) * Math.min(1, talk.age / OPEN.ticks)
}

// The commander at the panel's left end talks on even progress lines, the operative at its right
// end on odd ones.
function panel_faces(grid: Grid, codec: Codec, talk: Channel, tick: number): void {
	const { px, edge, area_top } = codec.layout
	const y = area_top + 1
	const is_left = talk.index % HALF === 0
	const open = open_share(talk)

	bust_portrait(grid, { y, x: px }, 'commander', face_look(talk.is_typing && is_left, tick, open))
	bust_portrait(
		grid,
		{ y, x: edge - BUST.columns },
		'operative',
		face_look(talk.is_typing && !is_left, tick, open),
	)
}

function display_frame(grid: Grid, codec: Codec, x: number, is_typing: boolean): void {
	const { pw, area_top, area_end } = codec.layout
	const width = display_w(pw)
	const top = area_top + 1
	const ptt_style = is_typing ? STYLE.codec_lit : STYLE.green_dim

	for (const y of [top, area_end]) put(grid, { y, x }, repeated('─', width), RULE)
	put(
		grid,
		{ y: top, x: x + Math.floor((width - LABEL.ptt.length) / HALF) },
		LABEL.ptt,
		`${ptt_style}${STYLE.dark_box}`,
	)
	put(
		grid,
		{ y: area_end, x: x + Math.floor((width - LABEL.memory.length) / HALF) },
		LABEL.memory,
		`${STYLE.bar_off}${STYLE.dark_box}`,
	)

	for (let y = top + ROWS.bars; y < area_end; y++) {
		put(grid, { y, x: x - 1 }, '▕', STYLE.side)
		put(grid, { y, x: x + width }, '▏', STYLE.side)
	}
}

// The frequency, right-aligned in the display: its first two digits dimmer than the rest.
function panel_freq(grid: Grid, at: Point, width: number, freq: string): void {
	const x = at.x + width - big_width(freq)

	big_number(grid, { y: at.y, x }, freq.slice(0, FREQ.head), { style: STYLE.freq_head })
	big_number(grid, { y: at.y, x: x + FREQ.gap }, freq.slice(FREQ.head), {
		style: STYLE.codec_lit,
	})
}

function clear_panel(grid: Grid, codec: Codec): void {
	const { px, pw, area_top, area_end } = codec.layout

	for (let y = area_top + 1; y <= area_end; y++) put(grid, { y, x: px }, ' '.repeat(pw), '')
}

// A panel row as the codec shuts: blank beyond the window, the bright line on its edge.
function shut_row(grid: Grid, codec: Codec, y: number, off: number): void {
	const { px, pw } = codec.layout

	if (off > 0) put(grid, { y, x: px }, ' '.repeat(pw), '')
	else put(grid, { y, x: px }, '━'.repeat(pw), MG_LINE)
}

// As the call ends the codec shuts to a line, a row either side at a time, with the codec closing
// sound (`run-board-sound-palettes-codec.ts`); the line holds to the call's tail.
function panel_shut(grid: Grid, codec: Codec, talk: Channel): void {
	if (talk.is_typing) return
	const { area_top, area_end } = codec.layout
	const mid = Math.floor((area_top + 1 + area_end) / HALF)
	const half = Math.round((mid - area_top - 1) * Math.max(0, 1 - talk.cooled / SHUT_TICKS))

	for (let y = area_top + 1; y <= area_end; y++) {
		const off = Math.abs(y - mid) - half

		if (off >= 0) shut_row(grid, codec, y, off)
	}
}

// The codec call inside the panel.
function codec_screen(codec: Codec, paint: Paint): void {
	const {
		grid,
		s: { progress: talk },
		tick,
	} = paint
	const { px, pw, area_top } = codec.layout
	const width = display_w(pw)
	const x = px + BUST.columns + GAP

	clear_panel(grid, codec)
	panel_faces(grid, codec, talk, tick)
	display_frame(grid, codec, x, talk.is_typing)
	fine_bars(grid, { y: area_top + 1 + ROWS.bars, x }, panel_bars(width), voice_level(talk, tick))
	panel_freq(grid, { y: area_top + 1 + ROWS.freq, x }, width, codec_freq(talk, tick))
	panel_shut(grid, codec, talk)
}

const run_board_theme_codec_talk = {
	bar_color,
	codec_screen,
	display_w,
	face_look,
	open_share,
	panel_bars,
}

export { run_board_theme_codec_talk }
