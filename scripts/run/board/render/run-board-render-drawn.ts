import { run_board_estimate } from '#scripts/run/board/run-board-estimate'
import { run_board_first_lane } from '#scripts/run/board/run-board-first-lane'
import { run_board_header, type BoardHeader } from '#scripts/run/board/run-board-header'
import { run_board_header_time } from '#scripts/run/board/run-board-header-time'
import { run_board_labels } from '#scripts/run/board/run-board-labels'
import type { BoardRow } from '#scripts/run/board/run-board-layout'
import { run_board_layout_rows } from '#scripts/run/board/run-board-layout-rows'
import { run_board_render_checks } from './run-board-render-checks'
import { run_board_render_found } from './run-board-render-found'
import type { LegendDrawn } from './run-board-render-legend'
import { run_board_render_quota } from './run-board-render-quota'
import { run_board_render_tail } from './run-board-render-tail'
import { run_board_render_waits } from './run-board-render-waits'

// What a `run:board` frame draws, read for its legend (joshuafolkken/kit#4047): every icon a phase may be
// drawn with — the rows' leads, the header's third line and the rows' ends — the activity kinds their
// words leave unnamed, the header's estimated finish (joshuafolkken/kit#4044), and a followup row's checks
// (joshuafolkken/kit#3770).

const { HEADER_ICONS, NOW_ICONS, WORDS } = run_board_labels

function present(icons: ReadonlyArray<string | undefined>): Set<string> {
	return new Set(icons.filter((icon) => icon !== undefined))
}

// The lanes rule stands ⏰ over the lanes' times wherever a lanes section is drawn.
function has_lanes(header: BoardHeader): boolean {
	const { layout } = header

	return layout !== undefined && run_board_layout_rows.lanes_drawn(layout).length > 0
}

// A lane row draws 🧍 in its indent (joshuafolkken/kit#4625).
function has_solo_lane(header: BoardHeader): boolean {
	const { layout } = header
	const lanes = layout === undefined ? [] : run_board_layout_rows.lanes_drawn(layout)

	return lanes.some((row) => row.is_solo === true)
}

// 🎯 where the header or a row's end draws it (joshuafolkken/kit#7920).
function estimate_of(header: BoardHeader, rows: ReadonlyArray<BoardRow>): string | undefined {
	const is_drawn = rows.some((row) => run_board_estimate.is_finish_drawn(row, header))
	const row_legend = is_drawn ? run_board_estimate.LEGEND : undefined

	return run_board_header.estimate_legend(header) ?? row_legend
}

// 📴 where it stands in the notice slot, the network down (joshuafolkken/kit#7895, #8475).
function offline_of(header: BoardHeader): string | undefined {
	return run_board_header_time.is_offline(header)
		? `${HEADER_ICONS.offline} ${WORDS.offline}`
		: undefined
}

// The third line's kinds, ⏰ where the lanes rule stands it over the lanes' times, then the estimated
// finish, the time to the first lane and the outage.
function named_of(
	header: BoardHeader,
	icons: ReadonlySet<string>,
	rows: ReadonlyArray<BoardRow>,
): Array<string> {
	const is_operation = icons.has(NOW_ICONS.operation)
	const operation = is_operation ? `${NOW_ICONS.operation} ${WORDS.operation}` : undefined
	const elapsed = has_lanes(header) ? `${HEADER_ICONS.elapsed} ${WORDS.elapsed}` : undefined
	const legends = [
		run_board_header.now_legend(header),
		operation,
		elapsed,
		estimate_of(header, rows),
		run_board_first_lane.legend(header),
		offline_of(header),
	]

	return legends.filter((legend) => legend !== undefined)
}

// `leads` is the icons the rows lead with, which the frame's rows already know.
function drawn_of(
	header: BoardHeader,
	rows: ReadonlyArray<BoardRow>,
	leads: ReadonlySet<string>,
): LegendDrawn {
	const ends = rows.flatMap((row) => [
		run_board_render_tail.phase_icon(row),
		run_board_render_tail.activity_icon(row, header),
	])
	const icons = present([...leads, run_board_header.now_icon(header), ...ends])
	const checks = rows.flatMap((row) => run_board_render_tail.checks_of(row, header) ?? [])

	return {
		leads,
		icons,
		named: named_of(header, icons, rows),
		checks: run_board_render_checks.legend_of(checks),
		held: run_board_render_waits.legend_of(header),
		quota: header.quotas === undefined ? [] : run_board_render_quota.LEGEND,
		solo: has_solo_lane(header),
		overrun: rows.some((row) => run_board_render_found.is_still(row, header)),
	}
}

const run_board_render_drawn = { drawn_of }

export { run_board_render_drawn }
