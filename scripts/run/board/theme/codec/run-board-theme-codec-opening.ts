import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_hash } from '#scripts/run/board/theme/host/run-board-theme-host-hash'
import { run_board_theme_host_parts } from '#scripts/run/board/theme/host/run-board-theme-host-parts'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type {
	Cell,
	Corners,
	Grid,
	ThemePart,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_codec_call } from './run-board-theme-codec-call'
import { run_board_theme_codec_context, type Codec } from './run-board-theme-codec-context'
import { run_board_theme_codec_data } from './run-board-theme-codec-data'
import { run_board_theme_codec_unit, type UnitLook } from './run-board-theme-codec-unit'

// The codec theme's opening (joshuafolkken/kit#8917), ported from the confirmed theme demo: a credit
// card fades in and out on an empty screen (`CARD`); then a codec call comes in on it — CALL blinks, the frequency dials in and locks on 140.85, the
// stepped meter rises; PTT is pressed (a green flash, again as the call rings a second time) and the
// voice jumps; the codec's frame opens
// from the centre out to the screen's edges with the board dim behind it; the codec closes to a
// line; then a radar sweep runs in from the radar's side and leaves the board at full brightness
// behind it, and the frame goes out.

const { BOLD, bg, dimmed, fg, mixed, pick, put, rect_frame, restyle } = run_board_theme_host_grid
const { hash } = run_board_theme_host_hash
const { eased } = run_board_theme_host_parts
const { TICK_MS } = run_board_theme_host_state
const { CODEC } = run_board_theme_codec_context
const { GREEN, freq_at } = run_board_theme_codec_data
const { codec_freq, talking_level } = run_board_theme_codec_call
const { BLANK, MG_DIM, MG_LINE, codec_unit, codec_window, screen_frame } =
	run_board_theme_codec_unit

// The boot credit before the call: our own line in the place of Metal Gear Solid's director card
// (fsmCn2A4D2s 18.3-22.0 s, read frame by frame; the publisher logo at 0 s is not taken). Plain
// mixed-case letters, no bold, centred, a little above the middle (`row`, the line's middle as a share
// of the frame's height); a light grey, measured on the held letters' cores, on near black (the
// board's own blank here). A linear fade in, a hold and a linear fade out, each the frames' length
// in ticks. `gap`, the black between the card and the call, is added, unconfirmed (the original holds
// black longer before its next card).
const CARD = {
	text: 'A Joshua Folkken Studio',
	fade_in: 13,
	hold: 45,
	fade_out: 17,
	gap: 10,
	row: 0.444,
}
const CARD_INK = { text: '210;208;214', black: '0;0;0' }
const CALL_AT = CARD.fade_in + CARD.hold + CARD.fade_out + CARD.gap
const CALL_MS = CALL_AT * TICK_MS

// The opening keeps the tempo of the user's call scene (uTocTDcE0PY 10.48-15.75 s,
// `run-board-sound-palettes-codec.ts`): the dial locks a digit group on each select, the last on the
// confirm; PTT flashes as the calling rings, at `ptt` and again at `ring`, each ring the calling rung
// longer; the frame opens over the static from its start; the codec closes at `close`, to the line by
// `line`, eight ticks as it always has, over the static's end; the sweep starts on the codec's opening
// whine as the static ends, as the clip has it. Each tick is the sound's start; `ring` is the tick the
// call's second burst starts in, the ring (`run-board-sound-codec-cue-call.ts` → `RING_CHIP`) played from
// `ptt`. Each counts from the call's start; `MG_OPEN` places them after the card. Before the card,
// `lead` ticks of the DROP (`run-board-sound-palettes-codec.ts` → `opening_cues`), the picture held as
// the opening's first frame, black: its rumble and its rising harmonics' run to the last harmonic's
// entry, rounded up to whole ticks; the card fades in under its echo's tail. Every sound set
// waits as long, so the picture is the same on each.
const CALL_SCENE = {
	ptt: 38,
	ring: 60,
	open: 97,
	close: 116,
	line: 124,
	sweep: 124,
	fade: 152,
	ticks: 164,
}
const MG_OPEN = {
	lead: 12,
	call: CALL_AT,
	ptt: CALL_AT + CALL_SCENE.ptt,
	ring: CALL_AT + CALL_SCENE.ring,
	open: CALL_AT + CALL_SCENE.open,
	close: CALL_AT + CALL_SCENE.close,
	line: CALL_AT + CALL_SCENE.line,
	sweep: CALL_AT + CALL_SCENE.sweep,
	fade: CALL_AT + CALL_SCENE.fade,
	ticks: CALL_AT + CALL_SCENE.ticks,
}
// The dial's selects and its confirm, in ms after the call starts as the clip has them, each with the
// frequency's dial age it reaches (`run-board-theme-codec-call.ts`), settled on the confirm;
// `MG_DIAL` places them in ms into the opening, after the card.
const CALL_DIAL = {
	selects: [
		{ at_ms: 760, age: 4 },
		{ at_ms: 1030, age: 8 },
		{ at_ms: 1230, age: 10 },
	],
	confirm: { at_ms: 1740, age: 14 },
}
const MG_DIAL = {
	selects: CALL_DIAL.selects.map((step) => ({ ...step, at_ms: CALL_MS + step.at_ms })),
	confirm: { ...CALL_DIAL.confirm, at_ms: CALL_MS + CALL_DIAL.confirm.at_ms },
}
const CALL = { blink: 8, lit: 4, rise: 3, full: 10 }
const SWEEP = { tail: 2, w: 3 }
const WINDOW_HALF = 5
const FLASH_GAP = 2
const HALF = 2
// The static burst as the codec closes, over the static's end: the middle row and one either side.
const BURST = { ticks: 6, rows: 1, share: 0.6 }
const PTT_FLASH = `${fg('20;40;25')}${BOLD}${bg(GREEN.bright)}`
const STATIC = { glyphs: '░▒▓·', drift: 0.1 }
const SALT = { share: 61, glyph: 62, grey: 63, drift: 64 }
const STATIC_GREYS: ReadonlyArray<string> = ['60;60;60', '110;110;110', GREEN.shade]

// A cell breaking up into static: a few of them flicker as the static drifts.
function static_cell(x: number, y: number, tick: number): Cell {
	const seed = hash(x, y, SALT.drift) < STATIC.drift ? Math.floor(tick / HALF) : 0
	const glyph = pick(STATIC.glyphs, hash(x, y, SALT.glyph + seed))

	return [glyph, fg(pick(STATIC_GREYS, hash(y, x, SALT.grey)))]
}

// `share` of the row's drawn cells broken up into static, each cell at its own moment.
function static_row(row: Array<Cell>, y: number, tick: number, share: number): void {
	for (const [x, [ch]] of row.entries()) {
		if (ch !== ' ' && hash(x, y, SALT.share) < share) row[x] = static_cell(x, y, tick)
	}
}

// The frame's corners at `time`, eased out from the codec's to the screen's a cell at a time.
function frame_corners(codec: Codec, time: number): Corners {
	const { w, h } = codec.layout
	const { x, y } = codec.codec_at
	const share = eased((time - MG_OPEN.open + 1) / (MG_OPEN.close - MG_OPEN.open))

	return {
		x0: Math.round(x * (1 - share)),
		x1: Math.round(x + CODEC.w - 1 + share * (w - x - CODEC.w)),
		y0: Math.round(y * (1 - share)),
		y1: Math.round(y + CODEC.h - 1 + share * (h - y - CODEC.h)),
	}
}

function outside_row(row: Grid[number], x0: number, x1: number): void {
	for (let x = 0; x < row.length; x++) if (x < x0 || x > x1) row[x] = BLANK
}

// The frame opens on the board, dim inside it and blank outside.
function mg_frame_open(codec: Codec, grid: Grid, time: number): void {
	const corners = frame_corners(codec, time)

	dimmed(grid, MG_DIM)

	for (let y = 0; y < codec.layout.h; y++) {
		const row = grid[y]

		if (!row || y < corners.y0 || y > corners.y1) codec.api.blank_row(grid, y)
		else outside_row(row, corners.x0, corners.x1)
	}

	rect_frame(grid, corners, MG_LINE)
}

// The sweep line's column at `time`: a tick's cells passed one at a time across it.
function sweep_x(codec: Codec, time: number): number {
	const { edge } = codec.layout
	const speed = Math.ceil((edge + SWEEP.w) / (MG_OPEN.fade - MG_OPEN.sweep - SWEEP.tail))

	return edge - Math.floor((time - MG_OPEN.sweep) * speed)
}

// The radar's sweep, from the board's right edge (the radar's side) to the left: the board is dim
// left of the line and itself behind it, where it has passed.
function mg_sweep(codec: Codec, grid: Grid, time: number): void {
	const sx = sweep_x(codec, time)

	restyle(
		grid,
		([ch], x) => ch !== ' ' && x < sx,
		() => MG_DIM,
	)
	restyle(
		grid,
		([ch], x) => ch !== ' ' && x >= sx && x < sx + SWEEP.w,
		(x) => `${fg(x === sx ? GREEN.glow : '170;240;185')}${BOLD}`,
	)
	for (const row of grid) if (row[sx]?.[0] === ' ') row[sx] = ['│', MG_LINE]
	screen_frame(codec, grid, MG_LINE)
}

function mg_backdrop(codec: Codec, grid: Grid, time: number): void {
	const tick = Math.floor(time)

	if (tick < MG_OPEN.open) codec.api.blank_screen(grid)
	else if (tick < MG_OPEN.sweep) mg_frame_open(codec, grid, time)
	else if (tick < MG_OPEN.fade) mg_sweep(codec, grid, time)
	else screen_frame(codec, grid, MG_DIM)
}

// The frequency's dial age `time` ticks in: none before the first select, then the last step's.
function dial_age(time: number): number {
	const ms = Math.round(time * TICK_MS)
	const steps = [...MG_DIAL.selects, MG_DIAL.confirm]

	return steps.findLast((step) => step.at_ms <= ms)?.age ?? 0
}

// The codec's look `time` ticks into the opening; its patterns count from the call's start.
function mg_call_look(time: number): UnitLook {
	const tick = Math.floor(time)
	const call = tick - MG_OPEN.call

	if (tick >= MG_OPEN.ptt) {
		return { label: 'PTT', is_lit: true, level: talking_level(call), freq: freq_at(0) }
	}

	return {
		label: 'CALL',
		is_lit: call % CALL.blink < CALL.lit,
		level: Math.min(CALL.full, Math.floor(call / CALL.rise)),
		freq: codec_freq({ index: 0, age: dial_age(time) }, call),
	}
}

// The codec closes to a line by `line`, a row either side at a time from the tick before it starts
// on, the line held to the sweep.
function call_closing(codec: Codec, grid: Grid, under: Grid, time: number): void {
	const closed = Math.min(1, (time - MG_OPEN.close + 1) / (MG_OPEN.line - MG_OPEN.close))
	const half = Math.round(WINDOW_HALF * (1 - closed))

	if (half < WINDOW_HALF) codec_window(codec, grid, under, half)
}

// The static burst (`run-board-sound-palettes-codec.ts`): as the codec closes, its middle rows break
// up into static, inside the codec's width only.
function static_band(codec: Codec, row: Grid[number], y: number, tick: number): void {
	const { x } = codec.codec_at
	const band = row.slice(x, x + CODEC.w)

	static_row(band, y, tick, BURST.share)
	row.splice(x, band.length, ...band)
}

function close_static(codec: Codec, grid: Grid, tick: number): void {
	if (tick < MG_OPEN.close || tick >= MG_OPEN.close + BURST.ticks) return
	const mid = codec.codec_at.y + Math.floor(CODEC.h / HALF)

	for (let y = mid - BURST.rows; y <= mid + BURST.rows; y++) {
		const row = grid[y]

		if (row) static_band(codec, row, y, tick - MG_OPEN.call)
	}
}

// PTT pressed, as each ring of the calling starts: the whole screen flashes green twice.
function ptt_flash(grid: Grid, tick: number): void {
	const rings = [MG_OPEN.ptt, MG_OPEN.ring]

	if (rings.every((at) => !(tick === at || tick === at + FLASH_GAP))) return
	restyle(
		grid,
		() => true,
		() => PTT_FLASH,
	)
}

// The card's brightness `time` ticks in, 0 to 1: rising linearly, held, falling linearly.
function card_share(time: number): number {
	if (time < CARD.fade_in) return time / CARD.fade_in
	const end = CARD.fade_in + CARD.hold + CARD.fade_out

	return Math.max(0, Math.min(1, (end - time) / CARD.fade_out))
}

// The credit card on the empty screen, centred on its row.
function mg_card(codec: Codec, grid: Grid, time: number): void {
	const { w, h } = codec.layout
	const at = { x: Math.floor((w - CARD.text.length) / HALF), y: Math.round(h * CARD.row) }
	const share = card_share(time)

	codec.api.blank_screen(grid)
	if (share > 0) put(grid, at, CARD.text, fg(mixed(CARD_INK.black, CARD_INK.text, share)))
}

// Whether the card moves at `tick`: while it fades in or out.
function is_card_moving(tick: number): boolean {
	const out = CARD.fade_in + CARD.hold

	return tick < CARD.fade_in || (tick >= out && tick < out + CARD.fade_out)
}

// The call `time` ticks into the opening: the motions run on between ticks, the patterns keep to the
// tick.
function call_draw(codec: Codec, grid: Grid, time: number): void {
	const tick = Math.floor(time)

	if (tick >= MG_OPEN.fade + SWEEP.tail) return
	mg_backdrop(codec, grid, time)
	if (tick >= MG_OPEN.sweep) return
	const under = grid.map((row) => [...row])

	codec_unit(codec, grid, mg_call_look(time))
	if (tick >= MG_OPEN.close - 1) call_closing(codec, grid, under, time)
	close_static(codec, grid, tick)
	ptt_flash(grid, tick)
}

// The opening `time` ticks in: the card, then the call.
function opening_draw(codec: Codec, grid: Grid, time: number): void {
	if (Math.floor(time) < MG_OPEN.call) mg_card(codec, grid, time)
	else call_draw(codec, grid, time)
}

// Whether the opening moves between ticks at `tick`: the dial, whose steps fall between ticks, the
// frame opening, the codec closing, and the sweep while its line is on the screen.
function is_call_moving(codec: Codec, tick: number): boolean {
	if (tick >= MG_OPEN.sweep) return tick < MG_OPEN.fade && sweep_x(codec, tick) + SWEEP.w > 0
	if (tick * TICK_MS <= MG_DIAL.confirm.at_ms) return true

	return tick >= MG_OPEN.open && tick < MG_OPEN.line - 1
}

function is_opening_moving(codec: Codec, tick: number): boolean {
	return tick < MG_OPEN.call ? is_card_moving(tick) : is_call_moving(codec, tick)
}

// The opening's tick `tick` as the scene counts it, from the card, after the DROP's lead; held at the
// scene's first moment through the lead.
function scene_tick(tick: number): number {
	return Math.max(0, tick - MG_OPEN.lead)
}

function opening_of(codec: Codec): ThemePart {
	return {
		ticks: MG_OPEN.ticks + MG_OPEN.lead,
		note: 'a drop on black, a credit card fades in and out, then a codec call: CALL blinks, 140.85 dials in, PTT — the frame opens on the board, the codec closes, a radar sweep brings the board up',
		draw: (grid, tick, state) => {
			opening_draw(codec, grid, scene_tick(tick + state.time - state.tick))
		},
		moving: (state) => is_opening_moving(codec, scene_tick(state.tick)),
	}
}

const run_board_theme_codec_opening = {
	MG_DIAL,
	MG_OPEN,
	frame_corners,
	mg_call_look,
	opening_of,
}

export { run_board_theme_codec_opening }
