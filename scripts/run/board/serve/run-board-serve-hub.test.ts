import type { BoardGather, BoardPorts } from '#scripts/run/board/run-board-state'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_serve_hub } from './run-board-serve-hub'

// joshuafolkken/kit#9182: a served board reads one round a second whatever the number of browsers, and
// tells it as read to every listener; a read that throws is told and read again the next second.

const SECONDS = 3
const SECOND_MS = 1000
const LISTENERS = 3
const READ: BoardGather = {
	local: undefined,
	read_ms: undefined,
	idle_since: new Map(),
	gauges: undefined,
	usages: undefined,
	budget_waits: [],
}

afterEach(() => {
	vi.useRealTimers()
})

// What `listeners` were told over `SECONDS` of the pump, each listener's rounds in turn.
async function told_over(
	gather: BoardPorts['gather'],
	listeners: number,
	failed?: (cause: unknown) => void,
): Promise<Array<BoardGather | undefined>> {
	vi.useFakeTimers({ now: 0 })
	const hub = run_board_serve_hub.shared_of({ gather, now: Date.now })
	const told: Array<BoardGather | undefined> = []

	for (let listener = 0; listener < listeners; listener += 1) {
		hub.listen(async (round) => {
			told.push(round)
		})
	}

	void hub.pump(failed)
	await vi.advanceTimersByTimeAsync(SECONDS * SECOND_MS)

	return told
}

describe('run_board_serve_hub', () => {
	it('reads one round a second for however many listeners, each told the same round', async () => {
		const gather = vi.fn(async () => READ)
		const told = await told_over(gather, LISTENERS)

		expect(told).toHaveLength(gather.mock.calls.length * LISTENERS)
		expect(gather.mock.calls.length).toBeGreaterThanOrEqual(SECONDS)
		expect(told.every((round) => round === READ)).toBe(true)
	})

	it('tells a read that threw, the listeners told no round, and reads again', async () => {
		const failure = new Error('gh')
		const gather = vi.fn(async () => READ).mockRejectedValueOnce(failure)
		const failed = vi.fn()
		const told = await told_over(gather, 1, failed)

		expect(failed).toHaveBeenCalledWith(failure)
		expect(told[0]).toBeUndefined()
		expect(told.at(-1)).toBe(READ)
	})
})
