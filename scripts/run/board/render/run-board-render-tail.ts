import { styleText } from 'node:util'
import { MS_PER_MINUTE } from '#scripts/lib/timeouts'
import { run_board_earlier_marks } from '#scripts/run/board/run-board-earlier-marks'
import { run_board_estimate } from '#scripts/run/board/run-board-estimate'
import type { BoardHeader } from '#scripts/run/board/run-board-header'
import { run_board_header_time } from '#scripts/run/board/run-board-header-time'
import { run_board_labels, type TextColor } from '#scripts/run/board/run-board-labels'
import type { BoardRow } from '#scripts/run/board/run-board-layout'
import { run_board_layout_rows } from '#scripts/run/board/run-board-layout-rows'
import { run_board_length } from '#scripts/run/board/run-board-length'
import { run_board_now, type TimedLine } from '#scripts/run/board/run-board-now'
import type { Phase } from '#scripts/run/board/run-board-phase'
import { run_board_phases } from '#scripts/run/board/run-board-phases'
import type { PrChecks } from '#scripts/run/event/run-event-checks'
import { run_board_render_checks } from './run-board-render-checks'
import { run_board_render_shed } from './run-board-render-shed'
import { run_board_render_waits } from './run-board-render-waits'

// The end of a running row (joshuafolkken/kit#3769, #4043, #4292): its finish in aligned columns
// (#7994), then the kind and the age of the newest
// thing the child did, the board's own length (`1°01′05″`), right-aligned to the widest any running
// row draws, so a `2°05′30″` and a `40″` end in one column. The phase's icon and how long the child has
// stood at it lead the row (`run-board-render-lead.ts`), so the event that entered the phase is not
// drawn again here. A settled or a waiting row draws none. A lane held in the core budget draws the
// check it holds in the newest activity's place (#4052), its reason and time leading the row.

const { PHASE_ICONS, span_of } = run_board_labels
const { is_live } = run_board_earlier_marks
const { fitted_span_of } = run_board_length
const { check_of, held_of } = run_board_render_waits
const { checks_part } = run_board_render_checks
const { is_shed } = run_board_render_shed
// A phase past twice its usual time is drawn as long, past three times as alarming.
const LONG_FACTOR = 2
const ALARM_FACTOR = 3
// The least a usual time counts as: the ledger's median for a stage of seconds (preflight, sync,
// report) is near zero, and scaled as it is it would draw a healthy few-second stage as alarming.
const USUAL_FLOOR_MINUTES = 2
const USUAL_FLOOR_MS = USUAL_FLOOR_MINUTES * MS_PER_MINUTE
// A finish moved by no more than this many minutes draws no drift.
const DRIFT_FLOOR_MINUTES = 1

interface TimedActivity {
	icon: string
	since_ms: number
}

interface Finish {
	stamp: string
	drift: string
}

function phase_color(elapsed_ms: number, usual_ms: number | undefined): TextColor | undefined {
	if (usual_ms === undefined) return undefined
	const usual = Math.max(usual_ms, USUAL_FLOOR_MS)

	if (elapsed_ms <= usual * LONG_FACTOR) return undefined

	return elapsed_ms > usual * ALARM_FACTOR ? 'red' : 'yellow'
}

function tinted(text: string, color: TextColor | undefined): string {
	return color === undefined ? text : styleText(color, text)
}

// The phase the row leads with and when the child got there, `undefined` where no event said when.
function current_of(row: BoardRow): { phase: Phase; since_ms: number } | undefined {
	const { track = [], phase_ms } = row.status ?? {}
	const phase = track.at(-1)

	return phase === undefined || phase_ms === undefined ? undefined : { phase, since_ms: phase_ms }
}

// A column's width: the widest text `text_of` gives `row` or any running row in this frame, `0` where
// none gives one.
function column_width(
	row: BoardRow,
	header: BoardHeader,
	text_of: (other: BoardRow) => string | undefined,
): number {
	const rows = run_board_layout_rows.lane_rows(
		header.layout ?? run_board_layout_rows.EMPTY_LAYOUT,
		[],
	)
	const widths = [row, ...rows].map((other) => (is_live(other) ? (text_of(other)?.length ?? 0) : 0))

	return Math.max(0, ...widths)
}

// What a phase is timed up to: now for a running row, the stop for a stopped lane's — so its phase time
// freezes there (joshuafolkken/kit#6577); `undefined` for any other row.
function phase_end(row: BoardRow, header: BoardHeader): number | undefined {
	if (is_live(row)) return header.now_ms

	return row.state === 'stopped' ? row.status?.ended_ms : undefined
}

// The usual time a phase is colored against; none for the gate and review before the ship launch,
// which the ship's own stages' times do not measure (joshuafolkken/kit#9428).
function usual_of(row: BoardRow, header: BoardHeader, phase: Phase): number | undefined {
	if (run_board_phases.is_pre_ship(row.status?.track ?? [])) return undefined

	return header.usual?.get(phase)
}

// How long the child has stood at its phase, the host's stops left out (joshuafolkken/kit#7905),
// right-aligned to `width` and colored against the phase's usual time; blanks where no event said when
// it got there, so what follows still starts in its column.
function phase_time(row: BoardRow, header: BoardHeader, width: number): string {
	const current = current_of(row)
	const end = phase_end(row, header)

	if (current === undefined || end === undefined) return ' '.repeat(width)

	const elapsed = run_board_estimate.phase_spent(row.status, end) ?? 0
	const text = fitted_span_of(elapsed, width, 'down').padStart(width)

	return tinted(text, phase_color(elapsed, usual_of(row, header, current.phase)))
}

// The icon of the phase a running row's end draws, `undefined` where it draws blanks — named by the
// legend, since a held row leads with 🚧 instead.
function phase_icon(row: BoardRow): string | undefined {
	const current = is_live(row) ? current_of(row) : undefined

	return current === undefined ? undefined : PHASE_ICONS[current.phase]
}

// The newer of the child's newest operation and its newest event, read as the header's third line
// reads it, so the two never disagree on what is newest.
function newest_of(row: BoardRow, header: BoardHeader): TimedLine | undefined {
	return run_board_now.newest_of({
		operations: header.operations,
		lane_events: header.activity.lane_events,
		children: new Set([row.number]),
	})
}

// The newest activity with when it happened, `undefined` where nothing said when.
function newest_timed(row: BoardRow, header: BoardHeader): TimedActivity | undefined {
	const newest = newest_of(row, header)
	const since_ms = newest?.since_ms

	return newest === undefined || since_ms === undefined
		? undefined
		: { icon: newest.icon, since_ms }
}

// A running row whose lane no core-budget wait holds.
function is_free(row: BoardRow, header: BoardHeader): boolean {
	return is_live(row) && held_of(row, header) === undefined
}

// A row in followup with its pull request's checks on the stream (joshuafolkken/kit#3770), whose end
// draws them in place of its newest activity — unless its lane is held, whose wait is drawn instead.
function checks_of(row: BoardRow, header: BoardHeader): PrChecks | undefined {
	if (!is_free(row, header) || current_of(row)?.phase !== 'followup') return undefined

	return header.activity.pr_checks?.get(row.number)
}

// The event that entered the row's phase, whose time the phase part already draws.
function is_phase_event(newest: TimedActivity, row: BoardRow): boolean {
	return newest.since_ms === current_of(row)?.since_ms
}

// The newest activity a running row's end draws: none where the row draws its checks or its wait in
// its place, nor where it is the event that entered the phase.
function drawn_activity(row: BoardRow, header: BoardHeader): TimedActivity | undefined {
	if (!is_free(row, header) || checks_of(row, header) !== undefined) return undefined

	const newest = newest_timed(row, header)

	if (newest === undefined || is_phase_event(newest, row)) return undefined

	return newest
}

function activity_span(row: BoardRow, header: BoardHeader): string | undefined {
	const newest = drawn_activity(row, header)

	return newest === undefined ? undefined : span_of(header.now_ms - newest.since_ms)
}

// The newest activity as its kind's icon and its age, right-aligned to the widest any running row
// draws and `0″`'s at the least, aged as the `💓` is; nothing where the row draws none.
function activity_part(row: BoardRow, header: BoardHeader): string {
	const newest = drawn_activity(row, header)

	if (newest === undefined) return ''

	const widest = column_width(row, header, (other) => activity_span(other, header))
	const width = Math.max(span_of(0).length, widest)
	const age = header.now_ms - newest.since_ms

	return run_board_header_time.aged(`${newest.icon} ${span_of(age).padStart(width)}`, age)
}

// Whether a row ends on a tail: a running row and an earlier run's lane only.
function is_tailed(row: BoardRow): boolean {
	return is_live(row)
}

// How far a row's finish moved from its launch's, in whole minutes: `+N′` later, `−N′` sooner, none
// within a minute. `row_finish` reads the longer lanes' median against the median of all, so a row
// only draws `+N′`; `−N′` is kept for a drift read otherwise.
function drift_of(drift_ms: number): string {
	const minutes = Math.round(drift_ms / MS_PER_MINUTE)

	if (Math.abs(minutes) <= DRIFT_FLOOR_MINUTES) return ''

	return minutes > 0 ? `+${String(minutes)}′` : `−${String(-minutes)}′`
}

// A running row's finish as its stamp and its drift, `🎯 14:52` and `+21′` (joshuafolkken/kit#7920)
// — the run's finish read for this lane alone, so it moves as the lane does; `🎯 —` and no drift where
// no lane total is measured; `undefined` where the row draws no finish.
function finish_of(row: BoardRow, header: BoardHeader): Finish | undefined {
	if (!run_board_estimate.is_finish_drawn(row, header)) return undefined

	const finish = run_board_estimate.row_finish(row, header)

	if (finish === undefined) return { stamp: run_board_estimate.UNKNOWN, drift: '' }

	return {
		stamp: run_board_estimate.stamp_of(header.now_ms, finish.finish_ms),
		drift: drift_of(finish.drift_ms),
	}
}

// A running row's finish in two columns aligned across the frame (joshuafolkken/kit#7994): the stamp
// left-aligned, the drift right-aligned, so the activity after it starts in one column; blanks of that
// width where the row draws none; nothing where no running row draws one.
function aligned_finish(row: BoardRow, header: BoardHeader): string {
	const stamp_width = column_width(row, header, (other) => finish_of(other, header)?.stamp)
	const drift_width = column_width(row, header, (other) => finish_of(other, header)?.drift)
	const finish = finish_of(row, header) ?? { stamp: '', drift: '' }
	const drift = drift_width === 0 ? '' : ` ${finish.drift.padStart(drift_width)}`

	return stamp_width === 0 ? '' : `${finish.stamp.padEnd(stamp_width)}${drift}`
}

// The finish a row draws: aligned, or — on a row that gives up `shed` cells — its stamp alone, unaligned,
// then none (`run-board-render-shed.ts`).
function finish_part(row: BoardRow, header: BoardHeader, shed: number): string {
	if (is_shed('finish', shed)) return ''

	if (is_shed('drift', shed)) return finish_of(row, header)?.stamp ?? ''

	return aligned_finish(row, header)
}

// What a running row draws after its finish — the check its held lane waits to run, its pull
// request's checks in followup, or its newest activity.
function end_of(row: BoardRow, header: BoardHeader, shed: number): Array<string> {
	const held = held_of(row, header)

	if (held !== undefined) return [check_of(held)]

	const checks = checks_of(row, header)

	if (checks !== undefined) return [checks_part(checks, header.pull_link, shed)]

	return [activity_part(row, header)]
}

// A running row's finish while the run goes on, then its end, with `shed` of its cells given up;
// nothing for any other row.
function tail_of(row: BoardRow, header: BoardHeader, shed = 0): Array<string> {
	if (!is_tailed(row)) return []

	return [finish_part(row, header, shed), ...end_of(row, header, shed)]
}

// The icon a row's end draws for its newest activity, so the legend names it — none where the row
// draws its checks, its wait or the phase's own event in its place.
function activity_icon(row: BoardRow, header: BoardHeader): string | undefined {
	return drawn_activity(row, header)?.icon
}

const run_board_render_tail = {
	activity_icon,
	checks_of,
	drift_of,
	phase_icon,
	phase_time,
	tail_of,
}

export { run_board_render_tail }
