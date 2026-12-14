import { run_board_sound_codec_variant } from '#scripts/run/board/sound/run-board-sound-codec-variant'
import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type {
	Grid,
	Point,
	ThemePart,
	ThemeState,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import type { Codec } from './run-board-theme-codec-context'
import { run_board_theme_codec_over_build } from './run-board-theme-codec-over-build'
import {
	run_board_theme_codec_over_title,
	type Lettering,
} from './run-board-theme-codec-over-title'
import { run_board_theme_codec_unit } from './run-board-theme-codec-unit'

// The codec theme's LINK LOST ending, its timing read off Metal Gear Solid's game over (l-IY1zkMbXM
// 73.70-81.40 s, tick 0 = the whine's onset at 73.70 s): the picture darkens, lines fly in and build
// the title (`run-board-theme-codec-over-build.ts`), an underline sweeps under it, the menu comes up
// dim, its first item brightens as the call goes on, the shot rings out, and the picture fades to
// black and holds. The words are our own (LINK LOST, CALLBACK, HANG UP), never the game's, in our own
// hollow, slanted, deep letters (`run-board-theme-codec-over-title.ts`), never the logo's typeface;
// its colors are the frames' (rgb).

const { title_built } = run_board_theme_codec_over_build
const { lettering } = run_board_theme_codec_over_title
const { dimmed, fg, mixed, put } = run_board_theme_host_grid
const { MG_DIM } = run_board_theme_codec_unit
const { FIRST_VARIANT, SECOND_VARIANT, THIRD_VARIANT, variant } = run_board_sound_codec_variant
const { TICK_MS } = run_board_theme_host_state

type Knot = readonly [number, number]

// The scene's moments in ticks from the whine, every slot's: the picture darkening (73.90 s), the lines
// building the title from 74.00 s to 75.80 s (their own beats: `run-board-theme-codec-over-build.ts`,
// done by `line`), the underline's sweep to 76.00 s, the menu (76.20 s), its first item brightening
// from 76.80 s to 77.81 s, then dimming to the shot (`OVER_SLOTS`).
const MG_OVER = {
	dark: 4,
	drawn: 6,
	line: 42,
	lined: 46,
	menu: 50,
	rise: 62,
	lit: 82,
}

// The ENDING's moments from the shot on, in ticks from the whine, and its sound's shot and JOSH_2 in ms
// (`run-board-sound-palettes-codec.ts` → `over_cues`): the shot (`bang`, CALLBACK's light snapping back
// up), CALLBACK back at full and the whole picture starting its fade (`fade`), black (`black`), the cut
// (`ticks`).
interface OverTimes {
	bang: number
	fade: number
	black: number
	ticks: number
	shot_ms: number
	josh_2_ms: number
}

// JOSH_2 in every slot: before the shot, which lands on its closing /ʃ/
// (`run-board-sound-codec-cue-josh-2.ts` → `HOLD`), the vowel heard whole (the user, 2026-12-13).
const OVER_JOSH_2_MS = 4760

// The ENDING whose picture `picture` puts CALLBACK's light on the shot: pressing CONTINUE (CALLBACK)
// fires the shot and CALLBACK brightens, so the light belongs on the shot, and the whole fade after it
// moves later with it (the user, 2026-12-13).
function on_shot(picture: Omit<OverTimes, 'josh_2_ms' | 'shot_ms'>): OverTimes {
	return { ...picture, shot_ms: picture.bang * TICK_MS, josh_2_ms: OVER_JOSH_2_MS }
}

// SOUND 1, the approved ENDING (the user, 2026-12-13: SOUND 2's approved, moved into SOUND 1): the
// clip's picture from the flash on, moved onto the shot, the black held as long as the clip's (0.7 s).
const OVER_FIRST = on_shot({ bang: 107, fade: 109, black: 149, ticks: 163 })

// Each sound slot's ENDING (`run-board-sound-codec-variant.ts`): SOUND 2 the clip's picture as it is
// (the flash at 78.59 s, the fade from 78.71 s to black at 80.71 s, the cut at 81.40 s), the shot
// later than its flash, on SOUND 1's; SOUND 3 SOUND 1's cut 0.45 s sooner, the black held 0.25 s, for
// the user to compare the two lengths (2026-12-13).
const OVER_SLOTS: Readonly<Record<string, OverTimes>> = {
	[FIRST_VARIANT]: OVER_FIRST,
	[SECOND_VARIANT]: { ...OVER_FIRST, bang: 98, fade: 100, black: 140, ticks: 154 },
	[THIRD_VARIANT]: on_shot({ bang: 107, fade: 109, black: 149, ticks: 154 }),
}

// The ENDING of sound slot `slot`, SOUND 1's where it names none.
function over_times_of(slot: string): OverTimes {
	return OVER_SLOTS[slot] ?? OVER_FIRST
}

// The ENDING of the sound slot in force.
function over_times(): OverTimes {
	return over_times_of(variant())
}

const TITLE = 'LINK LOST'
// The menu sits this many rows under the title's foot.
const MENU = { left: 'CALLBACK', right: 'HANG UP', below: 2 }
const INK = {
	outline: '43;140;175',
	bright: '105;161;182',
	stroke: '212;237;245',
	underline: '115;107;110',
	dim: '33;55;65',
	exit: '38;48;53',
	chosen: '32;123;155',
	side: '18;58;82',
	black: '0;0;0',
}
const LINE = '─'
const HALF = 2
const START: Knot = [0, 0]
const SHOT_LIGHT = 0.25
const LIFTED = 0.5

// CALLBACK's light: up to the call's peak, down to a quarter by the shot, a flash on it, then the fade.
function chosen(): ReadonlyArray<Knot> {
	const { bang, fade } = over_times()

	return [
		[MG_OVER.rise, 0],
		[MG_OVER.lit, 1],
		[bang, SHOT_LIGHT],
		[fade, 1],
	]
}

// The title lifting a little as CALLBACK brightens (76.80-77.80 s).
const LIFT: ReadonlyArray<Knot> = [
	[MG_OVER.rise, 0],
	[MG_OVER.lit, LIFTED],
]

// The whole picture fading to black from CALLBACK's return to full.
function faded(): ReadonlyArray<Knot> {
	const { fade, black } = over_times()

	return [
		[fade, 0],
		[black, 1],
	]
}

interface Title {
	at: Point
	w: number
	title: Lettering
	rows: number
}

// The value of `knots` at `time`: held before the first and after the last, straight between.
function along(knots: ReadonlyArray<Knot>, time: number): number {
	const next = knots.findIndex(([at]) => at > time)
	const [to_at, to] = knots.at(next) ?? START
	const [from_at, from] = knots.at(next - 1) ?? START

	if (next <= 0) return to

	return from + ((to - from) * (time - from_at)) / (to_at - from_at)
}

// A color of the scene at `time`: faded toward black as the picture fades.
function ink_at(color: string, time: number): string {
	const share = along(faded(), time)

	return fg(mixed(color, INK.black, share))
}

function title_of(codec: Codec): Title {
	const { w, h } = codec.layout
	const title = lettering(TITLE, w)
	const top = Math.floor(h / HALF) - title.face.length

	return {
		at: { y: top, x: Math.floor((w - title.w) / HALF) },
		w: title.w,
		title,
		rows: title.face.length,
	}
}

// The title as far as its streaks have built it, its face lifting as CALLBACK brightens.
function draw_title(grid: Grid, place: Title, time: number): void {
	const face = mixed(INK.outline, INK.bright, along(LIFT, time))
	const colors = { stroke: INK.stroke, face, side_stroke: INK.bright, side: INK.side }

	title_built({
		grid,
		at: place.at,
		title: place.title,
		time,
		colors,
		ink: (color) => ink_at(color, time),
	})
}

// The underline sweeping in under the title, left to right.
function underline(grid: Grid, place: Title, time: number): void {
	const share = Math.min(1, (time - MG_OVER.line) / (MG_OVER.lined - MG_OVER.line))
	const cells = Math.ceil(share * place.w)
	const at = { y: place.at.y + place.rows, x: place.at.x }

	put(grid, at, LINE.repeat(cells), ink_at(INK.underline, time))
}

// CALLBACK under the title's left half, HANG UP under its right; CALLBACK lit as it is chosen.
function menu(grid: Grid, place: Title, time: number): void {
	const half = Math.floor(place.w / HALF)
	const y = place.at.y + place.rows + MENU.below
	const lit = mixed(INK.dim, INK.chosen, along(chosen(), time))
	const left_x = place.at.x + Math.floor((half - MENU.left.length) / HALF)
	const right_x = place.at.x + half + Math.floor((half - MENU.right.length) / HALF)

	put(grid, { y, x: left_x }, MENU.left, ink_at(lit, time))
	put(grid, { y, x: right_x }, MENU.right, ink_at(INK.exit, time))
}

// The title, the underline and the menu as far as the scene has drawn them at `state.time`.
function game_over(codec: Codec, grid: Grid, state: ThemeState): void {
	const place = title_of(codec)
	const { time } = state

	draw_title(grid, place, time)
	if (time >= MG_OVER.line) underline(grid, place, time)
	if (time >= MG_OVER.menu) menu(grid, place, time)
}

function over_draw(codec: Codec, grid: Grid, state: ThemeState): void {
	const { tick } = state

	if (tick < MG_OVER.dark) return

	if (tick < MG_OVER.drawn) {
		dimmed(grid, MG_DIM)

		return
	}

	codec.api.blank_screen(grid)
	if (tick < over_times().black) game_over(codec, grid, state)
}

// The ending's ticks that move on between ticks: the flying lines and the underline, CALLBACK's light and
// the fade.
function is_over_moving(state: ThemeState): boolean {
	const { tick } = state

	return (
		(tick >= MG_OVER.drawn && tick < MG_OVER.lined) ||
		(tick >= MG_OVER.rise && tick < over_times().black)
	)
}

function over_of(codec: Codec): ThemePart {
	return {
		// The sound slot in force's length, read each time the host times the part.
		get ticks(): number {
			return over_times().ticks
		},
		note: 'link lost: lines fly in and build a hollow, slanted, deep LINK LOST, CALLBACK lights, a shot, the picture fades to black',
		draw: (grid, _tick, state) => {
			over_draw(codec, grid, state)
		},
		moving: is_over_moving,
	}
}

const run_board_theme_codec_over = { MG_OVER, along, over_of, over_times, over_times_of }

export { run_board_theme_codec_over }
export type { OverTimes }
