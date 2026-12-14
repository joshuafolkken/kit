import { expect } from 'vitest'
import { run_board_theme_codec_context } from './codec/run-board-theme-codec-context'
import { run_board_theme_codec_face_cells } from './codec/run-board-theme-codec-face-cells'
import { run_board_theme_codec_field } from './codec/run-board-theme-codec-field'
import { run_board_theme_flux_fixture } from './flux/run-board-theme-flux-fixture'
import { run_board_theme_host_fixture } from './host/run-board-theme-host-fixture'
import { run_board_theme_host_grid } from './host/run-board-theme-host-grid'
import {
	run_board_theme_host_snap_fixture,
	type SnapMask,
} from './host/run-board-theme-host-snap-fixture'
import type { ThemeFactory } from './host/run-board-theme-host-types'
import { run_board_theme_wopr_fixture } from './wopr/run-board-theme-wopr-fixture'

// joshuafolkken/kit#8917: the differences from the confirmed theme demo the user decided after it
// (the Issue's last comment, the confirmed specification's §2 and §4). Each is a narrow allowance a
// theme's demo comparison names: the cells it leaves out of the comparison are blanked alike in the
// demo's snap and the port's frame, and a positive check holds what kit draws there instead.

const { HOST, snap_text } = run_board_theme_host_fixture
const { demo_snaps, frame_at, theme_of } = run_board_theme_host_snap_fixture
const { area_end, area_top, edge, level_spot } = HOST.layout
const { code_points } = run_board_theme_host_grid
const { WOPR } = run_board_theme_wopr_fixture
const FLUX = run_board_theme_flux_fixture.CONTEXT
const { BUST } = run_board_theme_codec_face_cells

// §2: every work's level display ends at the rule's right end, the rule filling its left. The demo
// left-aligned it in an 18-column spot, so the columns a level of up to this width moves across
// differ.
const LEVEL_REACH = 24
const BLANK = ' '
const SNAP_KEY = /^\d(?<event>[a-z])\d+$/u
// flux's three time circuits, two rows apart in the area.
const CIRCUITS = 3
const CIRCUIT_APART = 2
const HEADER_FIRST = 1
const HEADER_BELOW = 2

function event_of(key: string): string {
	return SNAP_KEY.exec(key)?.groups?.['event'] ?? ''
}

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

// Whole rows `rows` of the snaps of the events named in `events` (a snap key's event letter).
function rows_redrawn(events: string, rows: ReadonlyArray<number>): SnapMask {
	return (key, text) => {
		if (!events.includes(event_of(key))) return text

		return rows_mapped(text, (row, y) => (rows.includes(y) ? '' : row))
	}
}

function blank_cells(row: string, cells: ReadonlyArray<{ x: number }>): string {
	let masked = row

	for (const { x } of cells) masked = blank_columns(masked, x, x + 1)

	return masked
}

function cells_blanked(text: string, cells: ReadonlyArray<{ y: number; x: number }>): string {
	return rows_mapped(text, (row, y) =>
		blank_cells(
			row,
			cells.filter((cell) => cell.y === y),
		),
	)
}

// The cells `cells` of the snaps of the events named in `events`.
function cells_changed(events: string, cells: ReadonlyArray<{ y: number; x: number }>): SnapMask {
	return (key, text) => (events.includes(event_of(key)) ? cells_blanked(text, cells) : text)
}

// The cells `cells` of the snaps named in `keys`: frames of an event the user re-drew in part.
function cells_named(
	keys: ReadonlyArray<string>,
	cells: ReadonlyArray<{ y: number; x: number }>,
): SnapMask {
	return (key, text) => (keys.includes(key) ? cells_blanked(text, cells) : text)
}

function masks_of(...masks: ReadonlyArray<SnapMask>): SnapMask {
	return (key, text) => {
		let masked = text

		for (const mask of masks) masked = mask(key, masked)

		return masked
	}
}

// flux's time circuits read in the film's form (`run-board-theme-flux-circuit-form.ts`) and its speed
// line cut to a tenth (`readout_of`): the panel's readout columns, left of the figure — each circuit's
// clock under its label, two rows apart, and the speed on the area's last row.
const FLUX_READOUT_ROWS = [
	...Array.from({ length: CIRCUITS }, (_, index) => area_top + CIRCUIT_APART * (index + 1)),
	area_end,
]
const FLUX_READOUT_CELLS = FLUX_READOUT_ROWS.flatMap((y) =>
	Array.from({ length: FLUX.figure.column - HOST.layout.px }, (_, index) => ({
		y,
		x: HOST.layout.px + index,
	})),
)
// codec's small radar inside its frame, where the IDLE cardboard-box skit plays (the player ▣ under
// the box, the guard walking in; the user's look, 2026-12-13). `run-board-theme-codec-box.test.ts`
// and `run-board-theme-codec-radar.test.ts` hold what kit draws there.
const CODEC_RADAR = run_board_theme_codec_context.codec_of(HOST.api).small_radar
const FRAME_SIDES = 2
const CODEC_RADAR_CELLS = Array.from({ length: CODEC_RADAR.h - FRAME_SIDES }, (_row, row) =>
	Array.from({ length: CODEC_RADAR.w - FRAME_SIDES }, (_cell, index) => ({
		y: CODEC_RADAR.y + 1 + row,
		x: CODEC_RADAR.x + 1 + index,
	})),
).flat()
// codec's two bust portraits at either end of the panel's rows (`run-board-theme-codec-talk.ts`,
// `panel_faces`), each `BUST.columns` wide, from the area's second row to its last.
const CODEC_PORTRAIT_XS = [HOST.layout.px, edge - BUST.columns]
const CODEC_PORTRAIT_CELLS = Array.from({ length: area_end - area_top }, (_row, row) =>
	CODEC_PORTRAIT_XS.flatMap((left) =>
		Array.from({ length: BUST.columns }, (_cell, index) => ({
			y: area_top + 1 + row,
			x: left + index,
		})),
	),
).flat()
// The PROGRESS call snaps whose portraits differ from the demo's: opening from a strip, the
// three-shape mouth.
const CODEC_PORTRAIT_SNAPS = ['4p12', '4p30', '4p130']
// The ROW item-pickup label on the free row over the boxes (`run-board-theme-codec-field.ts`,
// `pickup_label`): the lane count at the left edge and the new lane's number over PICKED UP, from
// the line's first column to the name's last. The demo left the row clear.
const CODEC_PICKUP_CELLS = run_board_theme_codec_field.pickup_cells(
	run_board_theme_codec_context.codec_of(HOST.api),
)
// The ROW snaps that show the label, before its name leaves.
const CODEC_PICKUP_SNAPS = ['4r12', '4r30', '4r60']
// The header rows under the first, where trace's NOTICE rain falls (the demo left them clear).
const TRACE_HEADER_ROWS = [HEADER_FIRST, HEADER_BELOW]

const LEVELS = {
	trace: /TRACE [■-]{5}/u,
	codec: /CAUTION \d+\.\d+/u,
	nixie: /[αβ] ATTRACTOR FIELD|WORLD LINE SHIFTING…/u,
	skynet: /THREAT: [A-Z]+/u,
	magi: /CONDITION [A-Z]+|MAGI DELIBERATING|POWER CUT|RESULT \d\/3 PASSED/u,
} as const

// joshuafolkken/kit#9137: wopr's code not yet locked changes on every tick, as measured on the film
// (the demo changed it every other tick): the rules' dashes running code and the PROGRESS strip's
// three letters. `run-board-theme-wopr-idle.test.ts` holds what kit draws there.
const WOPR_STRIP_LETTERS = 3
const WOPR_CODE_CELLS = [
	...WOPR.rule_cells,
	...Array.from({ length: WOPR_STRIP_LETTERS }, (_, index) => ({
		y: level_spot.y,
		x: WOPR.strip_x + index,
	})),
]

// joshuafolkken/kit#9137: the NOTICE's alarm beacon turns across the header's first row, and the
// WINNER table pages through the 18 confirmed strategy names (the demo had others).
// `run-board-theme-wopr-alarm.test.ts` and `run-board-theme-wopr-scenario-data.test.ts` hold them.
const WOPR_WINNER_W = 7
const WOPR_BEACON_CELLS = Array.from({ length: HOST.layout.head_top.w }, (_, index) => ({
	y: 0,
	x: HOST.layout.head_top.x + index,
}))
const WOPR_NAME_CELLS = Array.from({ length: WOPR.bottom - WOPR.sky }, (_row, row) =>
	Array.from({ length: WOPR.table.w - WOPR_WINNER_W }, (_cell, index) => ({
		y: WOPR.sky + 1 + row,
		x: WOPR.table.x + index,
	})),
).flat()

// The skynet texts the films replaced, and the gap each leaves to the next column: a listing line's
// mnemonic (sixteen now, the header's marquee's cut ones too), the data labels, the analysis mode, the response list and the ROW's
// confirmation. `run-board-theme-skynet-data.test.ts` holds what kit draws there.
const SKYNET_TEXTS = [
	/\b[A-Z]{3}(?= [#$])/gu,
	/(?<=[\dA-F]{4} )[A-Z]{3}\b/gu,
	/\b(?:RNGE?|AZM|ELV|VEL|TMP|TSPD|HPWR|SIZE|CODE) \d{4} */gu,
	/(?<=ANALYSIS: )(?:SCAN MODE|ACQUIRING|ASSESSING|TRACKING|LOCKING ON|MATCH MODE|LOCKED|COMPLETE) */gu,
	/(?:RETRY THE GATE|MERGE NOW|PARK THE LANE|REVERT AND REFILE|YES\/NO|OR WHAT\?|GO AWAY|PLEASE COME BACK LATER|ASK THE HUMAN) */gu,
	/ ID CONFIRMED |IDENT POSITIVE/gu,
]

function texts_replaced(text: string): string {
	let masked = text

	for (const pattern of SKYNET_TEXTS) masked = masked.replaceAll(pattern, '#')

	return masked
}

// Whole snaps of the events named in `events`: an opening or ending the user replaced.
function snaps_redrawn(events: string): SnapMask {
	return (key, text) => (events.includes(event_of(key)) ? '' : text)
}

// The snaps named in `keys`: one frame of an event the user re-timed, the rest of it kept.
function snaps_named(keys: ReadonlyArray<string>): SnapMask {
	return (key, text) => (keys.includes(key) ? '' : text)
}

const ALLOWANCES = {
	wopr: masks_of(
		cells_changed('prn', WOPR_CODE_CELLS),
		cells_changed('n', [...WOPR_BEACON_CELLS, ...WOPR_NAME_CELLS]),
	),
	// §4 trace: the gauge on the rule's right end; the NOTICE rain over all but the blinking spots.
	trace: masks_of(level_moved(LEVELS.trace), rows_redrawn('n', TRACE_HEADER_ROWS)),
	// flux: the time circuits in the film's form and the speed cut to a tenth; the NOTICE, OPENING and
	// ENDING re-timed to their sounds (the user's look, 2026-12-07), each held by its own tests
	// (`run-board-theme-flux-motion.test.ts`, `run-board-theme-flux-parts.test.ts`).
	flux: masks_of(cells_changed('ipr', FLUX_READOUT_CELLS), snaps_redrawn('nox')),
	// codec: the NOTICE, OPENING and ENDING re-timed to the sounds rebuilt from the user's clips, and
	// the PROGRESS call shutting to a line as it ends (4p150), each held by its own tests
	// (`run-board-theme-codec-alert.test.ts`, `-opening.test.ts`, `-over.test.ts`, `-talk.test.ts`),
	// and the IDLE box skit inside the small radar. The call's portraits opening from a strip in 0.2 s
	// and the three-shape talking mouth, inside the two portrait boxes of the call snaps that show
	// them (the user's look, 「C1 OK」 2026-12-14), held by `run-board-theme-codec-talk.test.ts`
	// ("opens the portraits from a strip …", "talks in three mouth shapes …") and
	// `run-board-theme-codec-face-fit.test.ts` ("draws only the strip's rows …", "draws each mouth
	// shape apart"). The ROW item-pickup label, a "LANES X n" line and the new lane's number (the
	// user's request 2026-12-13, Q7 and Q8 plan A: keep the PICKED UP box and add the label; approved on
	// sight the same day, "everything up to here is OK"), held by `run-board-theme-codec-field.test.ts` ("shows the item-pickup label …").
	codec: masks_of(
		level_moved(LEVELS.codec),
		snaps_redrawn('nox'),
		snaps_named(['4p150']),
		cells_changed('ipr', CODEC_RADAR_CELLS),
		cells_named(CODEC_PORTRAIT_SNAPS, CODEC_PORTRAIT_CELLS),
		cells_named(CODEC_PICKUP_SNAPS, CODEC_PICKUP_CELLS),
	),
	// The level's own text, which the opening's digit noise may half cover.
	nixie: level_moved(/ATTRACTOR FIELD|WORLD LINE/u),
	// The films' texts, reboot (opening) and shutdown (ending), each part held by its own tests
	// (`run-board-theme-skynet-reroute.test.ts`, `run-board-theme-skynet-ending.test.ts`).
	skynet: masks_of(
		level_moved(LEVELS.skynet),
		(_key, text) => texts_replaced(text),
		snaps_redrawn('ox'),
	),
	magi: level_moved(LEVELS.magi),
} as const

interface LevelPlace {
	key: string
	end: number
}

// The column after the level `label`'s last character on `row`, counted in code points.
function level_end(row: string, label: RegExp): number | undefined {
	const match = label.exec(row)

	return match ? code_points(row.slice(0, match.index + match[0].length)).length : undefined
}

// Where the level `label` ends on each of the work's frames at the demo's snap ticks that show it.
function level_places(factory: ThemeFactory, theme_key: number, label: RegExp): Array<LevelPlace> {
	const theme = theme_of(factory)

	return demo_snaps(theme_key).flatMap(({ key, event, tick }) => {
		const rows = snap_text(frame_at(theme, event, tick)).split('\n')

		return rows
			.map((row) => level_end(row, label))
			.filter((end) => end !== undefined)
			.map((end) => ({ key, end }))
	})
}

// §2: on every frame that shows it, the level display's last character is the rule's last column.
function expect_level_at_edge(factory: ThemeFactory, theme_key: number, label: RegExp): void {
	const places = level_places(factory, theme_key, label)

	expect(places.length).toBeGreaterThan(0)
	expect(places.filter(({ end }) => end !== edge)).toStrictEqual([])
}

const run_board_theme_demo_allowance_fixture = {
	ALLOWANCES,
	LEVELS,
	expect_level_at_edge,
}

export { run_board_theme_demo_allowance_fixture }
