import { stripVTControlCharacters } from 'node:util'
import type { BoardHeader } from '#scripts/run/board/run-board-header'
import type { BoardLayout, BoardRow } from '#scripts/run/board/run-board-layout'
import type { ItemState } from '#scripts/run/board/run-board-status'
import type { ThroughputRow } from '#scripts/run/board/run-board-throughput'
import { describe, expect, it } from 'vitest'
import { run_board_render } from './run-board-render'
import { run_board_render_fixture } from './run-board-render-fixture'

// joshuafolkken/kit#9228: a lane waiting on a person gives way as the lanes do, after the throughput,
// the usage and the empty seats; the 🙋 decision section's rows, and the 🏠 runs', before all three.

const { EMPTY_LAYOUT, MINUTE, STARTED, header } = run_board_render_fixture
const WIDE = 200
const SEAT = '💺'
const THROUGHPUT = '24h'
const USAGE = 'GitHub'
const LIMIT = { remaining: 4827, limit: 5000, reset_ms: STARTED }
const RATE_LIMIT = { core: LIMIT, graphql: LIMIT, transport: 'graphql' } as const
const SEATED: Partial<BoardHeader> = { lane_limit: 2, occupied_count: 0, seats: {} }
const HOUR = 60 * MINUTE
const THROUGHPUT_ROW: ThroughputRow = {
	label: '24h',
	cells: [{ start_ms: 0, end_ms: HOUR, done: 2, active_ms: HOUR }],
	active_ms: HOUR,
	done: 2,
	per_hour: 2,
	peak: undefined,
	now: undefined,
}

function row(number: number, state: ItemState, started_minute = 0): BoardRow {
	const status = { state, started_ms: STARTED + started_minute * MINUTE, ended_ms: undefined }

	return { number, title: `Issue ${String(number)}`, kind: undefined, state, status, waits: [] }
}

function single(number: number): { name: string; row: BoardRow } {
	return { name: 'fullrun', row: row(number, 'human') }
}

// What each frame draws of `texts`, from the whole frame to the shortest.
function shown(
	texts: ReadonlyArray<string>,
	layout: Partial<BoardLayout>,
	extra: Partial<BoardHeader> = SEATED,
): Array<Array<string>> {
	const view = {
		header: header({
			layout: { ...EMPTY_LAYOUT, ...layout },
			quotas: { claude: undefined, codex: undefined },
			rate_limit: RATE_LIMIT,
			...extra,
		}),
		notes: [],
		throughput: [THROUGHPUT_ROW],
	}
	const tallest = run_board_render.render(view).length
	const heights = Array.from({ length: tallest }, (_, index) => tallest - index)

	return heights.map((rows) => {
		const lines = run_board_render.render({ ...view, size: { rows, columns: WIDE } })
		const frame = lines.map((line) => stripVTControlCharacters(line)).join('\n')

		return texts.filter((text) => frame.includes(text))
	})
}

// Whether the whole frame draws `first`, every frame that draws it draws `second` too, and some frame
// draws `second` alone.
function outlives(frames: ReadonlyArray<Array<string>>, second: string, first: string): boolean {
	const is_drawn = frames[0]?.includes(first) === true
	const is_kept = frames.every((texts) => !texts.includes(first) || texts.includes(second))

	return (
		is_drawn && is_kept && frames.some((texts) => texts.includes(second) && !texts.includes(first))
	)
}

describe('run_board_render.render a lane waiting on a person', () => {
	const PERSON = 'Issue 1'
	const DECISION = 'Issue 9'
	const layout = {
		earlier: [row(1, 'human', 2), row(2, 'running', 1), row(3, 'running', 3)],
		people: [row(8, 'human'), row(9, 'human')],
	}

	it.each([THROUGHPUT, USAGE, SEAT])('outlives %s', (text) => {
		expect(outlives(shown([PERSON, text], layout), PERSON, text)).toBe(true)
	})

	it('gives way among the running lanes from the oldest', () => {
		const frames = shown([PERSON, 'Issue 2', 'Issue 3'], layout)

		expect(outlives(frames, PERSON, 'Issue 2')).toBe(true)
		expect(outlives(frames, 'Issue 3', PERSON)).toBe(true)
	})

	it('leaves the decision section’s rows giving way before the throughput', () => {
		expect(outlives(shown([DECISION, THROUGHPUT], layout), THROUGHPUT, DECISION)).toBe(true)
	})

	it('leaves a parked lane giving way before the one waiting on a person', () => {
		// Two, as one cut row only trades its line for the `more N` line.
		const parked = { earlier: [row(1, 'human'), row(2, 'parked', 5), row(3, 'parked', 5)] }
		const frames = shown([PERSON, 'Issue 2', 'Issue 3'], parked)

		expect(outlives(frames, PERSON, 'Issue 2')).toBe(true)
		expect(outlives(frames, PERSON, 'Issue 3')).toBe(true)
	})
})

describe('run_board_render.render a 🏠 runs row waiting on a person', () => {
	it('gives way before the throughput, beside a lane waiting on a person that stays', () => {
		const layout = { singles: [single(1), single(2)], earlier: [row(3, 'human')] }
		const frames = shown(['Issue 1', 'Issue 2', 'Issue 3', THROUGHPUT], layout)

		expect(outlives(frames, THROUGHPUT, 'Issue 1')).toBe(true)
		expect(outlives(frames, THROUGHPUT, 'Issue 2')).toBe(true)
		expect(outlives(frames, 'Issue 3', THROUGHPUT)).toBe(true)
	})

	it('gives way before the throughput on a single run’s own board', () => {
		const layout = { earlier: [row(1, 'human'), row(2, 'human')] }
		const frames = shown(['Issue 1', THROUGHPUT], layout, { run_name: 'fullrun' })

		expect(outlives(frames, THROUGHPUT, 'Issue 1')).toBe(true)
	})
})
