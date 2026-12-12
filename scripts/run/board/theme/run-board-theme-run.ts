import type { KeyTaker } from '#scripts/run/board/run-board-keys'
import { run_board_repaint, type Repaint } from '#scripts/run/board/run-board-repaint'
import type { EventKind, TypingSound } from '#scripts/run/board/sound/run-board-sound-typing'
import { run_board_theme_host_frame } from './host/run-board-theme-host-frame'
import { run_board_theme_host_state } from './host/run-board-theme-host-state'
import type {
	PartName,
	ThemeApi,
	ThemeFactory,
	ThemeLayout,
	ThemeModule,
	ThemeTimeline,
} from './host/run-board-theme-host-types'
import { run_board_theme_display } from './run-board-theme-display'
import { run_board_theme_events, type BoardEvent, type Lasts } from './run-board-theme-events'
import type { HeldEvent } from './run-board-theme-held'
import type { Theme } from './run-board-theme-names'
import { run_board_theme_sound, type OpeningSound } from './run-board-theme-sound'

// A live board's theme run (joshuafolkken/kit#8917): what lasts across its redraws while the theme host
// draws it — the theme chosen (demo mode may switch it), the moment its ticks count from, the events on
// its timeline, the opening or ending playing, demo mode, the theme built for the last base and the
// board's real alert level. The layer drawn each second reads and keeps it here.

const { TICK_MS } = run_board_theme_host_state
const { part_of } = run_board_theme_host_frame
// A theme value, or none (`''`).
type ThemeValue = Theme | ''

const IDLE: ThemeTimeline = { notice: [], progress: [], row: [] }
const NO_LASTS: Lasts = {}
// The longest a leaving board's ending waits for its sound, under the preparing mark, before it plays
// without it (`play_leaving`): a quit stays prompt.
const EXIT_WAIT_MS = 1000

// The factory each theme value is drawn by; none for none.
type ThemeRegistry = (value: ThemeValue) => ThemeFactory | undefined

// The opening or ending playing, from its first moment — set on the first frame that draws it.
interface PlayingPart {
	name: PartName
	start_ms: number | undefined
	// A part a demo key plays: over once through, the board back — an ending too, which the run's own
	// holds on its last frame.
	is_once?: boolean
}

// The theme built over one base: what it was built for, the layout and helpers, the theme itself.
interface Built {
	key: string
	layout: ThemeLayout
	api: ThemeApi
	module: ThemeModule
}

// Demo mode: the timeline its keys play and the theme it was entered in.
interface DemoMode {
	timeline: ThemeTimeline
	entered: ThemeValue
	// The timeline whose play the theme's frame said is over (`demo_over`): this one once it is.
	over?: ThemeTimeline
	// The play key last played (`q` `w` `e` `a` `s` `d`), none until one is, which a served page's demo
	// buttons show pressed (joshuafolkken/kit#9182).
	effect?: string | undefined
	// The effect a demo key pressed last, waiting for its sound (`run-board-theme-demo-held.ts`).
	waiting?: DemoWaiting | undefined
	// The codec's sound demo (`run-board-theme-sound-demo.ts`): on while `r` holds it, and the place of
	// the sound picked, kept for the next time it is entered.
	sound?: SoundDemo | undefined
}

// `waits`: the plays a key started that wait for the preparer to make their sound.
interface SoundDemo {
	is_on: boolean
	at: number
	waits?: number | undefined
}

// A demo key's effect waiting for its sound: whether the preparer answered, and its start at a moment.
interface DemoWaiting {
	is_answered: () => boolean
	start: (at_ms: number) => void
}

// The latest start tick seen of each kind of event, and the timeline they are on: demo mode's or the
// board's own. The two count their starts apart, so one's starts say nothing of the other's.
interface EventStarts {
	is_demo: boolean
	starts: Partial<Record<EventKind, number>>
}

interface ThemeRun {
	value: ThemeValue
	registry: ThemeRegistry
	origin_ms: number | undefined
	events: ReadonlyArray<BoardEvent>
	part: PlayingPart | undefined
	demo: DemoMode | undefined
	built: Built | undefined
	level: number | undefined
	// Gives the keys back where a part or demo mode took them (`run-board-keys.ts` → `intercept`).
	release: (() => void) | undefined
	// The opening's sound of each theme value (`run-board-theme-sound.ts`), read for the value shown, and
	// how far into the opening its last frame was.
	opening_sound: OpeningSounds
	sound_ms: number | undefined
	// Whether a theme value's PROGRESS trills, as its score sounds it (`run-board-theme-demo-sound.ts`).
	is_progress_trilled: (value: ThemeValue) => boolean
	// The start tick of the last event of each kind its sound was played for, on the timeline they were
	// read from, and the last part sounded (`run-board-theme-notice-sound.ts`).
	event_starts?: EventStarts
	part_sounded?: PlayingPart
	// The events held until their sounds exist, and how the board waits on a sound
	// (`run-board-theme-held.ts`); none on a board where nothing waits.
	held?: Array<HeldEvent>
	waits?: Pick<TypingSound, 'wait_event' | 'wait_part' | 'is_first_showing'> | undefined
	// Whether the ending at exit waits for its sound (`play_leaving`).
	is_leaving?: boolean
	// Counts the switches of what the board shows — demo mode entered or left, a work picked — so the
	// second drawing the old look ends and the board is redrawn in the new one at once; the board's own
	// repaint, which its keys ask too (`run-board-repaint.ts`).
	repaint: Repaint
	// Whether an effect moves between ticks (`ThemeState.time`), on by default; off, every frame is drawn
	// on its tick, as before effects could, and with the same bytes — demo mode's `f` switches it.
	is_smooth: boolean
	// What a throw from the theme as it is built or drawn does: a live board drops to no theme
	// (`run-board-theme-drop.ts`); none lets it through.
	on_throw?: ((error: unknown) => void) | undefined
}

// The opening's sound in a theme value.
type OpeningSounds = (value: ThemeValue) => OpeningSound

// What a run reads of each theme value's row (`run-board-theme-defs.ts`), handed in by whoever holds
// the rows (`run-board-theme-registry.ts`), so a run reads no theme catalog itself.
type RunSounds = Pick<ThemeRun, 'opening_sound' | 'is_progress_trilled'>

// A run's sounds where none are handed in: every opening silent, every PROGRESS trilled.
const NO_SOUNDS: RunSounds = {
	opening_sound: () => run_board_theme_sound.SILENT,
	is_progress_trilled: () => true,
}

// A run of `value`, opening with the theme's opening; a run of none has none to open with.
function run_of(
	value: ThemeValue,
	registry: ThemeRegistry,
	sounds: RunSounds = NO_SOUNDS,
): ThemeRun {
	return {
		value,
		registry,
		origin_ms: undefined,
		events: run_board_theme_events.NO_EVENTS,
		part: value === '' ? undefined : { name: 'opening', start_ms: undefined },
		demo: undefined,
		built: undefined,
		level: undefined,
		release: undefined,
		...sounds,
		sound_ms: undefined,
		repaint: run_board_repaint.repaint_of(),
		is_smooth: true,
	}
}

// The factory of the run's theme, its board named by kit (`run-board-theme-display.ts` → `named`): the
// one junction every theme drawn passes, built-in and add-on alike.
function factory_of(run: ThemeRun): ThemeFactory | undefined {
	const factory = run.value === '' ? undefined : run.registry(run.value)

	return factory === undefined ? undefined : run_board_theme_display.named(factory, run.value)
}

// Whether the theme host draws the board: a theme is chosen and the registry has it.
function is_drawn(run: ThemeRun): boolean {
	return factory_of(run) !== undefined
}

// The moment the run's ticks count from, fixed at the first call.
function origin_of(run: ThemeRun, now_ms: number): number {
	run.origin_ms ??= now_ms

	return run.origin_ms
}

// The run's tick at `at_ms`, never before its first: the origin is fixed by whichever caller asks first
// — a key, the second's observe, at the moment itself — while the theme layer draws its frame the
// sound's delay behind that moment (joshuafolkken/kit#9399), so a moment before the origin is tick 0. A
// theme picks from its lists by the tick (`run-board-theme-host-grid.ts` → `pick`).
function tick_at(run: ThemeRun, at_ms: number): number {
	return Math.max(0, run_board_theme_events.tick_of(at_ms, origin_of(run, at_ms)))
}

// The ticks in `ms`: with the share of the last one gone by while the run is smooth, else whole, so
// `Math.floor` of it is the tick either way — the one switch of smoothness, for the time drawn and for
// the moment an event starts alike.
function ticks_in(run: ThemeRun, ms: number): number {
	const ticks = ms / TICK_MS

	return run.is_smooth ? ticks : Math.floor(ticks)
}

// The ticks from `start_ms` to `at_ms`, none before it (`ticks_in`).
function ticks_since(run: ThemeRun, start_ms: number, at_ms: number): number {
	return ticks_in(run, Math.max(0, at_ms - start_ms))
}

// The run's time at `at_ms` in ticks, as `tick_at` counts them (`ThemeState.time`): where an event
// starts at `at_ms`, its start, so its effect counts from that very moment while the run is smooth.
function time_at(run: ThemeRun, at_ms: number): number {
	return ticks_since(run, origin_of(run, at_ms), at_ms)
}

// The moment `at_ms` on the run's timeline, as `time_at` but before the origin too: a board row's
// event starts there (`run-board-theme-events.ts` → `event_of`).
function moment_at(run: ThemeRun, at_ms: number): number {
	return ticks_in(run, at_ms - origin_of(run, at_ms))
}

// The first boundary of the run's ticks after `now_ms`.
function next_tick_ms(run: ThemeRun, now_ms: number): number {
	const origin = origin_of(run, now_ms)
	const ticks = Math.floor(Math.max(0, now_ms - origin) / TICK_MS)

	return origin + (ticks + 1) * TICK_MS
}

// How long the built theme's events last: its own lengths, and its letters' pace for the rest.
function lasts_of(run: ThemeRun): Lasts {
	const module = run.built?.module

	return module === undefined ? NO_LASTS : { ...module.lasts, letter_ms: module.letter_ms }
}

// The timeline drawn at `time` ticks: demo mode's keys', else the board's events'.
function timeline_at(run: ThemeRun, time: number): ThemeTimeline {
	return run.demo?.timeline ?? run_board_theme_events.timeline_at(run.events, time)
}

// Whether the theme's own level shows at `time` ticks: in an event's effect, a part, or demo mode.
function is_own_level(run: ThemeRun, time: number): boolean {
	if (run.part !== undefined || run.demo !== undefined || run.level === undefined) return true

	return run_board_theme_events.is_playing_at(run.events, time, lasts_of(run))
}

// How long the theme's `name` part plays, 0 where no theme is built.
function part_ms(run: ThemeRun, name: PartName): number {
	const { built } = run

	if (built === undefined || !is_drawn(run)) return 0

	return part_of(built.module, built.layout, name).ticks * TICK_MS
}

function free_keys(run: ThemeRun): void {
	run.release?.()
	run.release = undefined
}

// `name` played from `at_ms`; its sound counts from its start, not from a part played before it.
function play_part(run: ThemeRun, name: PartName, at_ms: number, is_once = false): void {
	run.part = { name, start_ms: at_ms, ...(is_once && { is_once }) }
	run.sound_ms = undefined
}

// The clock a leaving board's ending is timed by.
interface LeaveClock {
	now: () => number
	sleep: (ms: number) => Promise<void>
}

async function played_after(
	waiting: Promise<unknown>,
	run: ThemeRun,
	clock: LeaveClock,
): Promise<void> {
	run.is_leaving = true
	await Promise.race([waiting, clock.sleep(EXIT_WAIT_MS)])
	run.is_leaving = false
	play_part(run, 'ending', clock.now())
}

// The ending, `ms` long, played as the board leaves, as its sound is ready to start with it
// (`run-board-sound-wait.ts`): at once where nothing waits — the same turn, as `play_part` — else once
// the preparer answers, but no later than `EXIT_WAIT_MS`: a quit stays prompt where the preparer is
// gone or hung, whose watchdog alone would hold it for seconds. Every other wait has no cap.
function play_leaving(run: ThemeRun, ms: number, clock: LeaveClock): Promise<void> | undefined {
	const waiting = run.waits?.wait_part?.('ending', ms)

	if (waiting !== undefined) return played_after(waiting, run, clock)
	play_part(run, 'ending', clock.now())

	return undefined
}

// The part over: the keys the launch's opening took are given back (demo mode keeps its own).
function end_part(run: ThemeRun): void {
	if (run.part?.name === 'opening' && run.demo === undefined) free_keys(run)
	run.part = undefined
}

// Whether a part gives the board back once through, or where it cannot play: an opening, and a part a
// demo key played; the run's own ending holds its last frame.
function is_passing(part: PlayingPart): boolean {
	return part.name === 'opening' || part.is_once === true
}

// A second no theme frame is drawn in — no theme shown, or no lamp panel to lay it out by: what was built
// for an earlier base is dropped, so a part there has no length and Ctrl-C leaves at once, and a launch
// opening that cannot play is ended, so its keys come back — as is a part a demo key played.
function settle(run: ThemeRun, is_shown: boolean): void {
	if (is_shown) return
	run.built = undefined
	if (run.part !== undefined && is_passing(run.part)) end_part(run)
}

// The keys taken for `on_key` through `intercept`, giving back whatever took them before.
function take_keys(
	run: ThemeRun,
	intercept: ((on_key: KeyTaker) => () => void) | undefined,
	on_key: KeyTaker,
): void {
	free_keys(run)
	run.release = intercept?.(on_key)
}

// What the board shows switched: the second drawing the old look is over (`run-board-spin.ts`).
function switched(run: ThemeRun): void {
	run_board_repaint.request(run.repaint)
}

// Smoothness switched on or off, the board redrawn at once in the new pace.
function toggle_smooth(run: ThemeRun): void {
	run.is_smooth = !run.is_smooth
	switched(run)
}

// Demo mode entered: the current theme's idle board, nothing playing.
function enter_demo(run: ThemeRun): void {
	run.demo = { timeline: IDLE, entered: run.value, over: IDLE }
	run.part = undefined
	switched(run)
}

// Demo mode's event over, as the theme's frame of its timeline says (`ThemeModule.playing`): told once a
// timeline, and the board redrawn at once, so its footer is back on IDLE on that frame. A part's frames
// are no frame of the timeline.
function demo_over(run: ThemeRun): void {
	const { demo } = run

	if (demo === undefined || run.part !== undefined || demo.over === demo.timeline) return
	demo.over = demo.timeline
	switched(run)
}

// Demo mode left; the theme it switched to, where it switched one.
function leave_demo(run: ThemeRun): ThemeValue | undefined {
	const entered = run.demo?.entered

	run.demo = undefined
	free_keys(run)
	switched(run)

	return entered === undefined || entered === run.value ? undefined : run.value
}

const run_board_theme_run = {
	EXIT_WAIT_MS,
	IDLE,
	demo_over,
	end_part,
	enter_demo,
	factory_of,
	is_drawn,
	is_own_level,
	is_passing,
	lasts_of,
	leave_demo,
	moment_at,
	next_tick_ms,
	part_ms,
	play_leaving,
	play_part,
	run_of,
	settle,
	switched,
	take_keys,
	tick_at,
	ticks_since,
	time_at,
	timeline_at,
	toggle_smooth,
}

export { run_board_theme_run }
export type {
	Built,
	DemoWaiting,
	EventStarts,
	OpeningSounds,
	PlayingPart,
	RunSounds,
	SoundDemo,
	ThemeRegistry,
	ThemeRun,
	ThemeValue,
}
