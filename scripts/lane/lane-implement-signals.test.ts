import type { RunEvent } from '#scripts/run/event/run-event-stream'
import { describe, expect, it } from 'vitest'
import { lane_implement_signals, type ImplementSignals } from './lane-implement-signals'
import type { ToolCall } from './lane-transcript-calls'

// joshuafolkken/kit#6983: what a lane's implementation spent its time on, recorded as a trace and read
// back as cause keys.

const ROOT = '/repo'
const TEST_RELATED = 'pnpm josh test:related'
const ISSUE = 6983
const QUIET: ImplementSignals = {
	edits: 1,
	test_related: 1,
	lint_related: 1,
	investigations: 1,
	unplanned: 0,
	untouched: 0,
	widened: 0,
}
const PAST_BARS: ImplementSignals = {
	edits: 9,
	test_related: 3,
	lint_related: 3,
	investigations: 2,
	unplanned: 1,
	untouched: 0,
	widened: 0,
}
const PLANNED_FILE = 'scripts/a.ts'
const LANE_DIR = 'scripts/lane/'
const RUN_GLOB = 'scripts/run/*.ts'

function call(overrides: Partial<ToolCall>): ToolCall {
	return {
		session_id: 's',
		lane: 'l',
		started_ms: 0,
		duration_ms: 1,
		tool: 'Bash',
		background: false,
		command: undefined,
		subagent: undefined,
		output: '',
		...overrides,
	}
}

function event_of(text: string, kind: string = lane_implement_signals.KIND): RunEvent {
	return { pos: 1, at: '2026-11-10T00:00:00.000Z', kind, text }
}

describe('lane_implement_signals.counts_of', () => {
	it('counts distinct edited files, related reruns, investigator units and unplanned edits', () => {
		const calls = [
			call({ tool: 'Edit', file_path: `${ROOT}/scripts/a.ts` }),
			call({ tool: 'Write', file_path: `${ROOT}/scripts/a.ts` }),
			call({ tool: 'Edit', file_path: `${ROOT}/scripts/b.ts` }),
			call({ tool: 'Write', file_path: `${ROOT}/scripts/b.test.ts` }),
			call({ tool: 'Write', file_path: '/elsewhere/c.md' }),
			call({ tool: 'Write', file_path: `${ROOT}/.josh/tmp/body.md` }),
			call({ command: TEST_RELATED }),
			call({ command: TEST_RELATED }),
			call({ command: 'pnpm josh lint:related' }),
			call({ tool: 'Agent', subagent: { type: 'kit:investigator', model: undefined } }),
			call({ tool: 'Agent', subagent: { type: 'reviewer', model: undefined } }),
		]

		expect(lane_implement_signals.counts_of(calls, [PLANNED_FILE], ROOT)).toEqual({
			edits: 3,
			test_related: 2,
			lint_related: 1,
			investigations: 1,
			unplanned: 1,
			untouched: 0,
			widened: 0,
		})
	})
})

describe('lane_implement_signals.counts_of unplanned edits', () => {
	// joshuafolkken/kit#9666: a plan naming a directory, glob or bare file name covers the edits it meets,
	// as `untouched` already compares them.
	it('does not count an edit a planned directory, glob or bare file name meets', () => {
		const calls = [
			call({ tool: 'Edit', file_path: `${ROOT}/scripts/lane/lane-plan-probe.ts` }),
			call({ tool: 'Edit', file_path: `${ROOT}/scripts/run/tree-status.ts` }),
			call({ tool: 'Edit', file_path: `${ROOT}/scripts/board/theme/theme-names.ts` }),
			call({ tool: 'Edit', file_path: `${ROOT}/docs/outside.md` }),
		]
		const planned = [LANE_DIR, RUN_GLOB, 'theme-names.ts']

		expect(lane_implement_signals.counts_of(calls, planned, ROOT).unplanned).toBe(1)
	})

	// joshuafolkken/kit#10006: the files a widening added are planned and counted apart; a code edit no
	// claim meets stays unplanned.
	it('records the widened count and counts only the code edit no claim meets', () => {
		const calls = [
			call({ tool: 'Edit', file_path: `${ROOT}/scripts/widened.ts` }),
			call({ tool: 'Edit', file_path: `${ROOT}/scripts/stray.ts` }),
		]
		const planned = [PLANNED_FILE, 'scripts/widened.ts']

		expect(lane_implement_signals.counts_of(calls, planned, ROOT, 1)).toMatchObject({
			unplanned: 1,
			widened: 1,
		})
	})
})

describe('lane_implement_signals.counts_of untouched planned files', () => {
	// joshuafolkken/kit#9424: a declaration wider than the edit is recorded as the planned files left
	// unedited.
	it('counts the planned files the lane never edited', () => {
		const calls = [call({ tool: 'Edit', file_path: `${ROOT}/${PLANNED_FILE}` })]
		const planned = [PLANNED_FILE, 'scripts/b.ts', 'prompts/performance.md']

		expect(lane_implement_signals.counts_of(calls, planned, ROOT).untouched).toBe(2)
	})

	it('counts a planned directory, glob or bare file name as touched by an edit it meets', () => {
		const calls = [
			call({ tool: 'Edit', file_path: `${ROOT}/scripts/lane/lane-plan-probe.ts` }),
			call({ tool: 'Edit', file_path: `${ROOT}/scripts/run/tree-status.ts` }),
		]
		const planned = [LANE_DIR, RUN_GLOB, 'lane-plan-probe.ts', 'scripts/epic/']

		expect(lane_implement_signals.counts_of(calls, planned, ROOT).untouched).toBe(1)
	})
})

describe('lane_implement_signals.counts_of related commands', () => {
	it('counts a related run after a separator, not a search for its name or a longer command', () => {
		const calls = [
			call({ command: `cd /repo && ${TEST_RELATED} scripts/a.ts` }),
			call({ command: "grep -rn 'josh test:related' scripts" }),
			call({ command: 'pnpm josh test:related-watch' }),
			call({ command: 'echo pnpm josh lint:related' }),
		]

		expect(lane_implement_signals.counts_of(calls, [], ROOT)).toMatchObject({
			test_related: 1,
			lint_related: 0,
		})
	})
})

describe('lane_implement_signals.signals_of', () => {
	const signals = { ...QUIET, test_related: 4, unplanned: 2, untouched: 3, widened: 2 }

	it('reads back the newest signals the issue recorded', () => {
		const events = [
			event_of(lane_implement_signals.text_of(String(ISSUE), QUIET)),
			event_of(lane_implement_signals.text_of(String(ISSUE), signals)),
		]

		expect(lane_implement_signals.signals_of(events, ISSUE)).toEqual(signals)
	})

	it('ignores another issue, another kind and a lane phase', () => {
		const events = [
			event_of(lane_implement_signals.text_of(String(ISSUE + 1), signals)),
			event_of(lane_implement_signals.text_of(String(ISSUE), signals), 'note'),
			event_of(`#${String(ISSUE)} implement`),
		]

		expect(lane_implement_signals.signals_of(events, ISSUE)).toBeUndefined()
	})

	it('reads a widened count a signal written before it lacks as 0', () => {
		const text = `#${String(ISSUE)} signals edits=1 test-related=0 lint-related=0 investigations=0 unplanned=0 untouched=0`

		expect(lane_implement_signals.signals_of([event_of(text)], ISSUE)?.widened).toBe(0)
	})
})

describe('lane_implement_signals.keys_of', () => {
	it('names each signal past its bar', () => {
		const signals = { ...PAST_BARS, untouched: 5 }

		expect(lane_implement_signals.keys_of(signals)).toEqual([
			'plan divergence',
			'edited files',
			'test:related reruns',
			'lint:related reruns',
			'investigation units',
		])
	})

	it('names nothing at every bar', () => {
		const at_bars = {
			...QUIET,
			edits: 8,
			test_related: 2,
			lint_related: 2,
			untouched: 3,
			widened: 3,
		}

		expect(lane_implement_signals.keys_of(at_bars)).toEqual([])
	})
})
