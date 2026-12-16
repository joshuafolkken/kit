import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { release_wait_line, type WaitOutput } from './release-wait-line'

const LABEL = 'Waiting for tag v1.342.0'
const CLEAR_LINE = '\r\u{1B}[2K'
const TWO_TICKS = 2
const TICKS_PAST_A_MINUTE = 62
const RESULT = 'tagged'

interface RecordedOutput extends WaitOutput {
	written: Array<string>
}

function recorded_output(is_tty: boolean): RecordedOutput {
	const written: Array<string> = []

	return {
		isTTY: is_tty,
		written,
		write(text: string): boolean {
			written.push(text)

			return true
		},
	}
}

// Work that ends only when the test says so, so the ticker can be watched while it waits.
function pending_work(): { work: () => Promise<string>; finish: () => void } {
	const settled: { resolve: (value: string) => void } = { resolve: () => undefined }
	const promise = new Promise<string>((resolve) => {
		settled.resolve = resolve
	})

	return {
		work: async () => await promise,
		finish: () => {
			settled.resolve(RESULT)
		},
	}
}

describe('release_wait_line.format_elapsed', () => {
	it.each([
		[0, '0:00'],
		[42_900, '0:42'],
		[62_000, '1:02'],
		[600_000, '10:00'],
	])('formats %i ms as %s', (elapsed_ms, expected) => {
		expect(release_wait_line.format_elapsed(elapsed_ms)).toBe(expected)
	})
})

beforeEach(() => {
	vi.useFakeTimers()
})

afterEach(() => {
	vi.useRealTimers()
})

describe('release_wait_line.during off a terminal', () => {
	it('writes one static line before the work runs and answers the work', async () => {
		const output = recorded_output(false)
		const work = vi.fn(async () => {
			expect(output.written).toEqual([`⏳ ${LABEL}\n`])

			return await RESULT
		})

		expect(await release_wait_line.during(LABEL, work, output)).toBe(RESULT)
		expect(work).toHaveBeenCalledTimes(1)
		expect(output.written).toEqual([`⏳ ${LABEL}\n`])
	})
})

describe('release_wait_line.during on a terminal', () => {
	it('rewrites the elapsed time every second while the work waits', async () => {
		const output = recorded_output(true)
		const { work, finish } = pending_work()
		const waiting = release_wait_line.during(LABEL, work, output, Date.now)

		await vi.advanceTimersByTimeAsync(release_wait_line.TICK_MS * TWO_TICKS)
		finish()
		await waiting

		expect(output.written.slice(0, 3)).toEqual([
			`${CLEAR_LINE}⏳ ${LABEL} 0:00`,
			`${CLEAR_LINE}⏳ ${LABEL} 0:01`,
			`${CLEAR_LINE}⏳ ${LABEL} 0:02`,
		])
	})

	it('stops the timer and clears the line for the result line when the work ends', async () => {
		const output = recorded_output(true)
		const { work, finish } = pending_work()
		const waiting = release_wait_line.during(LABEL, work, output, Date.now)

		await vi.advanceTimersByTimeAsync(release_wait_line.TICK_MS * TICKS_PAST_A_MINUTE)
		finish()

		expect(await waiting).toBe(RESULT)
		expect(output.written.at(-2)).toBe(`${CLEAR_LINE}⏳ ${LABEL} 1:02`)
		expect(output.written.at(-1)).toBe(CLEAR_LINE)
		expect(vi.getTimerCount()).toBe(0)
	})
})

describe('release_wait_line.during on a terminal when the work throws', () => {
	it('stops the timer and clears the line', async () => {
		const output = recorded_output(true)
		const failing = release_wait_line.during(
			LABEL,
			async () => {
				throw new Error('gh failed')
			},
			output,
			Date.now,
		)

		await expect(failing).rejects.toThrow('gh failed')
		expect(output.written.at(-1)).toBe(CLEAR_LINE)
		expect(vi.getTimerCount()).toBe(0)
	})
})
