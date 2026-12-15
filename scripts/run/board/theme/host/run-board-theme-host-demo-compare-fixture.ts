import { gunzipSync } from 'node:zlib'
import { expect } from 'vitest'
import { run_board_theme_host_final_fixture } from './run-board-theme-host-final-fixture'
import { run_board_theme_host_fixture } from './run-board-theme-host-fixture'
import { run_board_theme_host_frame } from './run-board-theme-host-frame'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { DemoKey } from './run-board-theme-host-sample'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import type { EventKey, FinalGrid, ThemeFactory, ThemeModule } from './run-board-theme-host-types'

// The confirmed theme demo's comparators (joshuafolkken/kit#8917), handed the demo's snaps rather than
// reading them, so a theme add-on's tests run them on the snaps it carries (joshuafolkken/kit#9651):
// no file is read and no theme is looked up here. A snap is one gzipped JSON line `{ key, text }` a
// frame, its key `<theme key><event><tick>` (`run-board-theme-host-snap-fixture.ts` reads kit's).

const { HOST, snap_text } = run_board_theme_host_fixture
const { frame_of, part_frame_of } = run_board_theme_host_final_fixture
const { part_of } = run_board_theme_host_frame
const { GAP_TICKS, NORMAL_FROM } = run_board_theme_host_state
const { code_points } = run_board_theme_host_grid
const { edge, level_spot } = HOST.layout

const SNAP_KEY = /^(?<theme>\d)(?<event>[a-z])(?<tick>\d+)$/u
const CHECK_EVENTS: ReadonlyArray<DemoKey> = ['i', 'p', 'r', 'n', 'o', 'x']
const DEMO_KEYS: ReadonlySet<string> = new Set(CHECK_EVENTS)
// §2: the demo left-aligned the level in an 18-column spot, so the columns a level of up to this width
// moves across differ.
const LEVEL_REACH = 24
const BLANK = ' '

interface DemoSnap {
	key: string
	theme: number
	event: DemoKey
	tick: number
	text: string
}

interface SnapMismatch {
	key: string
	expected: string
	actual: string
}

// What a theme's snaps leave out of the comparison: the text of snap `key` with the cells a port
// draws as its own (blanked alike in the demo's and the port's).
type SnapMask = (key: string, text: string) => string

interface LevelPlace {
	key: string
	end: number
}

function is_demo_key(value: string): value is DemoKey {
	return DEMO_KEYS.has(value)
}

function snap_of(line: string): DemoSnap {
	const { key, text } = JSON.parse(line) as { key: string; text: string }
	const groups = SNAP_KEY.exec(key)?.groups ?? {}
	const event = groups['event'] ?? ''

	if (!is_demo_key(event)) throw new Error(`Not a demo snap key: ${key}`)

	return { key, theme: Number(groups['theme']), event, tick: Number(groups['tick']), text }
}

// The snaps a gzipped JSON-lines file holds, in its order.
function snaps_of(gzipped: Uint8Array): Array<DemoSnap> {
	return gunzipSync(gzipped)
		.toString('utf8')
		.split('\n')
		.filter((line) => line !== '')
		.map((line) => snap_of(line))
}

// A theme built for the demo's board.
function theme_of(factory: ThemeFactory): ThemeModule {
	return factory(HOST.api)
}

// The frame of `event` at `tick` on the demo's board: an opening or ending drawn over the idle board.
function frame_at(theme: ThemeModule, event: DemoKey, tick: number): FinalGrid {
	const timeline = HOST.events[event]

	if (timeline.part) return part_frame_of(theme, HOST.api, timeline.part, tick)

	return frame_of(theme, HOST.api, timeline, tick)
}

function unmasked(_key: string, text: string): string {
	return text
}

// Each of `snaps` that `factory`'s frame differs from, both masked by `mask`.
function snap_mismatches(
	factory: ThemeFactory,
	snaps: ReadonlyArray<DemoSnap>,
	mask: SnapMask = unmasked,
): Array<SnapMismatch> {
	const theme = theme_of(factory)
	const compared = snaps.map(({ key, event, tick, text }) => ({
		key,
		expected: mask(key, text),
		actual: mask(key, snap_text(frame_at(theme, event, tick))),
	}))

	return compared.filter(({ expected, actual }) => expected !== actual)
}

// Every one of `snaps` is the frame `factory` draws, character for character. On a mismatch the first
// differing frame shows as a diff, its message naming every differing key.
function expect_demo_snaps(
	factory: ThemeFactory,
	snaps: ReadonlyArray<DemoSnap>,
	mask: SnapMask = unmasked,
): void {
	const mismatches = snap_mismatches(factory, snaps, mask)
	const keys = mismatches.map(({ key }) => key)
	const [first] = mismatches

	expect(snaps.length).toBeGreaterThan(0)

	if (first) {
		const counted = `${String(keys.length)} of ${String(snaps.length)}`
		const message = `demo snap ${first.key}: ${counted} differ (${keys.join(' ')})`

		expect(first.actual, message).toBe(first.expected)
	}

	expect(keys).toStrictEqual([])
}

function last_of(theme: ThemeModule, event: EventKey): number {
	return theme.lasts?.[event] ?? HOST.events[event].last
}

// The demo's DEMO_CHECK ticks of `event`: an event for its length and the normal display after it
// (counted from NORMAL_FROM), an opening or ending for its own ticks.
function check_ticks(theme: ThemeModule, event: DemoKey): Array<number> {
	const { part } = HOST.events[event]

	if (part) {
		return Array.from({ length: part_of(theme, HOST.layout, part).ticks }, (_, tick) => tick)
	}

	if (event === 'o' || event === 'x') return []
	const last = last_of(theme, event)

	return Array.from({ length: last + GAP_TICKS }, (_, step) =>
		step < last ? step : NORMAL_FROM + step - last,
	)
}

// What is wrong with a frame's size: it is the screen's rows by its columns.
function size_problem(frame: FinalGrid): string | undefined {
	if (frame.length !== HOST.layout.h) return `${String(frame.length)} rows`
	const wrong = frame.findIndex((row) => row.length !== HOST.layout.w)

	return wrong === -1 ? undefined : `row ${String(wrong)} is ${String(frame[wrong]?.length)} cells`
}

function built(theme: ThemeModule, event: DemoKey, tick: number): FinalGrid {
	try {
		return frame_at(theme, event, tick)
	} catch (error) {
		throw new Error(`frame ${event}${String(tick)} threw`, { cause: error })
	}
}

// The demo's DEMO_CHECK: every frame of every event built, each the screen's size exactly.
function event_problems(theme: ThemeModule, event: DemoKey): Array<string> {
	const problems: Array<string> = []

	for (const tick of check_ticks(theme, event)) {
		const problem = size_problem(built(theme, event, tick))

		if (problem) problems.push(`${event}${String(tick)}: ${problem}`)
	}

	return problems
}

function check_problems(factory: ThemeFactory): Array<string> {
	const theme = theme_of(factory)

	return CHECK_EVENTS.flatMap((event) => event_problems(theme, event))
}

function expect_demo_check(factory: ThemeFactory): void {
	expect(check_problems(factory)).toStrictEqual([])
}

// `row` with its columns `from` up to `to` blank, counted in code points.
function blank_columns(row: string, from: number, to: number): string {
	const cells = code_points(row.padEnd(to, BLANK))

	return cells.map((cell, x) => (x >= from && x < to ? BLANK : cell)).join('')
}

function rows_mapped(text: string, map: (row: string, y: number) => string): string {
	return text
		.split('\n')
		.map((row, y) => map(row, y))
		.join('\n')
}

// The columns a level display moves across: on the level spot's row (where an opening drawing over
// it hides the level, the rule's fill still reaches further left) and on every other row that shows
// the work's level `label` (an opening or ending moving the rule).
function level_moved(label: RegExp): SnapMask {
	return (_key, text) =>
		rows_mapped(text, (row, y) =>
			y === level_spot.y || label.test(row) ? blank_columns(row, edge - LEVEL_REACH, edge) : row,
		)
}

// The column after the level `label`'s last character on `row`, counted in code points.
function level_end(row: string, label: RegExp): number | undefined {
	const match = label.exec(row)

	return match ? code_points(row.slice(0, match.index + match[0].length)).length : undefined
}

// Where the level `label` ends on each of `factory`'s frames at the ticks of `snaps` that show it.
function level_places(
	factory: ThemeFactory,
	snaps: ReadonlyArray<DemoSnap>,
	label: RegExp,
): Array<LevelPlace> {
	const theme = theme_of(factory)

	return snaps.flatMap(({ key, event, tick }) => {
		const rows = snap_text(frame_at(theme, event, tick)).split('\n')

		return rows
			.map((row) => level_end(row, label))
			.filter((end) => end !== undefined)
			.map((end) => ({ key, end }))
	})
}

// §2: on every frame that shows it, the level display's last character is the rule's last column.
function expect_level_at_edge(
	factory: ThemeFactory,
	snaps: ReadonlyArray<DemoSnap>,
	label: RegExp,
): void {
	const places = level_places(factory, snaps, label)

	expect(places.length).toBeGreaterThan(0)
	expect(places.filter(({ end }) => end !== edge)).toStrictEqual([])
}

const run_board_theme_host_demo_compare_fixture = {
	CHECK_EVENTS,
	blank_columns,
	check_problems,
	check_ticks,
	expect_demo_check,
	expect_demo_snaps,
	expect_level_at_edge,
	frame_at,
	last_of,
	level_moved,
	rows_mapped,
	snap_mismatches,
	snaps_of,
	theme_of,
}

export { run_board_theme_host_demo_compare_fixture }
export type { DemoSnap, SnapMask, SnapMismatch }
