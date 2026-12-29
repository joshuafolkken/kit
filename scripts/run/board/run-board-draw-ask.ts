import type { DemoShown } from './run-board-demo-footer'
import type { SectionKey, TerminalSize } from './run-board-fit'
import type { ScrollHolder, ScrollState } from './run-board-fit-scroll'
import type { HitHolder, HitMap } from './run-board-hit'
import type { Link } from './run-board-link'
import { run_board_mouse } from './run-board-mouse'
import type { BoardState, BoardView, DrawKind } from './run-board-state'
import { run_board_tick_draw, type DrawPorts } from './tick/run-board-tick-draw'

// joshuafolkken/kit#9216: what a live terminal board asks its worker to draw a base with
// (`run-board-tick-thread.ts` → `run-board-tick-worker.ts`), and what the worker answers. A board's draw
// ports hold functions, its theme run among them, so they cannot cross to the worker: the board sends
// what they read — the pane, the folds, the look, the sound switch, demo mode's footer, the frame
// ceiling — and the worker
// builds draw ports that read the same again, writing into its answer.

// How long before the second a base asked ahead is drawn, so it is there when the second starts.
const LEAD_MS = 100

// What one look reads: the board in its theme and the same board in no theme (`run-board-live.ts` →
// `plain_of`).
type LookSetting = Pick<DrawPorts, 'theme' | 'icons' | 'types_rows' | 'footer'>

// What the draw ports read, as data.
interface DrawSetting {
	own: LookSetting
	plain?: LookSetting | undefined
	size?: TerminalSize | undefined
	folded?: ReadonlyArray<SectionKey> | undefined
	is_tty: boolean
	is_live?: boolean | undefined
	form: DrawPorts['form']
	opened_ms?: number | undefined
	is_sound_on?: boolean | undefined
	is_clickable: boolean
	demo?: DemoShown | undefined
	// The frame ceiling the throughput rule marks (`run-board-tick-draw.ts` → `ceiling_of`), read on the
	// board's thread, whose holder the switches step; a switch draws its base here at once, the worker's
	// ahead being for another key.
	ceiling_fps: number
	// The scroll a person asked for (`run-board-fit-scroll.ts`): a base drawn before a wheel or an arrow
	// moved it is redrawn, its key no longer the board's; none where the board scrolls none.
	scroll?: Omit<ScrollState, 'target'> | undefined
}

// What the frame keeps between redraws, and the run it was drawn for, which the next is compared with.
type DrawnView = BoardView & Pick<BoardState, 'run_started_ms' | 'starting_ms'>

// One base asked for the second at `at_ms`, drawn over `view` about `LEAD_MS` before it — at once where
// that moment is past. Demo mode's stat row says the frames the board drew, so the board reads it at
// the ask: a base drawn ahead shows the window before the one its own draw would say, by intent — a
// base drawn here each second in demo mode would bring back the hitch the worker takes away.
interface DrawAsk {
	ask: number
	at_ms: number
	setting: DrawSetting
	view: DrawnView
	frame_stat?: string | undefined
}

// Which of the board's looks wrote the base: the ports the draw was asked through, or their no-theme ones.
type Look = 'own' | 'plain'

// What one draw wrote, in which look.
interface Written {
	text: string
	look: Look
}

// The base drawn: what it wrote, its click spans and the view it leaves, with what its draw took
// (`run-board-timing.ts` → `took`). It sounds no cue: the board sounds the cue of the round it gathered
// (`run-board-tick-thread.ts`).
interface DrawAnswer {
	answer: number
	// The rounds the worker had posted and fed itself when this draw read its round
	// (`run-board-tick-worker.ts`); the board takes the base only over that same round.
	fed: number
	written?: Written | undefined
	hits?: HitMap | undefined
	// The scroll as the draw clamped it, with the section the arrows move.
	scroll?: ScrollState | undefined
	view: DrawnView
	draws: Partial<Record<DrawKind, ReadonlyArray<number>>>
}

// An ask a newer one replaced before it was drawn.
interface DrawSkipped {
	answer: number
	skipped: true
}

// An ask whose draw threw, and why.
interface DrawFailed {
	answer: number
	failed: string
}

type DrawReply = DrawAnswer | DrawSkipped | DrawFailed

// Where a rebuilt draw writes: the base, the click spans its frame drew and the scroll it clamped.
interface DrawSink {
	written?: Written | undefined
	hits: HitHolder
	scroll?: ScrollHolder | undefined
}

// The view a state keeps, alone: the rest of a board's state is the data, which stays on the worker.
function view_of(state: DrawnView): DrawnView {
	const { baseline_total, spots, lamps, colons, typing, sound_snapshot, sound_pending } = state
	const { notice, keyed, alert_level, dated_clocks, run_started_ms, starting_ms } = state

	return {
		baseline_total,
		spots,
		lamps,
		colons,
		typing,
		sound_snapshot,
		sound_pending,
		notice,
		keyed,
		alert_level,
		dated_clocks,
		lanes_full: state.lanes_full,
		run_started_ms,
		starting_ms,
	}
}

function look_of(ports: DrawPorts): LookSetting {
	return {
		theme: ports.theme,
		icons: ports.icons,
		types_rows: ports.types_rows,
		footer: ports.footer,
	}
}

function plain_of(ports: DrawPorts): LookSetting | undefined {
	return ports.plain_ports === undefined ? undefined : look_of(ports.plain_ports)
}

function folds_of(ports: Pick<DrawPorts, 'folded'>): ReadonlyArray<SectionKey> | undefined {
	const folded = ports.folded?.()

	return folded === undefined ? undefined : [...folded]
}

// The scroll a person asked for, the target the last frame found left to the next.
function scroll_of(ports: Pick<DrawPorts, 'scroll'>): DrawSetting['scroll'] {
	const current = ports.scroll?.current

	return current === undefined ? undefined : { active: current.active, offsets: current.offsets }
}

// Where a rebuilt draw clamps the scroll `setting` asks for; none where it asks for none.
function sink_scroll(setting: DrawSetting): ScrollHolder | undefined {
	return setting.scroll === undefined ? undefined : { current: { ...setting.scroll } }
}

// What `ports` read this moment.
function setting_of(ports: DrawPorts): DrawSetting {
	return {
		own: look_of(ports),
		plain: plain_of(ports),
		size: ports.size?.(),
		folded: folds_of(ports),
		is_tty: ports.is_tty,
		is_live: ports.is_live,
		form: ports.form,
		opened_ms: ports.opened_ms,
		is_sound_on: ports.sound?.(),
		is_clickable: ports.hits !== undefined,
		demo: run_board_tick_draw.demo_of(ports),
		ceiling_fps: run_board_tick_draw.ceiling_of(ports),
		scroll: scroll_of(ports),
	}
}

// Two settings draw alike where their text is the same.
function key_of(setting: DrawSetting): string {
	return JSON.stringify(setting)
}

function reading<T>(value: T | undefined): (() => T) | undefined {
	return value === undefined ? undefined : () => value
}

function folded_of(setting: DrawSetting): DrawPorts['folded'] {
	const { folded } = setting

	return folded === undefined ? undefined : () => new Set(folded)
}

// The ports both looks share, read off `setting` and writing into `sink`: a clickable board's links
// marked as its own are (`run-board-mouse.ts` → `clickable`), so its rows are keyed alike.
function shared_of(setting: DrawSetting, sink: DrawSink, link: Link): Omit<DrawPorts, 'write'> {
	return {
		link: setting.is_clickable ? run_board_mouse.marking(link) : link,
		hits: setting.is_clickable ? sink.hits : undefined,
		scroll: sink.scroll,
		is_tty: setting.is_tty,
		is_live: setting.is_live,
		form: setting.form,
		size: reading(setting.size),
		folded: folded_of(setting),
		opened_ms: setting.opened_ms,
		sound: reading(setting.is_sound_on),
		demo: setting.demo,
		ceiling_fps: setting.ceiling_fps,
	}
}

function writer(sink: DrawSink, look: Look): DrawPorts['write'] {
	return (text) => {
		sink.written = { text, look }
	}
}

// Draw ports that read `setting` as the board's read the moment it was taken, writing into `sink`.
function rebuilt(setting: DrawSetting, sink: DrawSink, link: Link, frame_stat?: string): DrawPorts {
	const shared = { ...shared_of(setting, sink, link), frame_stat }
	const plain =
		setting.plain === undefined
			? undefined
			: { ...shared, ...setting.plain, write: writer(sink, 'plain') }

	return { ...shared, ...setting.own, write: writer(sink, 'own'), plain_ports: plain }
}

function is_object(value: unknown): value is object {
	return typeof value === 'object' && value !== null
}

// A worker's message is an ask where it carries one's number; a round posted the board never is.
function is_ask(value: unknown): value is DrawAsk {
	return is_object(value) && 'ask' in value && typeof value.ask === 'number'
}

function is_reply(value: unknown): value is DrawReply {
	return is_object(value) && 'answer' in value && typeof value.answer === 'number'
}

const run_board_draw_ask = {
	LEAD_MS,
	is_ask,
	is_reply,
	key_of,
	rebuilt,
	setting_of,
	sink_scroll,
	view_of,
}

export { run_board_draw_ask }
export type { DrawAnswer, DrawAsk, DrawReply, DrawSetting, DrawSink, DrawnView, Look }
