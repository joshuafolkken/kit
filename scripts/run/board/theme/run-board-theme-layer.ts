import type { Cells } from '#scripts/run/board/run-board-cells'
import { run_board_control_characters } from '#scripts/run/board/run-board-control-characters'
import { run_board_frame_pace } from '#scripts/run/board/run-board-frame-pace'
import type { Layer } from '#scripts/run/board/run-board-layer'
import type { TypingSound } from '#scripts/run/board/sound/run-board-sound-typing'
import { run_board_theme_host_api } from './host/run-board-theme-host-api'
import { run_board_theme_host_cells } from './host/run-board-theme-host-cells'
import { run_board_theme_host_frame, type DrawnFrame } from './host/run-board-theme-host-frame'
import { run_board_theme_host_state } from './host/run-board-theme-host-state'
import type { PartName, ThemeModule, ThemeTimeline } from './host/run-board-theme-host-types'
import { run_board_theme_canvas } from './run-board-theme-canvas'
import { run_board_theme_demo_held } from './run-board-theme-demo-held'
import { run_board_theme_demo_sound, type Typing } from './run-board-theme-demo-sound'
import { run_board_theme_held } from './run-board-theme-held'
import { run_board_theme_layout, type LayoutView } from './run-board-theme-layout'
import { run_board_theme_notice_sound } from './run-board-theme-notice-sound'
import { run_board_theme_roles } from './run-board-theme-roles'
import { run_board_theme_run, type Built, type ThemeRun } from './run-board-theme-run'
import { run_board_theme_sound, type OpeningSound } from './run-board-theme-sound'

const { NUL } = run_board_control_characters

// A themed live board's theme layer (joshuafolkken/kit#8917): drawn over the base, it reads the base's
// cells back as roles, lays the theme host's frame of the moment over them and puts it on the canvas.
// The host counts time in ticks — `time = (at_ms - start_ms) / TICK_MS`, its tick `Math.floor(time)` —
// so the layer changes on each tick's boundary and, while smooth, at each step of a period of the
// frame's own (the spinner's, a theme's: `DrawnFrame.next_time`), and on every frame the board's ceiling
// allows while an effect that reads the share of the tick gone by moves (`ThemeModule.moving`); the same
// moment is the same cells however many frames were skipped. The theme is built (its helpers and the
// factory's precomputed tables) once per base and layout, not per frame.

const { least_frame_ms } = run_board_frame_pace
const { CLOCK_GRAIN_MS, TICK_MS } = run_board_theme_host_state
const { drawn, part_drawn, part_of } = run_board_theme_host_frame
const { end_part, factory_of, is_own_level, ticks_since, time_at, timeline_at } =
	run_board_theme_run
const KEY_JOIN = NUL

// What a layer last built for — the base, the theme, the canvas's size and the ROW's lane — whether its
// last frame moves before the next tick, and the moment it next changes on a period of its own while
// the run is smooth (Infinity for none).
interface Memo {
	key: string | undefined
	built: Built | undefined
	is_moving: boolean
	next_ms: number
}

// A frame drawn: whether it moves, and the moment it next changes on a period of its own.
interface Put {
	is_moving: boolean
	next_ms: number
}

function key_of(run: ThemeRun, view: LayoutView, canvas: Cells): string {
	const size = `${String(canvas.rows)}x${String(canvas.columns)}`

	// The dated clocks change once a minute: the theme is built again, so its time readouts keep up.
	return [run.value, size, view.row_key ?? '', ...(view.dated_clocks ?? [])].join(KEY_JOIN)
}

// `module` with its draw telling the run once the state it drew says no event plays, so demo mode's
// footer reads the frame's own state and none is built for it.
function watched(run: ThemeRun, module: ThemeModule): ThemeModule {
	return {
		...module,
		draw: (grid, state, tick) => {
			module.draw(grid, state, tick)
			if (module.playing?.(state) === false) run_board_theme_run.demo_over(run)
		},
	}
}

// The theme built over `canvas`, which holds the base: none without a theme or a layout.
function build(run: ThemeRun, view: LayoutView, canvas: Cells, key: string): Built | undefined {
	const factory = factory_of(run)

	if (factory === undefined) return undefined
	const board = run_board_theme_roles.grid_of(canvas)
	const layout = run_board_theme_layout.layout_of(view, board, canvas)

	if (layout === undefined) return undefined
	run_board_theme_layout.edit_board(board, layout, view)
	const api = run_board_theme_host_api.theme_api_of(layout, board)

	return { key, layout, api, module: watched(run, factory(api)) }
}

// The theme for this base, built once; the run keeps the last one built for its parts and events.
function built_of(memo: Memo, run: ThemeRun, view: LayoutView, canvas: Cells): Built | undefined {
	const key = key_of(run, view, canvas)

	if (memo.key === key) return memo.built
	memo.key = key
	memo.built = build(run, view, canvas, key)
	// None built — no layout fits the base — leaves the run none, so no part is timed by a stale one.
	run.built = memo.built

	return memo.built
}

// The part playing at `at_ms`, its time in ticks and the moment that time counts from: an ending holds
// its last frame once through; an opening through ends, giving the board back, as does an ending a demo
// key played.
function part_at(
	run: ThemeRun,
	built: Built,
	at_ms: number,
): { name: PartName; time: number; zero_ms: number } | undefined {
	const { part } = run

	if (part === undefined) return undefined
	part.start_ms ??= at_ms
	const { ticks } = part_of(built.module, built.layout, part.name)
	const time = ticks_since(run, part.start_ms, at_ms)

	const is_on = Math.floor(time) < ticks || !run_board_theme_run.is_passing(part)

	if (is_on) return { name: part.name, time: Math.min(time, ticks - 1), zero_ms: part.start_ms }
	end_part(run)

	return undefined
}

// The timeline drawn `time` ticks in, carrying the board's real level while no event plays (Issue 4-3):
// the theme draws its own indicator either way, showing that level where its indicator carries one. An
// event shows from its own moment, which may fall inside a tick.
function leveled(run: ThemeRun, time: number): ThemeTimeline {
	const timeline = timeline_at(run, time)

	if (is_own_level(run, time) || run.level === undefined) return timeline

	return { ...timeline, level: run.level }
}

// The frame at `at_ms` as the theme drew it — the part playing, else the board on its timeline — and the
// moment its time counts from.
function frame_at(
	run: ThemeRun,
	built: Built,
	at_ms: number,
): { frame: DrawnFrame; zero_ms: number } {
	const part = part_at(run, built, at_ms)

	if (part !== undefined) {
		return {
			frame: part_drawn(built.module, built.api, part.name, part.time),
			zero_ms: part.zero_ms,
		}
	}

	const time = time_at(run, at_ms)
	const timeline = { ...leveled(run, time), is_smooth: run.is_smooth }
	const frame = drawn(built.module, built.api, timeline, time)

	return { frame, zero_ms: run.origin_ms ?? at_ms }
}

// The frame at `at_ms` put over `canvas`, its styles finished in one pass straight into style ids;
// whether it moves before the next tick and when it next changes on a period of its own, neither while
// the run's smoothness is off. A part held on its last frame draws a moment it has passed, whose next
// step is past too: none then.
function put_at(canvas: Cells, run: ThemeRun, built: Built, at_ms: number): Put {
	const { frame, zero_ms } = frame_at(run, built, at_ms)
	const styles = run_board_theme_host_cells.styles_of(frame, built.module, canvas, run.is_smooth)

	run_board_theme_canvas.put_frame(canvas, frame.grid, styles)
	if (!run.is_smooth) return { is_moving: false, next_ms: Infinity }
	const next_ms = zero_ms + frame.next_time * TICK_MS

	return { is_moving: frame.is_moving, next_ms: next_ms > at_ms ? next_ms : Infinity }
}

// The next moving frame after the last, drawn at `last_ms`, before the change due at `change_ms`: the
// frames between them as many whole ceiling frames as fit, evenly spaced and counted back from the
// change, so it lands on a frame of its own and no error adds up across them. The ceiling alone sets
// the count — a tick in six at eight milliseconds, in three at sixteen, none in one as long as it. Never
// more than fit: a frame spaced short of the ceiling is held to it by the frame loop, and the change
// after it lands late — a short span between two steps, or a tick a ceiling's frames do not divide.
// The last frame's moment is the one it was planned for, so the span carries only the clock's grain.
function moving_step(change_ms: number, last_ms: number): number {
	const span_ms = change_ms - last_ms
	const frames = Math.floor((span_ms + CLOCK_GRAIN_MS) / least_frame_ms())

	if (frames <= 1) return change_ms

	return change_ms - ((frames - 1) * span_ms) / frames
}

// The next change after the last frame, drawn at `last_ms` in the run's time: the next tick, or the last
// frame's own next step before it — a spinner's, a theme's period — so the step falls on its own moment,
// not the tick after. A step the frame loop would draw less than a frame before the tick — due there, or
// held there by the ceiling after the last frame — is left to the tick's frame, which shows it less than
// a frame late: drawn on its own, it would hold the tick's frame past its boundary.
function next_change(run: ThemeRun, memo: Memo, last_ms: number): number {
	const tick_ms = run_board_theme_run.next_tick_ms(run, last_ms)
	const floor_ms = least_frame_ms()
	const drawn_ms = Math.max(memo.next_ms, last_ms + floor_ms)

	return drawn_ms > tick_ms - floor_ms ? tick_ms : memo.next_ms
}

// What a theme layer draws by: what it last built, its run, the second's layout and the sound's delay.
interface LayerDraw {
	memo: Memo
	run: ThemeRun
	view: LayoutView
	delay: () => number
}

// The theme layer's frame at `at_ms` over `canvas`, its theme built first where the base changed.
function draw_at({ memo, run, view, delay }: LayerDraw, canvas: Cells, at_ms: number): void {
	const built = built_of(memo, run, view, canvas)

	memo.is_moving = false
	memo.next_ms = Infinity
	if (built === undefined) return
	// An event or a demo key's effect whose sound arrived starts on this frame, in sound time.
	run_board_theme_held.release(run, at_ms)
	run_board_theme_demo_held.release(run, at_ms)
	// A part starts in sound time, as its sound does; only the picture trails it.
	if (run.part !== undefined) run.part.start_ms ??= at_ms
	Object.assign(memo, put_at(canvas, run, built, at_ms - delay()))
}

// The theme layer over `screen`'s base for the second `view` was laid out in, drawn `delay` behind the
// moment — the sound output's delay, so the picture lands with the sounds started on time and every
// effect's timing shifts together (joshuafolkken/kit#9087); none by default.
function theme_layer(run: ThemeRun, view: LayoutView, delay: () => number = () => 0): Layer {
	// One layer is drawn over one second's base, so what it built holds for the whole of its second.
	const memo: Memo = { key: undefined, built: undefined, is_moving: false, next_ms: Infinity }

	return {
		is_decor: true,
		// The next change, or its next step where the last frame moves.
		next_change_ms: (now_ms) => {
			const delay_ms = delay()
			const change_ms = next_change(run, memo, now_ms - delay_ms) + delay_ms

			return memo.is_moving ? moving_step(change_ms, now_ms) : change_ms
		},
		draw: (canvas, at_ms) => {
			try {
				draw_at({ memo, run, view, delay }, canvas, at_ms)
			} catch (error) {
				if (run.on_throw === undefined) throw error
				run.on_throw(error)
			}
		},
	}
}

// The part playing and how far into it a moment is.
interface Since {
	name: PartName
	since_ms: number
}

// How far into the part playing `at_ms` is — the launch's opening, demo mode's `q`, or the ending; none
// out of a part.
function part_since(run: ThemeRun, at_ms: number): Since | undefined {
	const { part } = run

	if (part?.start_ms === undefined) return undefined

	// A part rebased to its frame's write (`rebased`) starts after the frame's own moment: none into it yet.
	return { name: part.name, since_ms: Math.max(0, at_ms - part.start_ms) }
}

// A part begun on the frame drawn at `at_ms` begins as that frame is written, `now_ms`: the frame's
// sounds are rendered in between, and a process that has rendered none yet takes longer over a part's
// whole track than a short opening's letters type — timed from before the render, they were typed
// through, their trill never heard, by the part's second frame. A frame that rendered nothing moves
// its part by no more than its own drawing.
function rebased(run: ThemeRun, at_ms: number, now_ms: number): void {
	const { part } = run

	if (part?.start_ms === at_ms) part.start_ms = now_ms
}

// The letters the part `name` types: the opening's are its theme's intro's; the ending's its own
// (`ThemePart.typing`), none where it types none.
function part_typing(run: ThemeRun, name: PartName): OpeningSound {
	const { built } = run

	if (name === 'opening') return run.opening_sound(run.value)
	if (built === undefined) return run_board_theme_sound.SILENT

	return part_of(built.module, built.layout, name).typing ?? run_board_theme_sound.SILENT
}

// The one-shot sounds a frame starts: through an opening its part's alone; else each event and part
// that started — an ending's board events keep sounding.
function sound_starts(
	run: ThemeRun,
	trill: Pick<TypingSound, 'event' | 'part'> | undefined,
	at_ms: number,
	since: Since | undefined,
): void {
	if (since?.name === 'opening') {
		run_board_theme_notice_sound.sound_part(run, trill)

		return
	}

	run_board_theme_notice_sound.sound_events(run, trill, at_ms)
}

type FrameTrill = Pick<TypingSound, 'set' | 'pace' | 'typed' | 'event' | 'part' | 'flush'>

// The typing a frame sounds: the trill of the typing on screen — the board's own, or in demo mode the
// demo's (`run-board-theme-demo-sound.ts`) — and through a part the letters it types; an opening
// sounds its own letters alone, an ending the board's with its own.
function sound_typing(
	run: ThemeRun,
	trill: FrameTrill | undefined,
	since: Since | undefined,
	typing: ReturnType<typeof run_board_theme_demo_sound.heard>,
): void {
	if (since === undefined) {
		if (trill !== undefined) run_board_theme_sound.switched(trill, 0, typing)

		return
	}

	const at = { last_ms: run.sound_ms, since_ms: since.since_ms }
	// The board is not on screen through the opening: its rows' typing sounds nothing under it.
	const board = since.name === 'opening' ? run_board_theme_demo_sound.SILENT : typing

	run_board_theme_sound.sounded(trill, part_typing(run, since.name), at, board)
	run.sound_ms = since.since_ms
}

// What a frame sounds (joshuafolkken/kit#8917). Its event and part sounds are ranked first — a cut
// hushes at once — then its typing starts, then the ranked sounds start with `flush`, so the typing is
// never behind them in the same frame (joshuafolkken/kit#9087).
function after_frame(
	run: ThemeRun,
	trill: FrameTrill | undefined,
	at_ms: number,
	board: Typing,
): void {
	const typing = run_board_theme_demo_sound.heard(run, at_ms, board)
	const since = part_since(run, at_ms)

	sound_starts(run, trill, at_ms, since)
	sound_typing(run, trill, since, typing)
	trill?.flush?.()
}

const run_board_theme_layer = { after_frame, rebased, theme_layer }

export { run_board_theme_layer }
