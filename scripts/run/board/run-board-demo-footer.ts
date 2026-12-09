import { run_board_cut_styled } from './run-board-cut-styled'
import { run_board_demo_keys } from './run-board-demo-keys'
import { run_board_demo_switches } from './run-board-demo-switches'
import { run_board_demo_typed, type DemoSamples } from './run-board-demo-typed'
import { run_board_faint } from './run-board-faint'
import { run_board_fit, type TerminalSize } from './run-board-fit'
import { run_board_frame_pace } from './run-board-frame-pace'
import { run_board_hit_mark } from './run-board-hit-mark'
import { run_board_labels } from './run-board-labels'
import { run_board_sound_codec_reverb } from './sound/run-board-sound-codec-reverb'
import type { DemoKey } from './theme/host/run-board-theme-host-sample'
import type { ThemeTimeline } from './theme/host/run-board-theme-host-types'
import { run_board_theme_run, type ThemeRun, type ThemeValue } from './theme/run-board-theme-run'

// The footer a live board ends on in demo mode, in place of the legend and the footer under it: a
// selector of the works and what plays on them, with the live board's keys. Under a blank row, one row names the work picked and
// what plays on it, and the rows after it every key, those two lit: the works' keys on one row, what
// the other keys play and the exit on the next; either wraps, a key and its name whole, where the pane
// is narrower; a last faint row, where the pane has room for it, says the board's frame rate and what a
// frame costs. What plays is read off the run: the part playing, else the event demo mode's timeline
// holds — IDLE's is empty — while the theme's own frame says it plays. The frame keeps these rows
// however short the pane (`run-board-pinned-footer.ts`).

const {
	CEILING_KEY,
	CEILING_NAME,
	DEMO_KEY,
	EVENT_OF_KEY,
	PART_OF_KEY,
	REVERB_KEY,
	REVERB_NAME,
	SMOOTH_KEY,
	SMOOTH_NAME,
	THEME_KEYS,
	effect_name,
} = run_board_demo_keys
const { REVERB_STOPS, REVERB_THEME, letter_of, reverb } = run_board_sound_codec_reverb
const { MAX_FPS, max_fps } = run_board_frame_pace
const { ceiling_stops } = run_board_demo_switches
const { THEME_VALUES } = run_board_theme_run
const { GAUGE_SHADES, painted } = run_board_labels
const INDENT = '  '
const LEAD = `${INDENT}KEYS${INDENT}`
const HANGING = ' '.repeat(LEAD.length)
const GAP_WIDTH = 3
const GAP = ' '.repeat(GAP_WIDTH)
// What no theme, the first value, is called, and what `/` does here.
const NO_THEME = 'none'
const EXIT_WORD = 'EXIT'
const TITLE_GAP = ' - '
// The event whose timeline fills each channel; the one that fills none is IDLE.
const CHANNEL_EVENTS: ReadonlyArray<readonly ['notice' | 'progress' | 'row', PlayedEvent]> = [
	['notice', 'n'],
	['progress', 'p'],
	['row', 'r'],
]
const IDLE_EVENT: PlayedEvent = 'i'

// The demo's events a key of demo mode plays.
type PlayedEvent = Extract<DemoKey, 'i' | 'n' | 'p' | 'r'>
type DemoRun = ThemeRun
type DemoMode = NonNullable<ThemeRun['demo']>

function name_of(value: ThemeValue): string {
	return value === '' ? NO_THEME : value
}

// The works a digit picks: the first keys row holds them, the letters' works start the second.
const DIGIT_COUNT = 10

// A work's key and name: the key of its place among the values, a letter in capitals.
function theme_item(value: ThemeValue): string {
	const key = THEME_KEYS.charAt(THEME_VALUES.indexOf(value)).toUpperCase()

	return `${key} ${name_of(value)}`
}

// A play key and the name of what it plays.
function play_item(key: string): string {
	return `${key} ${effect_name(key) ?? ''}`
}

// Each event's and each part's key and name.
const EVENT_ITEMS = new Map(
	Array.from(EVENT_OF_KEY, ([key, event]) => [event, play_item(key)] as const),
)
const PART_ITEMS = new Map(
	Array.from(PART_OF_KEY, ([key, part]) => [part, play_item(key)] as const),
)

const THEME_ITEMS = THEME_VALUES.map((value) => theme_item(value))
// The smoothness switch, lit while it is on.
const SMOOTH_ITEM = `${SMOOTH_KEY} ${SMOOTH_NAME}`

// A switch that steps through stops: its key and name, and every stop, in order; its item names them
// all (`c FPS 125 60 20`), the one in force lit (`stop_lit`).
interface Stepped {
	lead: string
	stops: ReadonlyArray<string>
}

function stepped_item({ lead, stops }: Stepped): string {
	return [lead, ...stops].join(' ')
}

// The frame ceiling's stops, and the codec reverb's by their letters (`r REVERB N L M S`).
const CEILING: Stepped = {
	lead: `${CEILING_KEY} ${CEILING_NAME}`,
	stops: ceiling_stops().map(String),
}
const REVERB: Stepped = { lead: `${REVERB_KEY} ${REVERB_NAME}`, stops: REVERB_STOPS.map(letter_of) }
const CEILING_ITEM = stepped_item(CEILING)
const REVERB_ITEM = stepped_item(REVERB)

// A part of a keys row lit: `text`, right after `after` where that is said, else its first place.
interface LitSpan {
	text: string
	after?: string
}

// The stop in force lit within a stepped switch's item, found right after the stops before it, so a
// stop that is the start of another (`6`, `60`) is never taken for it; none where it is no stop.
function stop_lit({ lead, stops }: Stepped, stop: string): Array<LitSpan> {
	const at = stops.indexOf(stop)

	if (at === -1) return []

	return [{ text: stop, after: `${[lead, ...stops.slice(0, at)].join(' ')} ` }]
}

// Every key and what it does, in two groups, each starting a row of its own at every width: the works
// a digit picks, then the works a letter picks, what a key plays — the events, the parts — the
// switches, the frame ceiling's naming its stops, the codec reverb's where `has_reverb`, and the exit.
function groups_of(has_reverb: boolean): ReadonlyArray<ReadonlyArray<string>> {
	return [
		THEME_ITEMS.slice(0, DIGIT_COUNT),
		[
			...THEME_ITEMS.slice(DIGIT_COUNT),
			...EVENT_ITEMS.values(),
			...PART_ITEMS.values(),
			SMOOTH_ITEM,
			CEILING_ITEM,
			...(has_reverb ? [REVERB_ITEM] : []),
			`${DEMO_KEY} ${EXIT_WORD}`,
		],
	]
}

// The event a demo timeline is: the one whose channel it fills.
function event_of(timeline: ThemeTimeline): PlayedEvent {
	const filled = CHANNEL_EVENTS.find(([channel]) => timeline[channel].length > 0)

	return filled?.[1] ?? IDLE_EVENT
}

// Whether the run shows the board in no theme moving smoothly, which types demo mode's events.
function is_typed_plain(run: DemoRun): boolean {
	return run.value === '' && run.is_smooth
}

// What plays: on the board in no theme moving smoothly the event of demo mode's timeline, which it shows
// as its own (`run-board-demo-typed.ts`); nothing but IDLE where no theme is built over the board; the
// part while one plays; else the event of demo mode's timeline, until the theme's own frame of it said
// its play is over (`ThemeModule.playing`, told through `run_board_theme_run.demo_over`).
function effect_item(run: DemoRun, demo: DemoMode): string | undefined {
	if (is_typed_plain(run)) return EVENT_ITEMS.get(event_of(demo.timeline))
	if (run.built === undefined) return EVENT_ITEMS.get(IDLE_EVENT)
	if (run.part !== undefined) return PART_ITEMS.get(run.part.name)

	return EVENT_ITEMS.get(demo.over === demo.timeline ? IDLE_EVENT : event_of(demo.timeline))
}

// An item as the title row names it: `[key] name`.
function captioned(item: string): string {
	const [key = ''] = item.split(' ', 1)

	return `[${key}]${item.slice(key.length)}`
}

function joined(items: ReadonlyArray<string>): string {
	return items.join(GAP)
}

// The items in rows no wider than `room`, each item whole; an item wider than `room` has a row to itself.
function wrapped(items: ReadonlyArray<string>, room: number): Array<Array<string>> {
	const rows: Array<Array<string>> = []

	for (const item of items) {
		const last = rows.at(-1)

		if (last === undefined || joined([...last, item]).length > room) rows.push([item])
		else last.push(item)
	}

	return rows
}

// Text faint; none holding nothing but a click's marks, so a clickable row draws as the plain one.
function dim(text: string): string {
	return run_board_hit_mark.unmarked(text) === '' ? text : run_board_faint.faint(text)
}

// Where a span to light starts in a row, -1 where the row does not hold it.
function lit_at(row: string, { text, after }: LitSpan): number {
	if (after === undefined) return row.indexOf(text)
	const lead = row.indexOf(after)

	return lead === -1 || !row.startsWith(text, lead + after.length) ? -1 : lead + after.length
}

// A keys row faint, those of `chosen` it holds lit, left to right — the second row may hold both a
// work and what plays on it.
function lit(row: string, chosen: ReadonlyArray<LitSpan>): string {
	const spans = chosen
		.map((span) => ({ at: lit_at(row, span), text: span.text }))
		.filter(({ at }) => at >= 0)
		.toSorted((first, second) => first.at - second.at)
	let [out, from] = ['', 0]

	for (const { at, text } of spans) {
		out += `${dim(row.slice(from, at))}${painted(GAUGE_SHADES.yellow, text)}`
		from = at + text.length
	}

	return `${out}${dim(row.slice(from))}`
}

// A row kept within the pane: one wider than it would wrap and take two of the pane's rows.
function clipped(row: string, columns: number): string {
	return run_board_fit.width_of(row) > columns ? run_board_cut_styled.cut_styled(row, columns) : row
}

// An item a click picks as its key does (joshuafolkken/kit#9191): the key it is named by, as typed.
function clickable(item: string): string {
	return run_board_hit_mark.marked(item.charAt(0).toLowerCase(), item)
}

// The pane's width the keys wrap at, whether a click is read off them, and whether the reverb's key is
// named.
interface FooterView {
	columns: number
	is_clickable: boolean
	has_reverb: boolean
}

function keys_rows(chosen: ReadonlyArray<LitSpan>, view: FooterView): Array<string> {
	const groups = groups_of(view.has_reverb)
	const rows = groups.flatMap((group) => wrapped(group, view.columns - LEAD.length))
	const shown = view.is_clickable ? rows.map((row) => row.map((item) => clickable(item))) : rows

	return shown.map((row, index) => lit(`${index === 0 ? LEAD : HANGING}${joined(row)}`, chosen))
}

// joshuafolkken/kit#9182: what demo mode's footer names — the work shown and what plays on it — read off
// a run (`run-board-tick-draw.ts` → `demo_of`).
interface DemoShown {
	value: ThemeValue
	effect?: string | undefined
	// Whether the effects move between ticks (`ThemeRun.is_smooth`); off where it is not said.
	is_smooth?: boolean
	// The frame ceiling in force (`run-board-frame-pace.ts` → `max_fps`); the configured one where it is
	// not said.
	fps?: number
	// The codec reverb's strength in force (`run-board-sound-codec-reverb.ts`), on the codec alone, the
	// one theme it reverbs; its key goes unnamed where it is not said.
	reverb?: string | undefined
	// What demo mode's timeline shows on the board in no theme (`run-board-demo-typed.ts`).
	samples?: DemoSamples | undefined
}

// The reverb in force where the run shows the theme it reverbs.
function reverb_shown(value: ThemeValue): string | undefined {
	return value === REVERB_THEME ? reverb() : undefined
}

// What the footer names, none outside demo mode.
function shown_of(run: DemoRun | undefined): DemoShown | undefined {
	if (run?.demo === undefined) return undefined
	const { value, is_smooth } = run
	const effect = effect_item(run, run.demo)
	const samples = run_board_demo_typed.samples_of(run)

	return { value, effect, is_smooth, fps: max_fps(), reverb: reverb_shown(value), samples }
}

// The spans lit beside the work and what plays: the smoothness switch while on, the frame ceiling's
// stop in force, and the reverb's where it is said.
function switches_lit(shown: DemoShown): Array<LitSpan> {
	const smooth = shown.is_smooth === true ? [SMOOTH_ITEM] : []
	const reverb_lit = shown.reverb === undefined ? [] : stop_lit(REVERB, letter_of(shown.reverb))

	return [
		...smooth.map((text) => ({ text })),
		...stop_lit(CEILING, String(shown.fps ?? MAX_FPS)),
		...reverb_lit,
	]
}

// The rows a frame in demo mode ends on, none outside it; `columns` is the pane's width, unbounded where
// no pane is read. Its keys are marked for a click where one is read.
function rows_for(
	shown: DemoShown | undefined,
	columns = Infinity,
	is_clickable = false,
): Array<string> | undefined {
	if (shown === undefined) return undefined
	const chosen = [theme_item(shown.value), shown.effect].filter((item) => item !== undefined)
	const title = `${INDENT}${chosen.map((item) => captioned(item)).join(TITLE_GAP)}`
	const lit_items = [...chosen.map((text) => ({ text })), ...switches_lit(shown)]
	const has_reverb = shown.reverb !== undefined
	const rows = ['', title, ...keys_rows(lit_items, { columns, is_clickable, has_reverb })]

	return rows.map((row) => clipped(row, columns))
}

// The rows a run in demo mode ends its frame on, none outside it.
function rows_of(
	run: DemoRun | undefined,
	columns = Infinity,
	is_clickable = false,
): Array<string> | undefined {
	return rows_for(shown_of(run), columns, is_clickable)
}

// `rows` and, faint and cut to the pane's width, the stat row `stat` under them — what the board says
// of its own frames (`run_board_timing_frames.live_text`); given up first where the pane, read as
// `size`, has no row past `rows` for it, so the title and the keys stay.
function with_stat(rows: ReadonlyArray<string>, stat: string, size?: TerminalSize): Array<string> {
	if (size !== undefined && size.rows <= rows.length) return [...rows]

	return [...rows, clipped(dim(`${INDENT}${stat}`), size?.columns ?? Infinity)]
}

const run_board_demo_footer = { rows_for, rows_of, shown_of, with_stat }

export { run_board_demo_footer }
export type { DemoShown }
