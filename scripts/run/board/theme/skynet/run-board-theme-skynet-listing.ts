import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_hash } from '#scripts/run/board/theme/host/run-board-theme-host-hash'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type { Grid, ThemeState } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_skynet_data, type SkynetDraw } from './run-board-theme-skynet-data'

// The TERMINATOR theme's listings (joshuafolkken/kit#8917), ported from the confirmed theme demo:
// the machine's assembly listing, a SCAN line every ninth, racing in columns and along a ticker.

const { pick, put } = run_board_theme_host_grid
const { hash } = run_board_theme_host_hash
const { read_time, ticks_of } = run_board_theme_host_state
const { INKS, LINE, LISTING, MNEMONICS } = run_board_theme_skynet_data

const TICKER_LINES = 8
const HEX = 16

// One listing column: `rows` lines from line `from`, the newest bright while it races.
interface ListingColumn {
	x: number
	width: number
	rows: ReadonlyArray<number>
	from: number
	salt: number
	is_racing: boolean
}

function hex(value: number, width: number): string {
	return value.toString(HEX).toUpperCase().padStart(width, '0')
}

function scan_line(line: number, salt: number): string {
	const match = (LINE.match_from + hash(line, salt) * LINE.match_span).toFixed(1)

	return `SCAN ${hex((line * LINE.scan_step + salt) % LINE.word, LINE.wide)}  MATCH ${match}%`
}

function operand_of(line: number, salt: number): string {
	if (hash(line, salt, LINE.operand_salt) < LINE.half) {
		return `#$${hex(Math.floor(hash(line, salt, LINE.byte_salt) * LINE.byte), LINE.narrow)}`
	}

	return `$${hex(Math.floor(hash(line, salt, LINE.word_salt) * LINE.word), LINE.wide)}`
}

function listing_line(line: number, salt: number = LINE.salt): string {
	if (line % LINE.scan_every === 0) return scan_line(line, salt)
	const address = hex((LINE.base + line * LINE.step + salt * LINE.byte) % LINE.word, LINE.wide)
	const mnemonic = pick(MNEMONICS, hash(line, salt, LINE.pick_salt))

	return `${address}   ${mnemonic} ${operand_of(line, salt)}`
}

function line_style(line: number, is_newest: boolean): string {
	if (is_newest) return INKS.INK

	return line % LINE.scan_every === 0 ? INKS.SCAN_MARK : INKS.PINK
}

function listing_column(grid: Grid, column: ListingColumn): void {
	const { x, width, rows, from, salt, is_racing } = column

	for (const [index, y] of rows.entries()) {
		const line = from + index
		const text = listing_line(line, salt).padEnd(width).slice(0, width)

		put(grid, { y, x }, text, line_style(line, index === rows.length - 1 && is_racing))
	}
}

// Listings racing side by side: column k starts on line `line_of(k)`, salted `salt + k * salt_step`.
interface Race {
	columns: ReadonlyArray<number>
	width: number
	rows: ReadonlyArray<number>
	line_of: (column: number) => number
	salt: number
	salt_step: number
	is_racing: boolean
}

function race_columns(grid: Grid, race: Race): void {
	for (const [index, x] of race.columns.entries()) {
		listing_column(grid, {
			x,
			width: race.width,
			rows: race.rows,
			from: race.line_of(index),
			salt: race.salt + index * race.salt_step,
			is_racing: race.is_racing,
		})
	}
}

function ticker_text(from: number): string {
	return Array.from({ length: TICKER_LINES }, (_, index) =>
		listing_line(from + index).replaceAll(/\s+/gu, ' '),
	).join(' · ')
}

// A listing's place at `tick`, from the ticks spent typing by then (`busy`): its first line, or the
// ticker's first character.
type LineAt = (busy: number, tick: number) => number

// What a listing reads to scroll: the host's layout and the state.
type ScrollView = Pick<SkynetDraw, 'api' | 's'>

// Where `line_at` puts a listing this tick, and how many lines it passes before the next.
function scroll_of({ api, s }: ScrollView, line_at: LineAt): { now: number; steps: number } {
	const now = line_at(s.busy_ticks, s.tick)
	const next = line_at(ticks_of(api.layout, s.event, s.tick + 1), s.tick + 1)

	return { now, steps: next - now }
}

// The lines of the tick's steps passed by `s.time` (`read_time`: a frame woken for a step shows it).
function passed(state: ThemeState, steps: number): number {
	return Math.floor((read_time(state.time) - state.tick) * steps)
}

// A listing on the continuous time: `line_at` at each tick; one racing more than a line a tick passes
// them one at a time across it, each at its own moment.
function scrolled(view: ScrollView, line_at: LineAt): number {
	const { now, steps } = scroll_of(view, line_at)

	return now + passed(view.s, steps)
}

// When that listing next passes a line between ticks (ticks, as `s.time`); Infinity when only on one.
function scroll_next(view: ScrollView, line_at: LineAt): number {
	const { steps } = scroll_of(view, line_at)
	const at = view.s.tick + (passed(view.s, steps) + 1) / steps

	return at < view.s.tick + 1 ? at : Infinity
}

// A raced column's first line: column k races k + 1 lines a typing tick, all a line every eight ticks.
function race_line(column: number): LineAt {
	return (busy, tick) => busy * (column + 1) + Math.floor(tick / LISTING.idle_pace)
}

// Whether a listing races between ticks: anything types, or starts typing on the next tick.
function is_racing_on({ api, s }: ScrollView): boolean {
	return ticks_of(api.layout, s.event, s.tick + 1) > s.busy_ticks
}

const run_board_theme_skynet_listing = {
	hex,
	is_racing_on,
	listing_column,
	listing_line,
	race_columns,
	race_line,
	scroll_next,
	scrolled,
	ticker_text,
}

export { run_board_theme_skynet_listing }
export type { LineAt, ListingColumn, Race, ScrollView }
