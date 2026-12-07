import { describe, expect, it } from 'vitest'
import { run_board_render_fixture } from './render/run-board-render-fixture'
import { run_board_estimate } from './run-board-estimate'
import { run_board_fit } from './run-board-fit'
import { run_board_header, type BoardHeader } from './run-board-header'
import { run_board_labels } from './run-board-labels'
import type { LaneBands } from './run-board-lane-totals'
import type { BoardLayout, BoardRow } from './run-board-layout'
import type { Phase } from './run-board-phase'

// joshuafolkken/kit#4044: the estimated finish stands on the first line; a frame with no estimate draws
// no legend. joshuafolkken/kit#7770: it draws the local finish time, from
// the lanes' dispatch-to-merge totals.

const { EMPTY_LAYOUT, MINUTE, NOW, header, lines_of } = run_board_render_fixture
const LEGEND = '🎯 estimated finish'
const USUAL = new Map<Phase, number>([['implement', 20 * MINUTE]])
const TOTALS = [20 * MINUTE]
const BEATING = { last_event_ms: NOW - MINUTE, is_stopped: false }

function row(number: number, state: BoardRow['state']): BoardRow {
	return { number, title: undefined, kind: undefined, state, status: undefined, waits: [] }
}

// One child implementing for five minutes, one waiting in the wave after it.
const LAYOUT: BoardLayout = {
	...EMPTY_LAYOUT,
	active: [
		{
			...row(1, 'running'),
			status: {
				state: 'running',
				track: ['implement'],
				phase_ms: NOW - 5 * MINUTE,
				started_ms: NOW - 5 * MINUTE,
			},
		},
	],
	queued: [{ kind: 'row', row: row(2, 'waiting') }],
}

function lines_with(extra: Partial<BoardHeader> = {}): Array<string> {
	return lines_of(
		header({
			activity: BEATING,
			layout: LAYOUT,
			usual: USUAL,
			lane_totals: TOTALS,
			lane_limit: 1,
			...extra,
		}),
	)
}

// joshuafolkken/kit#8478: the finish heads the clock column, over now and the start, `--:--` where none
// is estimated, and no `~` — the 🎯 says it is an estimate.
const UNKNOWN_FINISH = '🎯 --:--'

// `🎯 HH:MM` for a finish `minutes` from now.
function estimate_at(minutes: number): string {
	return `🎯 ${run_board_labels.minute_of(NOW + minutes * MINUTE)}`
}

// The column `text` starts in on `line`.
function start_of(line: string | undefined, text: string): number {
	const drawn = line ?? ''

	expect(drawn).toContain(text)

	return run_board_fit.width_of(drawn.slice(0, drawn.indexOf(text)))
}

describe('run_board_header.header_lines estimated finish', () => {
	it('draws 🎯 HH:MM at the head of the clock column, then what is left', () => {
		const [first] = lines_with()

		// 15′ left of the running child, then 20′ for the waiting one on the one lane.
		expect(first).toContain(`${estimate_at(35)}  -  35′00″`)
	})

	it('keeps the 🎯/🕒/🚀 column aligned', () => {
		const [first, second, third] = lines_with()

		expect(start_of(first, '🎯')).toBe(start_of(second, '🕒'))
		expect(start_of(second, '🕒')).toBe(start_of(third, '🚀'))
	})

	// joshuafolkken/kit#4319: a 🔗 child waits for its blocker however many lanes are free.
	it('draws a dependency chain end to end', () => {
		const chain: BoardLayout = {
			...EMPTY_LAYOUT,
			queued: [
				{ kind: 'row', row: row(2, 'waiting') },
				{ kind: 'row', row: { ...row(3, 'waiting'), waits: ['2'] } },
			],
		}
		const [first] = lines_with({ layout: chain, lane_limit: 2 })

		expect(first).toContain(estimate_at(40))
	})

	it('draws the finish unknown without a lane total', () => {
		expect(lines_with({ lane_totals: [] })[0]).toContain(UNKNOWN_FINISH)
	})

	it('draws the finish unknown before the plan is read', () => {
		expect(lines_with({ plan_fetched_ms: undefined })[0]).toContain(UNKNOWN_FINISH)
	})

	it('draws the finish unknown and no legend for a stopped run', () => {
		const lines = lines_with({ activity: { ...BEATING, is_stopped: true } })

		expect(lines[0]).toContain(UNKNOWN_FINISH)
		expect(lines.join('\n')).not.toContain(LEGEND)
	})
})

// joshuafolkken/kit#8954: a row's finish and the header's 🎯 read the one banded source.
describe('run_board_header.header_lines estimated finish with a declared size', () => {
	const LARGE = 60 * MINUTE
	const bands: LaneBands = {
		totals: new Map([['large', Array.from({ length: 5 }, () => LARGE)]]),
		of_issue: new Map([[1, 'large']]),
	}
	const running_only: BoardLayout = { ...EMPTY_LAYOUT, active: LAYOUT.active }
	const RUNNING = LAYOUT.active[0] ?? row(1, 'running')

	it('draws the 🎯 the running row’s band foretells', () => {
		const [first] = lines_with({ layout: running_only, lane_bands: bands })

		// 55′ of the large band's 60′ left, not 15′ of the whole 20′.
		expect(first).toContain(estimate_at(55))
	})

	it('draws the row’s finish at the header’s 🎯', () => {
		const read = { now_ms: NOW, ended_ms: undefined, layout: running_only, lane_totals: TOTALS }
		const banded = { ...read, lane_bands: bands, lane_limit: 1 }
		const finish = run_board_estimate.row_finish(RUNNING, banded)

		expect(finish?.finish_ms).toBe(NOW + (run_board_estimate.left_ms(banded) ?? 0))
	})
})

describe('run_board_render legend for the estimated finish', () => {
	it('names 🎯 on a frame that draws it', () => {
		expect(lines_with().join('\n')).toContain(LEGEND)
	})

	// A running row ends on 🎯 (joshuafolkken/kit#7920), so only a frame with none draws no 🎯.
	it('leaves 🎯 out of a frame that draws none', () => {
		const layout = { ...EMPTY_LAYOUT, queued: LAYOUT.queued }

		expect(lines_with({ lane_totals: undefined, layout }).join('\n')).not.toContain(LEGEND)
	})

	// An ended run's 🎯 is when it ended, not an estimate, even where its activity never stopped.
	it('names no estimate for an ended run whose activity is not stopped', () => {
		const ended = header({ activity: BEATING, layout: LAYOUT, lane_totals: TOTALS, ended_ms: NOW })

		expect(run_board_header.estimate_legend(ended)).toBeUndefined()
		expect(run_board_header.estimate_legend({ ...ended, ended_ms: undefined })).toBe(LEGEND)
	})
})
