import { run_board_cut_styled } from './run-board-cut-styled'
import { run_board_demo_keys } from './run-board-demo-keys'
import { run_board_demo_switches } from './run-board-demo-switches'
import { run_board_demo_typed, type DemoSamples } from './run-board-demo-typed'
import { run_board_faint } from './run-board-faint'
import { run_board_fit, type TerminalSize } from './run-board-fit'
import { run_board_frame_pace } from './run-board-frame-pace'
import { run_board_hit_mark } from './run-board-hit-mark'
import { run_board_labels } from './run-board-labels'
import { run_board_sound_codec_variant } from './sound/run-board-sound-codec-variant'
import type { DemoKey } from './theme/host/run-board-theme-host-sample'
import type { ThemeTimeline } from './theme/host/run-board-theme-host-types'
import { run_board_theme_defs } from './theme/run-board-theme-defs'
import { run_board_theme_display } from './theme/run-board-theme-display'
import type { ThemeRun, ThemeValue } from './theme/run-board-theme-run'
import { run_board_theme_sound_demo } from './theme/run-board-theme-sound-demo'

// The footer a live board ends on in demo mode, in place of the legend and the footer under it: a
// selector of the works and what plays on them, with the live board's keys. Under a blank row, one row names the work picked and
// what plays on it, and the rows after it every key, those two lit: the works' keys on one row, what
// the other keys play and the exit on the next; either wraps, a key and its name whole, where the pane
// is narrower; a last faint row, where the pane has room for it, says the board's frame rate and what a
// frame costs. What plays is read off the run: the part playing, else the event demo mode's timeline
// holds — IDLE's is empty — while the theme's own frame says it plays. The frame keeps these rows
// however short the pane (`run-board-pinned-footer.ts`).

const {
	ARROW,
	CEILING_KEY,
	CEILING_NAME,
	DEMO_KEY,
	EVENT_OF_KEY,
	PART_OF_KEY,
	SMOOTH_KEY,
	SMOOTH_NAME,
	SOUND_KEY,
	SOUND_NAME,
	THEME_KEYS,
	effect_name,
	key_label,
	keyed,
} = run_board_demo_keys
const { VARIANT_THEME, variant } = run_board_sound_codec_variant
const { MAX_FPS, max_fps } = run_board_frame_pace
const { ceiling_stops } = run_board_demo_switches
const { THEME_VALUES } = run_board_theme_defs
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

// A work's name as the menu shows it: the name its board's header shows after `josh-`
// (`run-board-theme-display.ts`).
function name_of(value: ThemeValue): string {
	return value === '' ? NO_THEME : run_board_theme_display.display_of(value)
}

// The works a digit picks: the first keys row holds them, the letters' works start the second.
const DIGIT_COUNT = 10

// A key and what it does, the key in capitals as every footer names it (`run-board-demo-keys.ts` →
// `key_label`).
function key_item(key: string, name: string): string {
	return `${key_label(key)} ${name}`
}

// A work's key and name: the key of its place among the values, a letter in capitals; none past the
// last key.
function theme_item(value: ThemeValue): string {
	return key_item(THEME_KEYS.charAt(THEME_VALUES.indexOf(value)), name_of(value))
}

// A play key and the name of what it plays.
function play_item(key: string): string {
	return key_item(key, effect_name(key) ?? '')
}

// Each event's and each part's key and name.
const EVENT_ITEMS = new Map(
	Array.from(EVENT_OF_KEY, ([key, event]) => [event, play_item(key)] as const),
)
const PART_ITEMS = new Map(
	Array.from(PART_OF_KEY, ([key, part]) => [part, play_item(key)] as const),
)

// The works that have a key; one past the last key is not listed (`--theme` and a served menu still
// pick it).
const THEME_ITEMS = keyed(THEME_VALUES).map((value) => theme_item(value))
// The smoothness switch, lit while it is on.
const SMOOTH_ITEM = key_item(SMOOTH_KEY, SMOOTH_NAME)

// A switch that steps through stops: its key and name, and every stop, in order; its item names them
// all (`c FPS 125 60 20`), the one in force lit (`stop_lit`).
interface Stepped {
	lead: string
	stops: ReadonlyArray<string>
}

function stepped_item({ lead, stops }: Stepped): string {
	return [lead, ...stops].join(' ')
}

// The frame ceiling's stops; the codec's sound demo's key (`run-board-theme-sound-demo.ts`).
const CEILING: Stepped = {
	lead: key_item(CEILING_KEY, CEILING_NAME),
	stops: ceiling_stops().map(String),
}
const CEILING_ITEM = stepped_item(CEILING)
const SOUND_ITEM = key_item(SOUND_KEY, SOUND_NAME)
const EXIT_ITEM = key_item(DEMO_KEY, EXIT_WORD)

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
// switches, the frame ceiling's naming its stops, the codec's sound variants' where `has_sound`, and
// the exit.
function groups_of(has_sound: boolean): ReadonlyArray<ReadonlyArray<string>> {
	return [
		THEME_ITEMS.slice(0, DIGIT_COUNT),
		[
			...THEME_ITEMS.slice(DIGIT_COUNT),
			...EVENT_ITEMS.values(),
			...PART_ITEMS.values(),
			SMOOTH_ITEM,
			CEILING_ITEM,
			...(has_sound ? [SOUND_ITEM] : []),
			EXIT_ITEM,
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

// An item as the title row names it: `[key] name`; a work with no key by its name alone.
function captioned(item: string): string {
	const [key = ''] = item.split(' ', 1)

	if (key === '') return item.trimStart()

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

// The pane's width the keys wrap at, whether a click is read off them, and whether the sound variants'
// key is named.
interface FooterView {
	columns: number
	is_clickable: boolean
	has_sound: boolean
}

function keys_rows(chosen: ReadonlyArray<LitSpan>, view: FooterView): Array<string> {
	const groups = groups_of(view.has_sound)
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
	// The codec's sound variant in force (`run-board-sound-codec-variant.ts`), on the codec alone, the
	// one theme that has them; its key goes unnamed where it is not said.
	sound?: string | undefined
	// What demo mode's timeline shows on the board in no theme (`run-board-demo-typed.ts`).
	samples?: DemoSamples | undefined
	// The sound demo's sound and slot picked while it holds (`run-board-theme-sound-demo.ts`).
	sound_demo?: SoundShown | undefined
}

interface SoundShown {
	name: string
	slot: string
}

// The sound and the slot picked while the run is in the sound demo.
function sound_demo_of(run: DemoRun): SoundShown | undefined {
	const sound = run.demo?.sound

	if (sound?.is_on !== true) return undefined

	return { name: run_board_theme_sound_demo.picked_name(sound), slot: variant() }
}

// The sound variant in force where the run shows the theme that has them.
function sound_shown(value: ThemeValue): string | undefined {
	return value === VARIANT_THEME ? variant() : undefined
}

// What the footer names, none outside demo mode.
function shown_of(run: DemoRun | undefined): DemoShown | undefined {
	if (run?.demo === undefined) return undefined
	const { value, is_smooth } = run
	const effect = effect_item(run, run.demo)
	const samples = run_board_demo_typed.samples_of(run)

	const sound_demo = sound_demo_of(run)

	return {
		value,
		effect,
		is_smooth,
		fps: max_fps(),
		sound: sound_shown(value),
		samples,
		sound_demo,
	}
}

// The spans lit beside the work and what plays: the smoothness switch while on, and the frame
// ceiling's stop in force.
function switches_lit(shown: DemoShown): Array<LitSpan> {
	const smooth = shown.is_smooth === true ? [SMOOTH_ITEM] : []

	return [...smooth.map((text) => ({ text })), ...stop_lit(CEILING, String(shown.fps ?? MAX_FPS))]
}

// A key as typed shown as the footers name it: Space by its name.
const PLAY_KEY = ' '

function label_of(key: string): string {
	return key_label(key === PLAY_KEY ? 'space' : key)
}

// Several keys that do one thing and what they do (`R F SOUND`), each key marked with itself where a
// click is read, so a click on a key types it.
type KeysItem = readonly [ReadonlyArray<string>, string]

function keys_item([keys, name]: KeysItem, is_clickable: boolean): string {
	const labels = keys.map((key) =>
		is_clickable ? run_board_hit_mark.marked(key, label_of(key)) : label_of(key),
	)

	return `${labels.join(' ')} ${name}`
}

// The sound demo's keys but the sounds' and the slots' own, as its last rows name them: demo mode's
// play keys, its steps, its play, back to demo mode and the exit — as shown, and as marked for a click.
const { BACK_KEY, NEXT_KEY, PREVIOUS_KEY } = run_board_theme_sound_demo
const SOUND_DEMO_KEYS: ReadonlyArray<KeysItem> = [
	[[...EVENT_OF_KEY.keys(), ...PART_OF_KEY.keys()], 'FX'],
	[[NEXT_KEY, PREVIOUS_KEY], 'SOUND'],
	[[ARROW.up, ARROW.down], 'SLOT'],
	[[PLAY_KEY], 'PLAY'],
	[[BACK_KEY], 'DEMO'],
	[[DEMO_KEY], EXIT_WORD],
]
const SOUND_DEMO_ITEMS = SOUND_DEMO_KEYS.map((item) => keys_item(item, false))
const CLICKED_KEYS: ReadonlyMap<string, string> = new Map(
	SOUND_DEMO_KEYS.map((item) => [keys_item(item, false), keys_item(item, true)]),
)

// A slot as its row names it: its key and its name (`1 S1`).
function slot_item(slot: string): string {
	return `${slot} S${slot}`
}

const SLOT_ITEMS = run_board_theme_sound_demo.SLOTS.map((slot) => slot_item(slot))

// An item as a row shows it: as named, or marked with the key a click on it types.
type Shown = (item: string) => string

function as_named(item: string): string {
	return item
}

// A sound's name marked with its own key, so a click on it picks it and plays it.
function sound_marked(name: string): string {
	const key = run_board_theme_sound_demo.pick_key(name)

	return key === undefined ? name : run_board_hit_mark.marked(key, name)
}

function keys_marked(item: string): string {
	return CLICKED_KEYS.get(item) ?? item
}

// An item lit where it is `chosen`, else faint, shown as `shown` says.
function picked_item(item: string, chosen: string | undefined, shown: Shown): string {
	return item === chosen ? painted(GAUGE_SHADES.yellow, shown(item)) : dim(shown(item))
}

// Items in rows no wider than `room`, `chosen` lit and the rest faint, each shown as `shown` says.
function picked_rows(
	items: ReadonlyArray<string>,
	chosen: string | undefined,
	room: number,
	shown: Shown,
): Array<string> {
	return wrapped(items, room).map((row) =>
		row.map((item) => picked_item(item, chosen, shown)).join(dim(GAP)),
	)
}

// How a click is read off the sound demo's rows: a sound's name picks it, a slot's its key, every
// other key its own; none where no click is read.
function sound_marks(is_clickable: boolean): readonly [Shown, Shown, Shown] {
	return is_clickable ? [sound_marked, clickable, keys_marked] : [as_named, as_named, as_named]
}

// The sound demo's title: the sound and the slot picked. Where a click is read, a click on the sound
// types the next sound's key and one on the slot the next slot's, so either picks the next one round
// and plays it at once, as those keys do.
function sound_title(sound: SoundShown, is_clickable: boolean): string {
	const slot = `S${sound.slot}`
	const name = is_clickable ? run_board_hit_mark.marked(NEXT_KEY, sound.name) : sound.name
	const slot_text = is_clickable
		? run_board_hit_mark.marked(run_board_theme_sound_demo.next_slot(sound.slot), slot)
		: slot

	return `${INDENT}${captioned(SOUND_ITEM)}${TITLE_GAP}${name}${TITLE_GAP}${slot_text}`
}

// The sound demo's rows: under a blank row its title — the sound and the slot picked — then every
// sound with the one picked lit, every slot with the one picked lit, and its other keys.
function sound_rows(sound: SoundShown, view: FooterView): Array<string> {
	const { columns } = view
	const room = columns - LEAD.length
	const slot = slot_item(sound.slot)
	const title = sound_title(sound, view.is_clickable)
	const [names, slots, keys_shown] = sound_marks(view.is_clickable)
	const rows = [
		...picked_rows(run_board_theme_sound_demo.SOUND_NAMES, sound.name, room, names),
		...picked_rows(SLOT_ITEMS, slot, room, slots),
		...picked_rows(SOUND_DEMO_ITEMS, undefined, room, keys_shown),
	]
	const keys = rows.map((row, index) => `${dim(index === 0 ? LEAD : HANGING)}${row}`)

	return ['', title, ...keys].map((row) => clipped(row, columns))
}

// The rows a frame in demo mode ends on, none outside it; `columns` is the pane's width, unbounded where
// no pane is read. Its keys are marked for a click where one is read.
function rows_for(
	shown: DemoShown | undefined,
	columns = Infinity,
	is_clickable = false,
): Array<string> | undefined {
	if (shown === undefined) return undefined
	const view = { columns, is_clickable, has_sound: shown.sound !== undefined }

	if (shown.sound_demo !== undefined) return sound_rows(shown.sound_demo, view)
	const chosen = [theme_item(shown.value), shown.effect].filter((item) => item !== undefined)
	const title = `${INDENT}${chosen.map((item) => captioned(item)).join(TITLE_GAP)}`
	const lit_items = [...chosen.map((text) => ({ text })), ...switches_lit(shown)]
	const rows = ['', title, ...keys_rows(lit_items, view)]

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
