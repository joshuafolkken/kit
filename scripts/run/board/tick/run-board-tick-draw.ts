import { run_board_render } from '#scripts/run/board/render/run-board-render'
import { run_board_demo_footer, type DemoShown } from '#scripts/run/board/run-board-demo-footer'
import { run_board_demo_lanes } from '#scripts/run/board/run-board-demo-lanes'
import { run_board_demo_typed } from '#scripts/run/board/run-board-demo-typed'
import type { BoardDisplay } from '#scripts/run/board/run-board-display'
import type { SectionKey, TerminalSize } from '#scripts/run/board/run-board-fit'
import type { FrameBounds } from '#scripts/run/board/run-board-fold'
import { run_board_frame_pace } from '#scripts/run/board/run-board-frame-pace'
import { run_board_header, type BoardHeader } from '#scripts/run/board/run-board-header'
import { run_board_header_defcon } from '#scripts/run/board/run-board-header-defcon'
import { run_board_hit_mark } from '#scripts/run/board/run-board-hit-mark'
import { run_board_labels } from '#scripts/run/board/run-board-labels'
import { run_board_lamps } from '#scripts/run/board/run-board-lamps'
import type { BoardLayout } from '#scripts/run/board/run-board-layout'
import { run_board_link } from '#scripts/run/board/run-board-link'
import type { BoardNote } from '#scripts/run/board/run-board-notes'
import { run_board_row_sections } from '#scripts/run/board/run-board-row-sections'
import { run_board_spin, type Spot, type Spun } from '#scripts/run/board/run-board-spin'
import { run_board_standing } from '#scripts/run/board/run-board-standing'
import type { BoardPorts, BoardState } from '#scripts/run/board/run-board-state'
import { run_board_timing_frames } from '#scripts/run/board/run-board-timing-frames'
import { run_board_type_rows, type Typing } from '#scripts/run/board/run-board-type-rows'
import { run_board_theme } from '#scripts/run/board/theme/run-board-theme'

// The frame one `run:board` redraw draws (`run-board-tick.ts`) from what `run-board-display.ts`
// assembled: the header over the laid-out rows, the notes under them, written with its spinners at this
// moment's frame. The pane, the fold, the theme, the links, the sound and the typing are read here off
// the board's ports.

const { SPOT } = run_board_spin

// The ports a frame is drawn through — no read among them, so the worker thread draws the frames it
// records through the same ones (`run-board-gather-record.ts`), and a live terminal board's base
// (`run-board-tick-worker.ts`, joshuafolkken/kit#9216). A draw with no theme run at hand — the worker's —
// is handed what demo mode's footer names, and its stat row, as data.
type DrawPorts = Pick<
	BoardPorts,
	| 'write'
	| 'write_drawn'
	| 'link'
	| 'hits'
	| 'scroll'
	| 'is_tty'
	| 'form'
	| 'types_rows'
	| 'is_live'
	| 'theme'
	| 'icons'
	| 'size'
	| 'footer'
	| 'folded'
	| 'opened_ms'
	| 'cue'
	| 'sound'
	| 'typing_sound'
	| 'theme_run'
> & {
	plain_ports?: DrawPorts | undefined
	demo?: DemoShown | undefined
	// Demo mode's stat row as the board read it when it asked its worker for this base, a second
	// before it shows (`run-board-draw-ask.ts` → `DrawAsk`); none where the board draws it, read then.
	frame_stat?: string | undefined
	// The frame ceiling as the board read it when it asked its worker for this base (`ceiling_of`).
	ceiling_fps?: number | undefined
}

// What one redraw draws with.
interface Redraw {
	ports: DrawPorts
	now_ms: number
}

// A run's header, always over its laid-out rows.
type LaidHeader = BoardHeader & { layout: BoardLayout }

type PortHeader = Pick<
	BoardHeader,
	'form' | 'spinner' | 'is_keyed' | 'is_clickable' | 'theme' | 'is_sound_on' | 'demo_now'
>

// What demo mode's footer names: what the ports were handed, else what their run shows.
function demo_of(ports: Pick<DrawPorts, 'theme_run' | 'demo'>): DemoShown | undefined {
	return ports.demo ?? run_board_demo_footer.shown_of(ports.theme_run)
}

// The placeholder a terminal's frame draws each spinner as; none where the output is not one.
function spinner_of(ports: Pick<DrawPorts, 'is_tty'>): string | undefined {
	return ports.is_tty ? SPOT : undefined
}

// What the header reads off the board's own ports: only a live board reads the sound switch, and only
// one that reads clicks marks it for one; demo mode's PROGRESS on the board in no theme
// (`run-board-demo-typed.ts`).
function port_header(ports: DrawPorts): PortHeader {
	const is_keyed = ports.types_rows === true

	return {
		form: ports.form,
		spinner: spinner_of(ports),
		is_keyed,
		is_clickable: ports.hits !== undefined,
		theme: ports.theme,
		is_sound_on: ports.sound?.(),
		demo_now: run_board_demo_typed.now_of(demo_of(ports)?.samples, is_keyed),
	}
}

// A plan read before the board opened is the saved one it first drew (joshuafolkken/kit#8219). A board
// with no open moment of its own — the browser's, where the server judged it — draws the saved moment the
// display carries (joshuafolkken/kit#9436).
function saved_of(
	header: Pick<BoardHeader, 'plan_fetched_ms' | 'plan_saved_ms'>,
	opened_ms: number | undefined,
): number | undefined {
	const { plan_fetched_ms: fetched_ms, plan_saved_ms: carried_ms } = header

	if (opened_ms === undefined) return carried_ms
	if (fetched_ms === undefined) return undefined

	return fetched_ms < opened_ms ? fetched_ms : undefined
}

type Sampled = Pick<BoardHeader, 'machine' | 'usages' | 'budget_waits' | 'quotas' | 'sessions'>

// The machine's samples as the board holds them now: a live board's worker samples them every round
// but assembles a frame only when its data moves (joshuafolkken/kit#8330).
function sampled_of(state: BoardState): Sampled {
	const { gauges, usages, budget_waits, quotas, sessions } = state

	return { machine: gauges, usages, budget_waits, quotas, sessions }
}

// The assembled header with what the ports add — the terminal's form, the sound switch and the links —
// stamped with this redraw's moment, the machine's samples and the reads' failure as the board holds
// them now, so a display a live board's worker assembled earlier still moves every elapsed time
// (joshuafolkken/kit#8160).
function header_of(display: BoardDisplay, state: BoardState, redraw: Redraw): LaidHeader {
	const { ports } = redraw
	const samples = demo_of(ports)?.samples
	const demo_notice = run_board_demo_typed.notice_of(samples, ports.types_rows === true)

	return {
		...display.header,
		// Demo mode's NOTICE on the board in no theme, laid out as a real notice (`run-board-demo-typed.ts`).
		notice: demo_notice ?? display.header.notice,
		...sampled_of(state),
		now_ms: redraw.now_ms,
		read_failed_ms: state.read_failed_ms,
		read_error: state.read_error,
		plan_saved_ms: saved_of(display.header, ports.opened_ms),
		...port_header(ports),
		...run_board_link.links_of(display.header.repo, ports.link),
	}
}

// The frame ceiling the throughput rule marks: what the ports were handed, else the one in force
// (`run-board-frame-pace.ts`).
function ceiling_of(ports: Pick<DrawPorts, 'ceiling_fps'>): number {
	return ports.ceiling_fps ?? run_board_frame_pace.max_fps()
}

// Whether the board is in demo mode, whose lanes section draws its sample lanes where the run has none
// (`run-board-demo-lanes.ts`, joshuafolkken/kit#8917).
function is_demo(ports: Pick<DrawPorts, 'theme_run' | 'demo'>): boolean {
	return demo_of(ports) !== undefined
}

// The sections drawn folded: a person's folds, but in demo mode the lanes drawn open, so its ROW types
// on a lane row in sight (joshuafolkken/kit#8917); the folds kept are the person's, back on leaving it.
function folded_of(ports: DrawPorts): ReadonlySet<SectionKey> | undefined {
	const folded = ports.folded?.()

	if (folded === undefined || !is_demo(ports)) return folded

	return new Set([...folded].filter((key) => key !== 'lanes'))
}

// The pane a live frame is kept within and the footer it ends on, read at every redraw; in demo mode it
// ends on demo mode's own, pinned (`run-board-demo-footer.ts`), its last row the frames drawn up to
// `now_ms` (`run-board-timing-frames.ts`) — or the row the ports were handed, read where the frames are.
function bounds_of(ports: DrawPorts, now_ms?: number): FrameBounds {
	const size = ports.size?.()
	const is_clickable = ports.hits !== undefined
	const { footer, scroll } = ports
	const bounds = { size, footer, folded: folded_of(ports), is_clickable, scroll }
	const rows = run_board_demo_footer.rows_for(demo_of(ports), size?.columns, is_clickable)

	if (rows === undefined) return bounds
	const stat = ports.frame_stat ?? run_board_timing_frames.live_text(now_ms)

	return { ...bounds, pinned_footer: run_board_demo_footer.with_stat(rows, stat, size) }
}

// A drawn frame, every note it was drawn from — shown or not (joshuafolkken/kit#8117) — and the pane it
// was kept within.
type Drawn = Spun & {
	notes: ReadonlyArray<BoardNote>
	size: TerminalSize | undefined
	colons: ReadonlyArray<Spot>
}

// Whether the frame has the lamp panel a theme lays out by (`run-board-lamps.ts` → `shows_panel`).
const has_lamps = run_board_lamps.shows_panel

// joshuafolkken/kit#8476: the clocks' colons found as the theme draws them, in its colors and in the
// icons every write draws (joshuafolkken/kit#8505), so the restyle reuses those writes' cache.
function colons_of(
	lines: ReadonlyArray<string>,
	{ theme, icons }: Pick<DrawPorts, 'theme' | 'icons'>,
	size: TerminalSize | undefined,
): Array<Spot> {
	const themed = lines.map((line) =>
		run_board_theme.restyle(theme, run_board_hit_mark.unmarked(line), icons),
	)

	return run_board_spin.colons_in(themed, size)
}

// The lines with their spinners drawn at this moment's frame, and where they are on screen; their click
// marks are kept for the clicks where the board reads any (`run-board-mouse.ts`).
function spun_of(lines: ReadonlyArray<string>, redraw: Redraw, size?: TerminalSize): Spun {
	const spun = run_board_spin.spun(lines, run_board_labels.spinner_of(redraw.now_ms), { size })

	if (redraw.ports.hits !== undefined) redraw.ports.hits.current = spun.hits

	return spun
}

// The frame under `header`, spun (`spun_of`); its findings carry why the reads under it fail (`run-board-standing.ts`).
function frame_of(display: BoardDisplay, header: LaidHeader, redraw: Redraw): Drawn {
	const bounds = bounds_of(redraw.ports, redraw.now_ms)
	const notes = [...display.notes, ...run_board_standing.notes_of(header)]
	const is_lamped = has_lamps(redraw.ports)
	const rendered = run_board_render.render({
		header,
		notes,
		resume: display.resume,
		throughput: display.throughput,
		has_lamps: is_lamped,
		has_rule_lamps: is_lamped,
		ceiling_fps: ceiling_of(redraw.ports),
		thanks: display.thanks,
		pinned: display.pinned,
		link: redraw.ports.link,
		is_demo_lanes: is_demo(redraw.ports),
		...bounds,
	})
	const samples = demo_of(redraw.ports)?.samples
	const lines = run_board_demo_typed.shown(rendered, samples)
	const spun = spun_of(lines, redraw, bounds.size)

	return { ...spun, notes, size: bounds.size, colons: colons_of(lines, redraw.ports, bounds.size) }
}

// The typing with demo mode's sample lanes counted as seen, so they show whole the frame demo mode is
// entered on rather than typing as new rows: they are scenery, and demo mode's own ROW types on them.
function seen_samples(typing: Typing, redraw: Redraw): Typing {
	const { seen } = typing

	if (seen === undefined || !is_demo(redraw.ports)) return typing

	return { ...typing, seen: run_board_demo_lanes.with_samples(seen) }
}

// The rows this frame types where the board types them — a themed board, whose theme layer types them
// (joshuafolkken/kit#8917), and one in no theme while it moves smoothly, whose typing layer does
// (`run-board-layer-typing.ts`); a frame before the plan is read is no base — the rows the plan brings were
// already there — so the frame the plan arrives on is the first base. What counts as known is
// `run_board_row_sections.known_of`'s, over the notes the frame was drawn from; the lines a saved plan's
// frame draws faint type over it on the frame the live plan lands on (joshuafolkken/kit#8457).
function typing_of(
	state: BoardState,
	drawn: Pick<Drawn, 'keyed' | 'notes'> & Pick<BoardDisplay, 'is_planned'>,
	header: LaidHeader,
	redraw: Redraw,
): Typing {
	const is_on = redraw.ports.types_rows === true && drawn.is_planned
	const known = run_board_demo_typed.with_shown(
		run_board_row_sections.known_of(header, drawn.notes),
		drawn.keyed.map((line) => line.key),
	)
	const frame = {
		keyed: drawn.keyed,
		known: is_demo(redraw.ports) ? run_board_demo_lanes.with_samples(known) : known,
		faint: run_board_row_sections.faint_keys_of(header),
	}

	return run_board_type_rows.next(seen_samples(state.typing, redraw), frame, redraw.now_ms, is_on)
}

// A frame written with its click marks taken out, the no-run frame's too (`run-board-hit-mark.ts`).
function draw(ports: Pick<DrawPorts, 'write'>, lines: ReadonlyArray<string>): void {
	ports.write(`${run_board_hit_mark.unmarked(lines.join('\n'))}\n`)
}

// The places the frame drew that the spin turns between redraws, and its keyed rows the theme layer lays
// out by (joshuafolkken/kit#8917).
function turned_of(drawn: Drawn): Pick<Drawn, 'spots' | 'lamps' | 'colons' | 'keyed'> {
	const { spots, lamps, colons, keyed } = drawn

	return { spots, lamps, colons, keyed }
}

// A frame laid out, the redraw it was drawn through and its header.
interface Laid {
	redraw: Redraw
	header: LaidHeader
	drawn: Drawn
}

function laid_in(display: BoardDisplay, state: BoardState, redraw: Redraw): Laid {
	const header = header_of(display, state, redraw)

	return { redraw, header, drawn: frame_of(display, header, redraw) }
}

// The frame in the redraw's look. A themed board keeps its theme with no lamp panel on screen — a narrow
// or short pane, a folded section: the theme then draws no area parts (`run-board-theme-layout.ts`,
// joshuafolkken/kit#8917). Only a board that draws no lamps at all — a terminal without the colors a
// theme needs — is drawn through the board's plain ports, in no theme.
function laid_of(display: BoardDisplay, state: BoardState, redraw: Redraw): Laid {
	const plain = redraw.ports.plain_ports

	if (plain === undefined || has_lamps(redraw.ports)) return laid_in(display, state, redraw)

	return laid_in(display, state, { ...redraw, ports: plain })
}

// The assembled frame drawn, its cue sounded through `cue` where the board passes one — before the
// frame is written, so the notice shows on the frame it sounds on. Every row is written whole: a themed
// board's theme layer types the rows typing (joshuafolkken/kit#8917), a smooth one in no theme its typing
// layer, and the level it shows where its
// theme shows its own is the header's.
function draw_display(state: BoardState, display: BoardDisplay, given: Redraw): BoardState {
	if (display.cue !== undefined) given.ports.cue?.(display.cue)
	const { redraw, header, drawn } = laid_of(display, state, given)
	const typing = typing_of(state, { ...drawn, is_planned: display.is_planned }, header, redraw)

	draw(redraw.ports, drawn.lines)
	const alert_level = run_board_header_defcon.level_of(header)
	const dated_clocks = run_board_header.dated_clocks(header)
	const is_lanes_full = run_board_header_defcon.lanes_full_of(header)

	return {
		...state,
		...display.carried,
		...turned_of(drawn),
		typing,
		alert_level,
		dated_clocks,
		lanes_full: is_lanes_full,
	}
}

const run_board_tick_draw = {
	bounds_of,
	ceiling_of,
	demo_of,
	draw,
	draw_display,
	has_lamps,
	spinner_of,
	spun_of,
}

export { run_board_tick_draw }
export type { DrawPorts, Redraw }
