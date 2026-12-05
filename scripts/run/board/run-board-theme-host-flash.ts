import { run_board_theme_host_glow } from './run-board-theme-host-glow'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import { run_board_theme_host_hash } from './run-board-theme-host-hash'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import type { CellTest, Grid, ThemeState } from './run-board-theme-host-types'

// The theme host's NOTICE beats (joshuafolkken/kit#8917), ported from the confirmed theme demo: the
// trace's bar over the notice text, the start's three flashes and the peak's two sparks.
//
// Each lights fully on its ticks. With the fade on (the default; demo mode's `v`, `run-board-demo-keys.ts`
// → `FADE_KEY`, turns it off to compare with the hard blink) a flash going out leaves an afterglow: from
// the boundary of its last lit tick, the flash's colors blended over each cell's own look, 45 % of the
// way at first, a third of that a tick later, gone after two ticks (`glow_share`) — every frame with
// smoothness on, a step a tick with it off, so the 20 fps mode shows it too. The blend is finished where
// the cell's colors are known (`run-board-theme-host-glow.ts`). A flash lighting during another's
// afterglow lights over it. codec keeps its own look (`'dissolve'`): a lit tick's cells go dark one by one
// in a fixed scatter toward the next boundary, with no afterglow. With the fade off both are today's blink.

const { BOLD, bg, fg, restyle } = run_board_theme_host_grid
const { hash } = run_board_theme_host_hash
const { marked } = run_board_theme_host_glow
const { TRACE_END, TRACE_EVERY, TRACE_ON } = run_board_theme_host_state

// How a flash goes out with the fade on: an afterglow, or codec's dissolve.
type FlashFade = 'dissolve' | 'glow'

const TRACE_INK = fg('10;10;10')
// The start flashes on every other tick, three times; the peak sparks on every other tick, twice.
const FLASH_BEAT = 2
const START_FLASHES = 3
const PEAK_SPARKS = 2
// The dissolve's scatter: a cell's place in it, fixed for the board.
const SCATTER_SEED = 9173
const LAST_TRACE_TICK = TRACE_ON - 1
// The afterglow: the share of the flash left as it goes out, falling to a third of itself each tick,
// over two ticks — 45 %, 15 %, then none — in steps of 1/32: 14/32, 5/32 a tick later.
const GLOW_FIRST = 0.45
const GLOW_FALL = 3
const GLOW_TICKS = 2
const GLOW_STEPS = 32

// Whether flashes fade as they go out; on by default.
const fade = { is_on: true }

function is_fade_on(): boolean {
	return fade.is_on
}

// The fade switched on or off; on where none is said.
function set_fade(is_on = true): void {
	fade.is_on = is_on
}

// The share of the flash an afterglow shows `since` ticks after the flash went out, to the nearest of
// its steps; none past it. Stepped so a frame's blends reuse the colors of the frames before it: the
// style table keeps a few dozen per flash, not a new set every frame.
function glow_share(since: number): number {
	if (since < 0 || since >= GLOW_TICKS) return 0

	return Math.round(GLOW_FIRST * GLOW_FALL ** -since * GLOW_STEPS) / GLOW_STEPS
}

// A flash's beat: lit on every other whole tick of its own count `n` from 0, `count` times; `lapse` the
// share of the current tick gone by.
interface Beat {
	n: number
	lapse: number
	count: number
}

function last_lit(beat: Beat): number {
	return Math.min(beat.n - (beat.n % FLASH_BEAT), (beat.count - 1) * FLASH_BEAT)
}

function is_beat_lit(beat: Beat): boolean {
	return beat.n >= 0 && beat.n === last_lit(beat)
}

// The ticks since the beat's last flash went out, with their share; none before its first or while lit.
function beat_since(beat: Beat): number {
	if (beat.n < 0 || is_beat_lit(beat)) return Infinity

	return beat.n - last_lit(beat) - 1 + beat.lapse
}

// The start's beat, from the notice's own start; none before a notice.
function start_beat(state: ThemeState): Beat {
	const { age, index, lapse } = state.notice

	return { n: index >= 0 ? age : -1, lapse, count: START_FLASHES }
}

// The peak's beat, from the moment the notice finished typing; none before it.
function peak_beat(state: ThemeState): Beat {
	const { cooled, index, is_typing, lapse } = state.notice

	return { n: !is_typing && index >= 0 ? cooled : -1, lapse, count: PEAK_SPARKS }
}

// The share of a dissolving lit tick's cells still lit: all at its boundary, toward none at the next;
// all while the fade is off.
function lit_share(state: ThemeState): number {
	return fade.is_on ? 1 - state.notice.lapse : 1
}

// Whether the cell at (x, y) is still lit with `share` of the cells lit.
function is_lit_cell(x: number, y: number, share: number): boolean {
	return share >= 1 || hash(x, y, SCATTER_SEED) < share
}

// The cells `is_match` picks marked to glow `share` of `style` over their own look; each own style marked
// once a call.
function glow(grid: Grid, is_match: CellTest, share: number, style: string): void {
	const kept = new Map<string, string>()

	restyle(grid, is_match, (_x, _y, cell) => {
		const known = kept.get(cell[1]) ?? marked(share, style, cell[1])

		kept.set(cell[1], known)

		return known
	})
}

// The flash's afterglow `since` ticks after it went out, over the cells `is_match` picks; none with the
// fade off or for the dissolve.
function after(grid: Grid, look: FlashFade, since: number, flash: Flash): void {
	const share = look === 'glow' && fade.is_on ? glow_share(since) : 0

	if (share > 0) glow(grid, flash.is_match, share, flash.style)
}

// A flash's cells and style.
interface Flash {
	is_match: CellTest
	style: string
}

// Whether the trace's bar is lit: effects that pulse after the peak pulse with it.
function trace_on(state: ThemeState): boolean {
	const { notice } = state

	return (
		notice.index >= 0 &&
		!notice.is_typing &&
		notice.cooled < TRACE_END &&
		notice.cooled % TRACE_EVERY < TRACE_ON
	)
}

// The ticks since the trace's last bar went out, with their share; none while one is lit or before.
function trace_since(state: ThemeState): number {
	const { cooled, index, is_typing, lapse } = state.notice

	if (is_typing || index < 0 || cooled >= TRACE_END + GLOW_TICKS || trace_on(state)) return Infinity

	return (cooled % TRACE_EVERY) - TRACE_ON + lapse
}

function is_last_trace_tick(state: ThemeState): boolean {
	return state.notice.cooled % TRACE_EVERY === LAST_TRACE_TICK
}

// The trace's bar in `color` over the notice text and the cell before it.
function trace_flash(state: ThemeState, color: string, share: number): Flash {
	const { span, total } = state.notice_text

	return {
		is_match: (_, x, y) =>
			y === span.y && x >= span.x - 1 && x <= span.x + total && is_lit_cell(x, y, share),
		style: `${TRACE_INK}${BOLD}${bg(color)}`,
	}
}

// The bar, in `color`, over the notice text and the cell before it; its afterglow once it goes out.
function notice_trace(
	grid: Grid,
	state: ThemeState,
	color: string,
	look: FlashFade = 'glow',
): void {
	if (!trace_on(state)) {
		after(grid, look, trace_since(state), trace_flash(state, color, 1))

		return
	}

	const share = look === 'dissolve' && is_last_trace_tick(state) ? lit_share(state) : 1
	const flash = trace_flash(state, color, share)

	restyle(grid, flash.is_match, () => flash.style)
}

// The whole screen in `style`, `share` of its cells lit.
function screen_flash(share: number, style: string): Flash {
	return { is_match: (_, x, y) => is_lit_cell(x, y, share), style }
}

// A beat's flash over the whole screen: lit on its ticks (dissolving with the dissolve), its afterglow
// after.
function beat_flash(
	grid: Grid,
	state: ThemeState,
	beat: Beat,
	flash: Flash & { look: FlashFade },
): void {
	if (!is_beat_lit(beat)) {
		after(grid, flash.look, beat_since(beat), screen_flash(1, flash.style))

		return
	}

	const share = flash.look === 'dissolve' ? lit_share(state) : 1
	const lit = screen_flash(share, flash.style)

	restyle(grid, lit.is_match, () => lit.style)
}

// A NOTICE starting: the whole screen flashes three times.
function start_flash(grid: Grid, state: ThemeState, style: string, look: FlashFade = 'glow'): void {
	beat_flash(grid, state, start_beat(state), { is_match: () => true, style, look })
}

// A NOTICE peaking, as the trace's first bar lights: the whole screen sparks twice.
function peak_flash(grid: Grid, state: ThemeState, style: string, look: FlashFade = 'glow'): void {
	beat_flash(grid, state, peak_beat(state), { is_match: () => true, style, look })
}

function is_glow_since(since: number): boolean {
	return since >= 0 && since < GLOW_TICKS
}

// Whether an afterglow shows now — the fade on and a start's, a peak's or the trace's going out — so
// the frame finishes its marked cells (`run-board-theme-host-glow.ts`).
function is_glowing(state: ThemeState): boolean {
	if (!fade.is_on) return false
	const beats = [beat_since(start_beat(state)), beat_since(peak_beat(state)), trace_since(state)]

	return beats.some((since) => is_glow_since(since))
}

// Whether a dissolve runs now: a start's or a peak's lit tick, or the trace's last.
function is_dissolving(state: ThemeState): boolean {
	const is_trace_last = trace_on(state) && is_last_trace_tick(state)

	return is_beat_lit(start_beat(state)) || is_beat_lit(peak_beat(state)) || is_trace_last
}

// Whether a flash fades now, so a theme drawing them moves between ticks (`ThemeModule.moving`): an
// afterglow running, or for codec a dissolve. A theme that draws only some of the three moves for the
// others' too: frames that show no change, a few ticks a NOTICE.
function flash_fading(state: ThemeState, look: FlashFade = 'glow'): boolean {
	if (!fade.is_on) return false

	return look === 'glow' ? is_glowing(state) : is_dissolving(state)
}

const run_board_theme_host_flash = {
	flash_fading,
	glow_share,
	is_fade_on,
	is_glowing,
	notice_trace,
	peak_flash,
	set_fade,
	start_flash,
	trace_on,
}

export { run_board_theme_host_flash }
export type { FlashFade }
