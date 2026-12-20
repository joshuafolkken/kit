import { run_board_render_lanes } from './render/run-board-render-lanes'
import { run_board_render_lead } from './render/run-board-render-lead'
import { run_board_render_row, type RowFrame } from './render/run-board-render-row'
import { run_board_fit } from './run-board-fit'
import type { BoardHeader, BoardUsage } from './run-board-header'
import type { BoardRow } from './run-board-layout'
import { run_board_usage } from './run-board-usage'

// The column every rule runs on to (joshuafolkken/kit#5520): where a running lane row's head ends when
// its title fills the title column, kept within the pane. It measures that row rather than the drawn ones,
// so the rules keep one width with no lane row, with any number of them and whatever their titles
// (joshuafolkken/kit#8247) or their numbers' digit counts — the number column's columns under or past its
// base go to or come from the title column (joshuafolkken/kit#9998, joshuafolkken/kit#10001). A pane
// narrower than that row's head runs every rule to its edge (joshuafolkken/kit#8663).

const { NUMBER_BASE, lane_cells_of, number_column_of } = run_board_render_lanes
const { head_text } = run_board_render_row
// The sum of no figures is the zero figure.
const NO_FIGURE = run_board_usage.sum_of([])
const NO_GROUP = { total: NO_FIGURE, top: [], entries: [] }
const PROBE_USAGE: BoardUsage = {
	lanes: new Map(),
	processes: {
		backlogrun: {
			total: NO_FIGURE,
			supervisor: NO_FIGURE,
			parent: NO_FIGURE,
			lanes: { count: 0, figure: NO_FIGURE },
		},
		apps: NO_GROUP,
		leftover: NO_GROUP,
	},
	scale: { cores: 1, total_bytes: 1 },
}

// The probe's number fills the number column's base, all nines, so the probe's title column is the
// whole one — not `number_column_of([])`'s, which a one-column number widens (joshuafolkken/kit#10001).
const PROBE_NUMBER = Number('9'.repeat(NUMBER_BASE))
const PROBE_COLUMN = number_column_of([{ number: PROBE_NUMBER }])
const PROBE: BoardRow = {
	number: PROBE_NUMBER,
	title: 'x'.repeat(PROBE_COLUMN.title_limit),
	kind: undefined,
	state: 'running',
	status: undefined,
	waits: [],
}

// The usage a frame that read none measures by: its cells' columns are as wide as with any usage, so a
// rule drawn before the first usage lands is as wide as after it (joshuafolkken/kit#8957).
function probe_header(header: BoardHeader): BoardHeader {
	return { ...header, usages: header.usages ?? PROBE_USAGE }
}

function rule_width(frame: RowFrame): number {
	const indent = run_board_render_lead.indent_of(PROBE)
	const lane_frame = {
		...frame,
		...PROBE_COLUMN,
		cells: lane_cells_of(probe_header(frame.header), [PROBE]),
		is_lane_row: true,
	}
	const end = run_board_fit.width_of(`${indent}${head_text(PROBE, lane_frame)}`)

	return Math.min(end, frame.columns ?? Infinity)
}

const run_board_rule_width = { rule_width }

export { run_board_rule_width }
