import { run_board_theme_host_hash } from '#scripts/run/board/theme/host/run-board-theme-host-hash'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type { Channel, ThemeState } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_wopr_data } from './run-board-theme-wopr-data'

// The WARGAMES theme's clock (joshuafolkken/kit#8917), ported from the confirmed theme demo: which
// event plays, the DEFCON level, the rules' cooling and the deterministic sources it draws from.

const { hash } = run_board_theme_host_hash
const { PEAK_TICKS, TICK_MS, active, step_of, typing_ticks } = run_board_theme_host_state
const { CLOSING, CODE } = run_board_theme_wopr_data

// The NOTICE's timeline, in ticks since the peak (c): the wars from c 4, the ending's three lines from
// c 147 for 91 ticks; the effect ends there. The three lines type a letter every `CLOSE_LETTER_MS`, the
// first tick's `CLOSE_LEAD` at once, through by `CLOSE_TYPED` — the sound's pips stop and its typed end
// sounds there (joshuafolkken/kit#8917).
const WAR_START = 4
const CLOSE_FROM = 147
const CLOSE_LETTER_MS = 25
const CLOSE_LEAD = 2
const CLOSE_TYPED = CLOSE_FROM + typing_ticks(CLOSING.join('').length, CLOSE_LETTER_MS, CLOSE_LEAD)
const ENDING_TICKS = 91
const EFFECT_END = CLOSE_FROM + ENDING_TICKS
// The NOTICE's whole length from its start: the build to the peak, then `is_notice` holds while the
// notice's `cooled` is under EFFECT_END — 0 on the peak's last typing tick, so one tick fewer.
const NOTICE_TICKS = PEAK_TICKS + EFFECT_END - 1
const DEFCON = { calm: 5, row: 4 }
const NOT_COOLED = -1
// Park–Miller mix (run-board-lamps.ts:31-61): the one deterministic source kit's lamps and codes use.
const PARK_MILLER = { multiplier: 48_271, modulus: 2_147_483_647 }
const COUNT_WIDTH = 2
const PAIR = 2
const SECOND_TICKS = 20
const SECONDS_WIDTH = 5
const SECONDS_DIGITS = 2
// The countdown's last digit turns every hundredth of a second (`seconds_left`).
const HUNDREDTH_MS = 10
const HUNDREDTHS = 100

function mixed(values: ReadonlyArray<number>): number {
	let mix = 1

	for (const value of [...values, 0, 0]) {
		mix = ((mix + value) * PARK_MILLER.multiplier) % PARK_MILLER.modulus
	}

	return mix
}

function code_char(first: number, second: number, third: number): string {
	return CODE.charAt(Math.floor(hash(first, second, third) * CODE.length))
}

// `pool`'s places `tick` picks from in `cycled`: its parity's, and how many there are.
function places_of(pool: string, tick: number): { parity: number; places: number } {
	const parity = Math.abs(tick) % PAIR

	return { parity, places: Math.ceil((pool.length - parity) / PAIR) }
}

// A character of `pool` picked by `share` (0 to 1), never the one of the tick before: an even tick
// picks from the pool's even places, an odd tick from its odd ones. Measured on the film's frames: a
// code character not yet locked changes on every tick.
function cycled(pool: string, tick: number, share: number): string {
	const { parity, places } = places_of(pool, tick)

	return pool.charAt(PAIR * Math.floor(share * places) + parity)
}

// A character of `pool` from `tick`'s places, never the one `cycled` picks there at `share`: `other`
// (0 to 1) picks among the rest, so a character shown between two ticks' differs from both.
function cycled_besides(pool: string, tick: number, share: number, other: number): string {
	const { parity, places } = places_of(pool, tick)
	const skip = 1 + Math.floor(other * (places - 1))

	return pool.charAt(PAIR * ((Math.floor(share * places) + skip) % places) + parity)
}

// NOTICE from its start to EFFECT_END ticks after the peak (longer than the host's NOTICE_END: the
// theme's `lasts.n` gives the event the room).
function is_notice(state: ThemeState): boolean {
	return active(state.notice, EFFECT_END)
}

// ROW plays while its lane types and ends with it.
function is_row(state: ThemeState): boolean {
	return state.row.is_typing && !is_notice(state)
}

// The PROGRESS strip plays while the now line types and nothing louder plays.
function is_progress(state: ThemeState): boolean {
	return state.progress.is_typing && !is_notice(state) && !is_row(state)
}

// The notice's age `time` ticks in, with its fraction: ticks since it began (the build is 0..79, the
// peak at 79). Its whole ticks are `Channel.age`.
function notice_age(state: ThemeState, time: number): number {
	return time - state.notice.start
}

function notice_level(notice: Channel): number {
	if (notice.is_typing) {
		return Math.max(1, DEFCON.calm - Math.floor((DEFCON.calm * notice.length) / PEAK_TICKS))
	}

	return notice.cooled < CLOSE_FROM ? 1 : DEFCON.calm
}

// The DEFCON level: 5 calm; 4 while a lane types; over the notice's build 5 → 1 a step every 0.8 s,
// held at 1 through the trace's three bars, back to 5 for the last second.
function level_of(state: ThemeState): number {
	if (is_notice(state)) return notice_level(state.notice)

	return is_row(state) ? DEFCON.row : DEFCON.calm
}

// The channels kit types as keyed rows: the notice, the header's now line, a new lane row.
function channels(state: ThemeState): Array<Channel> {
	return [state.notice_text, state.progress, state.row].filter((typed) => typed.index >= 0)
}

function is_typing(state: ThemeState): boolean {
	return channels(state).some((typed) => typed.is_typing)
}

function notice_cooled(notice: Channel): number {
	if (notice.is_typing || notice.cooled < CLOSE_FROM) return NOT_COOLED

	return notice.cooled - CLOSE_FROM
}

// Ticks since the last row typed through; negative while one still types, Infinity before any did.
// A notice holds the rules in code until its third bar, then lets them scatter back.
function cooled_of(state: ThemeState): number {
	if (is_notice(state)) return notice_cooled(state.notice)
	const typed = channels(state)

	if (typed.some((each) => each.is_typing)) return NOT_COOLED

	return Math.min(Infinity, ...typed.map((each) => each.cooled))
}

function count(value: number): string {
	return String(value).padStart(COUNT_WIDTH, '0')
}

// `value` seconds as the header shows them, none below zero: `01.95`.
function shown(value: number): string {
	return Math.max(0, value).toFixed(SECONDS_DIGITS).padStart(SECONDS_WIDTH, '0')
}

function seconds(ticks: number): string {
	return shown(ticks / SECOND_TICKS)
}

// The seconds left until `end` ticks, `age` ticks (with their fraction) in: each hundredth on its own
// moment, so between ticks the last digits turn, and on each tick `seconds` of the ticks left.
function seconds_left(age: number, end: number): string {
	return shown(((end * TICK_MS) / HUNDREDTH_MS - step_of(age, HUNDREDTH_MS)) / HUNDREDTHS)
}

const run_board_theme_wopr_phase = {
	CLOSE_FROM,
	CLOSE_LEAD,
	CLOSE_LETTER_MS,
	CLOSE_TYPED,
	EFFECT_END,
	HUNDREDTH_MS,
	NOTICE_TICKS,
	WAR_START,
	code_char,
	cooled_of,
	count,
	cycled,
	cycled_besides,
	is_notice,
	is_progress,
	is_row,
	is_typing,
	level_of,
	mixed,
	notice_age,
	seconds,
	seconds_left,
}

export { run_board_theme_wopr_phase }
