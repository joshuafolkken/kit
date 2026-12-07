import type { EpicChild } from '#scripts/epic/epic-graph'
import { run_board_fixture } from '#scripts/run/board/run-board-fixture'
import { run_board_labels } from '#scripts/run/board/run-board-labels'
import type { BoardPlan } from '#scripts/run/board/run-board-layout'
import type { RunEvent } from '#scripts/run/event/run-event-stream'
import { describe, expect, it } from 'vitest'
import { run_board_tick } from './run-board-tick'

// joshuafolkken/kit#4080: a parked child a person released by removing `needs-decision` stayed drawn 💤
// and counted in the header's `💤 N`. Read open without the label, it is drawn where the plan places
// it — here waiting on its declared start time.

const { LOCAL, START, WORDS, harness } = run_board_fixture
const { FRESH_STATE, tick } = run_board_tick
const ISSUE = 4067
const TITLE = 'Measure the gate unit leg'
const REPO = 'joshuafolkken/kit'
const HOUR_MS = 3_600_000
// joshuafolkken/kit#4848: ahead of the harness clock and behind the wall clock, so a board that read the
// wall clock would draw the row due.
const FUTURE = '2026-10-08T10:00Z'
const FUTURE_MS = Date.parse(FUTURE)
const RELEASED_LABELS = ['auto-ok', 'run:lane']

function event_of(pos: number, at: string, kind: string, verb: string): RunEvent {
	return { pos, at, kind, text: `#${String(ISSUE)} ${verb}` }
}

const LAUNCH = event_of(1, '2026-10-07T04:00:00.000Z', 'child-launch', 'launched')

// Parked before the board's clock, so the listing the board reads is read after the park.
function local_parked(verb: string): typeof LOCAL {
	return { ...LOCAL, events: [LAUNCH, event_of(2, '2026-10-07T04:24:00.000Z', 'park', verb)] }
}

const LOCAL_PARKED = local_parked('parked (needs-decision)')

function plan_with(labels: ReadonlyArray<string>): BoardPlan {
	const child: EpicChild = {
		number: ISSUE,
		repo: REPO,
		state: 'OPEN',
		labels,
		blocked_by: [],
		body: `## 背景\n\n- 実施可能日: ${FUTURE}\n`,
	}

	return {
		waves: { waves: [], unreached: [child] },
		tracked: new Map(),
		context: { repo: REPO, titles: new Map([[ISSUE, TITLE]]), open_numbers: new Set([ISSUE]) },
		labels: new Map([[ISSUE, labels]]),
	}
}

async function frame_with(
	labels: ReadonlyArray<string>,
	local = LOCAL_PARKED,
	now_ms = START,
): Promise<Array<string>> {
	const { ports, frames, clock } = harness(local, [plan_with(labels)])

	clock.now_ms = now_ms
	await tick(FRESH_STATE, ports)

	return (frames.at(-1) ?? '').split('\n')
}

function row_of(lines: ReadonlyArray<string>): string | undefined {
	return lines.find((line) => line.includes(String(ISSUE)))
}

// The lanes rule, whose end draws the tallies (joshuafolkken/kit#8514).
function lanes_rule(lines: ReadonlyArray<string>): string | undefined {
	return lines.find((line) => line.includes('🧵'))
}

describe('run_board_tick.tick — a parked child a person released', () => {
	it('draws it waiting on its start time and leaves it out of the parked count', async () => {
		const lines = await frame_with(RELEASED_LABELS)
		const not_before = `📅 ${run_board_labels.day_minute_of(FUTURE_MS)}`
		const row = row_of(lines)

		expect(row).not.toContain('💤')
		expect(row).toContain(not_before)
		expect(lines.indexOf(row ?? '')).toBeGreaterThan(
			lines.findIndex((line) => line.includes(`🔗 ${WORDS.waiting}`)),
		)
		expect(lanes_rule(lines)).toContain('💤 0')
	})

	// joshuafolkken/kit#4848: the start time is weighed against the board's clock, not the wall clock.
	it('stops drawing the start time once the board’s clock passes it', async () => {
		const row = row_of(await frame_with(RELEASED_LABELS, LOCAL_PARKED, FUTURE_MS + HOUR_MS))

		expect(row).not.toContain('📅')
	})

	// joshuafolkken/kit#8084: re-queued after its park, it waits on its start time by the board's clock
	// rather than drawing as a ⏳ retry a free lane starts.
	it('draws a child re-queued after its park waiting on its start time', async () => {
		const retry = event_of(3, '2026-10-07T04:25:00.000Z', 'add', 'retry')
		const local = { ...LOCAL_PARKED, events: [...LOCAL_PARKED.events, retry] }
		const lines = await frame_with(RELEASED_LABELS, local)
		const row = row_of(lines)

		expect(row).toContain(`📅 ${run_board_labels.day_minute_of(FUTURE_MS)}`)
		expect(lines.join('\n')).not.toContain('next free lane')
	})

	// joshuafolkken/kit#4099: drawn 🙋 and counted as remaining, as it still waits on a decision.
	it('keeps a child still carrying needs-decision on a decision and counted as remaining', async () => {
		const lines = await frame_with([...RELEASED_LABELS, 'needs-decision'])

		expect(row_of(lines)).toContain(`🙋 ${String(ISSUE)}`)
		expect(lanes_rule(lines)).toContain('✅ 0/1')
	})

	// joshuafolkken/kit#4127: the findings section read the park off the stream and kept saying it.
	it('leaves its park out of the findings section', async () => {
		const lines = await frame_with(RELEASED_LABELS, local_parked('waiting on #4065'))

		expect(lines.join('\n')).not.toContain('(waiting on #4065)')
		expect(lines.filter((line) => line.includes('💤'))).toStrictEqual([lanes_rule(lines)])
	})
})
