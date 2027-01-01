import type { BudgetWait } from '#scripts/gate/core-wait'
import type { LaneAnswer } from '#scripts/lane/lane-capacity'
import type { QuotaHold, QuotaView } from './render/run-board-render-quota'
import { run_board_render_slot } from './render/run-board-render-slot'
import type { RunActivity } from './run-board-activity'
import { run_board_clocks } from './run-board-clocks'
import { run_board_estimate } from './run-board-estimate'
import { run_board_faint } from './run-board-faint'
import { run_board_fit } from './run-board-fit'
import type { FoundOf } from './run-board-found'
import { run_board_header_defcon } from './run-board-header-defcon'
import { run_board_header_names, type RunMark } from './run-board-header-names'
import { run_board_header_notice, type Notice } from './run-board-header-notice'
import { run_board_header_parts } from './run-board-header-parts'
import { run_board_header_time } from './run-board-header-time'
import { run_board_issue_chip, type IssueCount } from './run-board-issue-chip'
import { run_board_labels } from './run-board-labels'
import type { LaneBands, LaneTotals } from './run-board-lane-totals'
import type { BoardLayout, BoardRow } from './run-board-layout'
import { run_board_layout_rows } from './run-board-layout-rows'
import { run_board_length } from './run-board-length'
import type { BoardLinks } from './run-board-link'
import { run_board_machine_line, type MachineGauges } from './run-board-machine-line'
import { run_board_now, type NowLine } from './run-board-now'
import type { SessionOperations } from './run-board-operation-read'
import type { ProcessGroups } from './run-board-process-groups'
import { run_board_row_key } from './run-board-row-key'
import type { SeatRead } from './run-board-seat'
import type { AgentSession } from './run-board-sessions'
import { run_board_setup_working } from './run-board-setup-working'
import type { LaneUsages, UsageScale } from './run-board-usage'
import type { UsualTimes } from './run-board-usual'
import { run_board_warning } from './run-board-warning'
import { run_board_theme_defs, type Theme } from './theme/run-board-theme-defs'

// The top of `run:board`: whether the run is moving, how long it has run, how fresh its last event is,
// and how far through the plan it is (`lanes_tail`, the lanes rule's end, joshuafolkken/kit#8514). Every
// time comes from a record (the carry's start, the stream's events); nothing here guesses one, but the
// estimated finish, which the 🎯 marks as the estimate it is (`run-board-estimate.ts`). **Always three
// lines in four columns, the time circuits** (joshuafolkken/kit#8478): the run's mark and the board's
// name over the kit version over the repository (`run-board-header-names.ts`); the finish over now over
// the start (`run-board-clocks.ts`); what is left over how long the run has gone over the spinner and
// the third line's time (`run-board-header-time.ts`); the machine over the notice slot
// (`run-board-header-notice.ts`) over what the run is doing now (`run-board-now.ts`) — a slow run read
// apart from a stuck one. The clock and the times that move every second are the proof the board is
// live, so no `updated` line is drawn. The lines are written the same while the run works and while it
// waits, so a wait is read off the mark, the notice slot and the third line's words rather than off a
// line that changes shape. A value not read yet is drawn `-`, never `0`, so a header still loading
// reads as unknown rather than as an empty run.

const { HEADER_ICONS, STATE_ICONS } = run_board_labels
const { cell_of } = run_board_render_slot
const { now_text, time_parts } = run_board_header_time
const { clocks_of } = run_board_clocks
const notice_of = run_board_header_notice.part_of
const UNKNOWN = '-'
// The age of a saved plan (joshuafolkken/kit#8219); a theme draws it as its glyph table says.
const SAVED_ICON = '🕘'
const { GAP } = run_board_machine_line
// The names column's fewest columns (joshuafolkken/kit#8917): the confirmed demo's, its name drawn in 14
// columns from the second, so the clocks start on one column whatever the board's name or theme.
const NAMES_WIDTH = 15

// Who reads the frame: a person on a screen, or a chat a session answers a progress question in, which
// draws what the screen does but for the machine, its memory alone — a CPU or swap figure read once
// means nothing.
type BoardForm = 'screen' | 'chat'

// What the lane cells and the processes section are drawn from, and the machine a gauge's width
// stands for.
interface BoardUsage {
	lanes: LaneUsages
	processes: ProcessGroups
	scale: UsageScale
}

// Claude's and Codex's usage-limit windows and GitHub's core rate limit are the usage row's
// (`run-board-render-quota.ts`). Its links are made where the terminal opens one (`run-board-link.ts`).
interface BoardHeader
	extends Pick<QuotaView, 'quotas' | 'scheduler_provider' | 'rate_limit'>, BoardLinks {
	now_ms: number
	// A single run's name (`run-board-single.ts`); `undefined` draws the board's
	// (`run-board-header-names.ts`).
	run_name?: string | undefined
	// The kit version the run's supervisor recorded; `undefined` draws `-`.
	kit_version?: string | undefined
	// The live board's sound switch and its last notice, drawn at the second line's end
	// (`run-board-header-notice.ts`); `undefined` where no key is read.
	is_sound_on?: boolean | undefined
	notice?: Notice | undefined
	started_ms: number
	// Set once the run has ended: the title then says when, and how long it took.
	ended_ms: number | undefined
	activity: RunActivity
	// The newest operation of each session of the run, `undefined` where none was read.
	operations?: SessionOperations | undefined
	layout: BoardLayout | undefined
	plan_fetched_ms: number | undefined
	// When the plan drawn was read, while it is the one a live board saved before it opened
	// (`run-board-tick-draw.ts`); none once a fresh plan lands (joshuafolkken/kit#8219).
	plan_saved_ms?: number | undefined
	plan_failed_ms: number | undefined
	// Why the plan read failed, said as a finding (`run-board-standing.ts`).
	plan_error?: string | undefined
	// When the reads off this machine last failed (`run-board-gather-thread.ts`); none once they answer.
	read_failed_ms?: number | undefined
	// Why they failed, drawn beside the failure.
	read_error?: string | undefined
	// The `run:progress` interval, read where the display is assembled; a quiet run past it and half
	// again draws `no heartbeat` (`run-board-standing.ts`).
	progress_interval_ms?: number | undefined
	// Whether a plan read is in flight.
	is_plan_loading: boolean
	// The machine's gauges, `undefined` before the first sample.
	machine: MachineGauges | undefined
	// Each running lane's and each process group's usage, `undefined` where none could be read.
	usages?: BoardUsage | undefined
	// The claims waiting in the machine-wide core budget (`run-board-render-waits.ts`).
	budget_waits?: ReadonlyArray<BudgetWait> | undefined
	// The Claude sessions at work here and their agents (`run-board-render-agents.ts`).
	sessions?: ReadonlyArray<AgentSession> | undefined
	// The usage limit or authentication failure holding the run's launches; `undefined` where none holds.
	quota_hold?: QuotaHold | undefined
	// How long each phase usually takes; a running row's phase time is colored against it.
	usual?: UsualTimes | undefined
	// How long lanes took from dispatch to merge, which the estimated finish is drawn from.
	lane_totals?: LaneTotals | undefined
	// Those totals banded by each issue's declared size, which each row's finish narrows to
	// (joshuafolkken/kit#8954).
	lane_bands?: LaneBands | undefined
	// How many lanes the run may hold at once, which the estimated finish stacks the waiting children on.
	lane_limit?: number | undefined
	// The slots occupied according to the same capacity read that supplies the limit.
	occupied_count?: number | undefined
	lane_capacity?: LaneAnswer | undefined
	// What explains the seats no lane holds (`run-board-seat.ts`).
	seats?: SeatRead | undefined
	// What each done row says after its time (`run-board-found.ts`); none where nothing was read.
	found?: FoundOf | undefined
	// Whether `JOSH_LANE_INVESTIGATION` is on; off, a merged row hides its minutes and investigation
	// (joshuafolkken/kit#5132, joshuafolkken/kit#5194).
	is_investigation_on: boolean
	// The spinner's frame a running run and a running row turn, `undefined` where the output is not a
	// terminal and they draw their still icons.
	spinner: string | undefined
	// Whether the board is in demo mode, whose third line turns the spinner on any board
	// (`run-board-header-time.ts`).
	is_demo?: boolean | undefined
	// The third line demo mode's PROGRESS draws on the board in no theme (`run-board-demo-typed.ts`);
	// none elsewhere, where the run's own is drawn.
	demo_now?: NowLine | undefined
	// Whether each issue row leads its text with its key (`run-board-row-key.ts`) — only where the board
	// types the rows that appear, so every other frame is drawn as it was.
	is_keyed?: boolean | undefined
	// Whether the board reads clicks, so the sound switch is marked for one (`run-board-header-notice.ts`).
	is_clickable?: boolean | undefined
	// The theme the frame is drawn in, whose alert display ends the throughput rule
	// (`run-board-theme-defs.ts`).
	theme?: Theme | undefined
	form: BoardForm
	// The repository the plan was read for, as `owner/repo`; `undefined` before a plan is read.
	repo: string | undefined
	// The repository's open and closed issues, `undefined` where none was read.
	issue_count?: IssueCount | undefined
}

// What the run's mark is read off: no port, so a frame's data decides it before it is drawn.
type MarkHeader = Pick<BoardHeader, 'activity' | 'layout'>

interface BoardCounts {
	total: number
	settled: number
	parked: number
	running: number
	remaining: number
}

function count_state(rows: ReadonlyArray<BoardRow>, state: BoardRow['state']): number {
	return rows.filter((row) => row.state === state).length
}

function counts_of(layout: BoardLayout): BoardCounts {
	const total = run_board_layout_rows.rows_of(layout).length
	const parked = count_state(layout.active, 'parked')
	const settled = layout.active.filter((row) => run_board_layout_rows.is_settled(row.state)).length
	const running = count_state(layout.active, 'running')

	return { total, settled, parked, running, remaining: total - settled - running }
}

// Nothing running: the run is at work on a stage of its own; else it is waiting on a person when all
// the plan has left is what `needs-decision` holds, or idle.
function quiet_mark(header: MarkHeader): RunMark {
	const { activity, layout } = header
	if (run_board_setup_working.is_working(activity.setup, activity.is_setup_working)) return 'setup'

	return layout?.queued.length === 0 && run_board_layout_rows.people_of(layout).length > 0
		? 'human'
		: 'idle'
}

// The run's state, each state overriding the ones below it.
function mark_of(header: MarkHeader, running: number): RunMark {
	if (header.activity.is_stopped) return 'stopped'

	return running > 0 ? 'running' : quiet_mark(header)
}

// A failed read's line is `run-board-warning.ts`'s.
const { warning_of } = run_board_warning

// A plan read in flight turns the spinner after ⏳ and says nothing more; a
// frame that is not a terminal's has no spinner, and draws nothing for it.
function loading_part(header: BoardHeader): string | undefined {
	const { is_plan_loading, spinner } = header

	return is_plan_loading && spinner !== undefined ? `${HEADER_ICONS.loading} ${spinner}` : undefined
}

function layout_of(header: MarkHeader): BoardLayout {
	return header.layout ?? run_board_layout_rows.EMPTY_LAYOUT
}

// The run's state as the header's first line draws it, for a reader outside the frame.
function run_mark_of(header: MarkHeader): RunMark {
	return mark_of(header, counts_of(layout_of(header)).running)
}

// Whether the plan has been read: until it has, the board draws the run's own children alone, and the
// counts only the plan knows — the total and what waits — are unknown.
function is_plan_read(header: BoardHeader): boolean {
	return header.plan_fetched_ms !== undefined
}

// The plan's total as the tally draws it, unknown until the plan is read.
function total_of(counts: BoardCounts, header: BoardHeader): string {
	return is_plan_read(header) ? String(counts.total) : UNKNOWN
}

// What the run has left (`run-board-estimate.ts`), once the plan says what is left to run. A stopped
// run advances nothing, so an estimate would count down to a finish that never comes; an ended one has
// none left.
function left_of(header: BoardHeader): number | undefined {
	const is_moving = is_plan_read(header) && !header.activity.is_stopped

	return is_moving && header.ended_ms === undefined ? run_board_estimate.left_ms(header) : undefined
}

// When the run should finish, as the header's first clock reads it; undefined where none is estimated.
function finish_of(header: BoardHeader): number | undefined {
	const left = left_of(header)

	return left === undefined ? undefined : header.now_ms + left
}

// joshuafolkken/kit#8917: the header's three clocks always dated, for a theme's own time readouts.
function dated_clocks(header: BoardHeader): Array<string> {
	return run_board_clocks.dated_of(header, finish_of(header))
}

// A figure only the plan knows, drawn faint while the plan is a saved one.
function planned(header: BoardHeader, part: string | undefined): string | undefined {
	if (part === undefined || header.plan_saved_ms === undefined) return part

	return run_board_faint.faint(part)
}

// A column whose first cell — the finish, what is left — only the plan knows.
function planned_first(header: BoardHeader, cells: ReadonlyArray<string>): Array<string> {
	return cells.map((cell, row) => (row === 0 ? (planned(header, cell) ?? cell) : cell))
}

// What has settled of the plan, what runs, what is parked, then the repository's issue count, at the
// right end of the lanes rule rather than on the header's first line, which a narrow pane cuts
// (joshuafolkken/kit#8514). Keyed from its first figure where the board types rows (#8457).
function lanes_tail(header: BoardHeader): string {
	const counts = counts_of(layout_of(header))
	const parts = [
		planned(header, `${STATE_ICONS.merged} ${String(counts.settled)}/${total_of(counts, header)}`),
		`${STATE_ICONS.running} ${String(counts.running)}`,
		`${STATE_ICONS.parked} ${String(counts.parked)}`,
		run_board_issue_chip.part_of(header.repo, header.issue_count, header.repo_link),
	]

	return run_board_header_parts.keyed_progress(
		header,
		parts.filter((part) => part !== undefined).join(GAP),
	)
}

// How long ago the saved plan drawn was read, last on the queued rule, so nothing moves as it goes.
function saved_part(header: BoardHeader): string | undefined {
	const { plan_saved_ms } = header

	return plan_saved_ms === undefined
		? undefined
		: `${SAVED_ICON} ${run_board_length.span_of(header.now_ms - plan_saved_ms)}`
}

// A plan read in flight, then the saved plan's age, at the right end of the queued rule rather than on
// the header's first line, which a narrow pane cuts (joshuafolkken/kit#8512); none when neither is.
function queued_tail(header: BoardHeader): string | undefined {
	const parts = [loading_part(header), saved_part(header)].filter((part) => part !== undefined)

	return parts.length === 0 ? undefined : parts.join(GAP)
}

// The theme a screen draws in; a chat frame takes none, even recorded off a themed board.
function screen_theme(header: BoardHeader): BoardHeader['theme'] {
	return header.form === 'screen' ? header.theme : undefined
}

// The alert level a themed screen draws at the right end of the throughput rule (joshuafolkken/kit#8513),
// drawn as the base look's field (joshuafolkken/kit#8917), which the theme host draws its own level over.
function alert_part(header: BoardHeader): string | undefined {
	const theme = screen_theme(header)

	if (theme === undefined) return undefined

	return run_board_theme_defs.BASE_LOOK.alert(run_board_header_defcon.level_of(header))
}

// The children drawn as running, with the single runs beside them (joshuafolkken/kit#8482,
// joshuafolkken/kit#8993): only their operations are the run's newest.
function running_issues(layout: BoardLayout): ReadonlySet<number> {
	const rows = [...layout.active, ...run_board_layout_rows.single_rows(layout)]
	const running = rows.filter((row) => row.state === 'running')

	return new Set(running.map((row) => row.number))
}

// What the run is doing now (`run-board-now.ts`); demo mode's PROGRESS where the board shows one.
function now_line(counts: BoardCounts, header: BoardHeader): NowLine | undefined {
	if (header.demo_now !== undefined) return header.demo_now

	return run_board_now.line_of({
		now_ms: header.now_ms,
		ended_ms: header.ended_ms,
		activity: header.activity,
		lane_capacity: header.lane_capacity,
		operations: header.operations,
		children: running_issues(layout_of(header)),
		running: counts.running,
		waiting: is_plan_read(header) ? counts.remaining : undefined,
		people: run_board_layout_rows.people_of(layout_of(header)).length,
	})
}

// The gauges the machine line draws: every one on a screen, the memory alone in a chat.
function machine_of(header: BoardHeader): MachineGauges | undefined {
	const { machine } = header

	if (machine === undefined || header.form === 'screen') return machine

	return { ...machine, cpu_percent: undefined, swap_mb_per_s: undefined }
}

// The machine before a gauge could be read: each gauge's icon, its figure unknown, apart as the gauges.
const MACHINE_UNKNOWN = [HEADER_ICONS.cpu, HEADER_ICONS.memory, HEADER_ICONS.swap]
	.map((icon) => `${icon} ${UNKNOWN}`)
	.join(GAP)

// The machine the run is on, each figure as narrow as it reads (joshuafolkken/kit#8478).
function machine_part(header: BoardHeader): string {
	return run_board_machine_line.line_of(machine_of(header)) ?? MACHINE_UNKNOWN
}

// The lines' cells of one column, the narrower padded to the wider as the terminal counts them, the
// column at least `least` columns wide.
function column_of(cells: ReadonlyArray<string>, least = 0): Array<string> {
	const width = Math.max(least, ...cells.map((cell) => run_board_fit.width_of(cell)))

	return cells.map((cell) => cell_of(cell, width))
}

// The columns read across, one line per cell of the first, an empty cell left out.
function lines_of(columns: ReadonlyArray<ReadonlyArray<string>>): Array<string> {
	const [first = [], ...rest] = columns

	return first.map((cell, row) =>
		[cell, ...rest.map((column) => column[row])].filter(Boolean).join(GAP),
	)
}

// The time circuits (joshuafolkken/kit#8478): the names, the clocks, the signed times, then the machine
// over the notice slot over what the run is doing now — in every state the board can be in. The finish
// and what is left are faint while the plan is a saved one; the names, clocks and times take their row's
// circuit where the theme has them (joshuafolkken/kit#8673).
function header_lines(header: BoardHeader): Array<string> {
	const counts = counts_of(layout_of(header))
	const mark = mark_of(header, counts.running)
	const now = now_line(counts, header)
	const left = left_of(header)
	const finish = finish_of(header)
	const theme = screen_theme(header)
	const columns = [
		column_of(run_board_header_names.names_of(mark, { ...header, theme }), NAMES_WIDTH),
		column_of(planned_first(header, clocks_of(header, finish))),
		planned_first(header, time_parts(header, mark, now, left)),
	]

	columns.push([
		machine_part(header),
		notice_of(header),
		now === undefined ? '' : now_text(now, header),
	])

	return lines_of(columns)
}

// The third line's kind as the legend names it, `undefined` where the line's own words name it.
function now_legend(header: BoardHeader): string | undefined {
	const now = now_line(counts_of(layout_of(header)), header)

	return now?.legend === undefined ? undefined : `${now.icon} ${now.legend}`
}

// The estimated finish as the legend names it, on a frame that draws it alone.
function estimate_legend(header: BoardHeader): string | undefined {
	return left_of(header) === undefined ? undefined : run_board_estimate.LEGEND
}

// The key the third line's words carry where the board types rows (`run-board-header-time.ts`), so a
// frame knows them typed; none while the line names no words.
function now_key(header: BoardHeader): string | undefined {
	const now = now_line(counts_of(layout_of(header)), header)

	return now === undefined ? undefined : run_board_row_key.key_of('now', now.text)
}

// The third line's icon, so the legend names the phase it draws.
function now_icon(header: BoardHeader): string | undefined {
	return now_line(counts_of(layout_of(header)), header)?.icon
}

const run_board_header = {
	alert_part,
	counts_of,
	dated_clocks,
	estimate_legend,
	header_lines,
	is_plan_read,
	lanes_tail,
	now_icon,
	now_key,
	now_legend,
	queued_tail,
	run_mark_of,
	warning_of,
}

export { run_board_header }
export type { BoardCounts, BoardForm, BoardHeader, BoardUsage, MarkHeader }
