import type { RunEvent } from '#scripts/run/event/run-event-stream'
import { describe, expect, it } from 'vitest'
import { lane_implement_signals } from './lane-implement-signals'
import { lane_implement_signals_record, type SignalsIo } from './lane-implement-signals-record'
import type { ToolCall } from './lane-transcript-calls'

// joshuafolkken/kit#6983: a lane's implement signals are written once, as its run first reaches the gate.

const ISSUE = '6983'

const ROOT = '/repo'
const PLANNED_AT = '2026-11-16T00:00:00Z'
const WIDENED = 'scripts/widened.ts'

function io_of(
	events: ReadonlyArray<RunEvent>,
	emitted: Array<string>,
	overrides: Partial<SignalsIo> = {},
): SignalsIo {
	return {
		read: async () => await events,
		emit: async (_kind, text) => {
			emitted.push(text)
			await Promise.resolve()
		},
		calls: () => [],
		planned: () => [],
		widened: () => 0,
		root: ROOT,
		...overrides,
	}
}

describe('lane_implement_signals_record.record', () => {
	it('writes the signals when the issue recorded none', async () => {
		const emitted: Array<string> = []

		await lane_implement_signals_record.record(ISSUE, io_of([], emitted))

		expect(emitted).toEqual([
			'#6983 signals edits=0 test-related=0 lint-related=0 investigations=0 unplanned=0 untouched=0 widened=0',
		])
	})

	it('writes nothing twice', async () => {
		const emitted: Array<string> = []
		const text = 'any'
		const events = [
			{
				pos: 1,
				at: '2026-11-10T00:00:00.000Z',
				kind: lane_implement_signals.KIND,
				text: `#${ISSUE} signals edits=1 ${text}`,
			},
		]

		await lane_implement_signals_record.record(ISSUE, io_of(events, emitted))

		expect(emitted).toEqual([])
	})
})

function edit_of(file: string): ToolCall {
	return {
		session_id: 's',
		lane: 'l',
		started_ms: 0,
		duration_ms: 1,
		tool: 'Edit',
		background: false,
		command: undefined,
		subagent: undefined,
		output: '',
		file_path: `${ROOT}/${file}`,
	}
}

// joshuafolkken/kit#10006: a file the edit hook widened the plan by is planned, and counted as widened.
describe('lane_implement_signals_record.record widened plan', () => {
	it('counts an edit the plan was widened by as widened, not unplanned', async () => {
		const emitted: Array<string> = []
		const io = io_of([], emitted, {
			calls: () => [edit_of(WIDENED)],
			planned: () => [WIDENED],
			widened: () => 1,
		})

		await lane_implement_signals_record.record(ISSUE, io)

		expect(emitted).toEqual([
			'#6983 signals edits=1 test-related=0 lint-related=0 investigations=0 unplanned=0 untouched=0 widened=1',
		])
	})
})

// joshuafolkken/kit#7640 widens the plan from the edit hook before the gate; joshuafolkken/kit#10006
// keeps the widened files planned, since an overlap probe cleared each one.
describe('lane_implement_signals_record.declared_paths', () => {
	it('holds the plan and its cleared history, the files a widening added among them', () => {
		const [planned, earlier] = ['a.ts', 'earlier.ts']
		const plan = {
			issue: Number(ISSUE),
			paths: [planned, WIDENED],
			cleared_paths: [earlier],
			widened_paths: [WIDENED],
			planned_at: PLANNED_AT,
		}

		expect(lane_implement_signals_record.declared_paths(plan)).toEqual([planned, WIDENED, earlier])
	})

	it('holds the plan alone when it has no cleared history', () => {
		const plan = { issue: Number(ISSUE), paths: [WIDENED], planned_at: PLANNED_AT }

		expect(lane_implement_signals_record.declared_paths(plan)).toEqual([WIDENED])
	})
})
