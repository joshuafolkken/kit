import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { wait_line, type WaitOutput } from './wait-line'

const ESC = '\u{1B}'

const LABEL = 'Waiting for tag v1.342.0'
const CLEAR_LINE = `\r${ESC}[2K`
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

async function failing_wait(output: WaitOutput): Promise<string> {
	return await wait_line.during(
		LABEL,
		async () => {
			await vi.advanceTimersByTimeAsync(wait_line.TICK_MS * TWO_TICKS)
			throw new Error('gh failed')
		},
		output,
		Date.now,
	)
}

describe('wait_line.format_elapsed', () => {
	it.each([
		[0, '0:00'],
		[42_900, '0:42'],
		[62_000, '1:02'],
		[600_000, '10:00'],
	])('formats %i ms as %s', (elapsed_ms, expected) => {
		expect(wait_line.format_elapsed(elapsed_ms)).toBe(expected)
	})
})

describe('wait_line.elapsed_line', () => {
	it('spells a finished wait as its label and seconds', () => {
		expect(wait_line.elapsed_line('Release push', 4500, false)).toBe('⏱️ Release push: 4.5 s')
	})

	it('marks a wait that threw as failed', () => {
		expect(wait_line.elapsed_line(LABEL, 3100, true)).toBe(`⏱️ ${LABEL}: 3.1 s (failed)`)
	})
})

beforeEach(() => {
	vi.useFakeTimers()
})

afterEach(() => {
	vi.useRealTimers()
})

describe('wait_line.during off a terminal', () => {
	it('writes one static line before the work runs and answers the work', async () => {
		const output = recorded_output(false)
		const work = vi.fn(async () => {
			expect(output.written).toEqual([`⏳ ${LABEL}\n`])

			return await RESULT
		})

		expect(await wait_line.during(LABEL, work, output)).toBe(RESULT)
		expect(work).toHaveBeenCalledTimes(1)
	})

	it('leaves the elapsed line when the work ends', async () => {
		const output = recorded_output(false)
		const { work, finish } = pending_work()
		const waiting = wait_line.during(LABEL, work, output, Date.now)

		await vi.advanceTimersByTimeAsync(wait_line.TICK_MS * TWO_TICKS)
		finish()
		await waiting

		expect(output.written).toEqual([`⏳ ${LABEL}\n`, `⏱️ ${LABEL}: 2.0 s\n`])
	})

	it('leaves the elapsed line marked failed when the work throws', async () => {
		const output = recorded_output(false)

		await expect(failing_wait(output)).rejects.toThrow('gh failed')
		expect(output.written.at(-1)).toBe(`⏱️ ${LABEL}: 2.0 s (failed)\n`)
	})
})

describe('wait_line.during on a terminal', () => {
	it('rewrites the elapsed time every second while the work waits', async () => {
		const output = recorded_output(true)
		const { work, finish } = pending_work()
		const waiting = wait_line.during(LABEL, work, output, Date.now)

		await vi.advanceTimersByTimeAsync(wait_line.TICK_MS * TWO_TICKS)
		finish()
		await waiting

		expect(output.written.slice(0, 3)).toEqual([
			`${CLEAR_LINE}⏳ ${LABEL} 0:00`,
			`${CLEAR_LINE}⏳ ${LABEL} 0:01`,
			`${CLEAR_LINE}⏳ ${LABEL} 0:02`,
		])
	})

	it('stops the timer and replaces the line with the elapsed line when the work ends', async () => {
		const output = recorded_output(true)
		const { work, finish } = pending_work()
		const waiting = wait_line.during(LABEL, work, output, Date.now)

		await vi.advanceTimersByTimeAsync(wait_line.TICK_MS * TICKS_PAST_A_MINUTE)
		finish()

		expect(await waiting).toBe(RESULT)
		expect(output.written.slice(-3)).toEqual([
			`${CLEAR_LINE}⏳ ${LABEL} 1:02`,
			CLEAR_LINE,
			`⏱️ ${LABEL}: 62.0 s\n`,
		])
		expect(vi.getTimerCount()).toBe(0)
	})
})

const LONG_LABEL =
	'Waiting for npm to list @joshuafolkken/kit@1.4087.0 (publish.yml: pack → publish-npm)'
const NARROW = 40
const WIDE = 200
const TINY = 6

function sized_output(columns: number | undefined): RecordedOutput {
	return { ...recorded_output(true), columns }
}

// Every rewrite a wait made, without the clear-only line that ends it.
async function rewrites(output: RecordedOutput, label: string): Promise<Array<string>> {
	const { work, finish } = pending_work()
	const waiting = wait_line.during(label, work, output, Date.now)

	await vi.advanceTimersByTimeAsync(wait_line.TICK_MS * TICKS_PAST_A_MINUTE)
	finish()
	await waiting

	return output.written.filter((text) => text.startsWith(CLEAR_LINE) && text !== CLEAR_LINE)
}

describe('wait_line.during on a narrow terminal', () => {
	it('cuts the label so every rewritten line fits and the elapsed time stays', async () => {
		const written = await rewrites(sized_output(NARROW), LONG_LABEL)
		const lines = written.map((text) => text.slice(CLEAR_LINE.length))

		expect(lines.length).toBeGreaterThan(1)

		for (const line of lines) {
			expect(line.length + 1).toBeLessThanOrEqual(NARROW)
			expect(line).toMatch(/…? \d+:\d{2}$/u)
		}

		expect(lines.at(-1)).toContain('…')
		expect(lines.at(-1)?.endsWith(' 1:02')).toBe(true)
	})

	it('keeps only the elapsed time when the width has no room for a label', async () => {
		const written = await rewrites(sized_output(TINY), LONG_LABEL)

		expect(written[0]).toBe(`${CLEAR_LINE}0:00`)
	})

	it('does not cut the elapsed line that follows', async () => {
		const output = sized_output(NARROW)

		await rewrites(output, LONG_LABEL)
		expect(output.written.at(-1)).toBe(`⏱️ ${LONG_LABEL}: 62.0 s\n`)
	})
})

describe('wait_line.during on a terminal that is wide or has no columns', () => {
	it.each([[WIDE], [undefined]])('writes the uncut line at columns %s', async (columns) => {
		const written = await rewrites(sized_output(columns), LABEL)

		expect(written[0]).toBe(`${CLEAR_LINE}⏳ ${LABEL} 0:00`)
	})
})

describe('wait_line.during on a terminal when the work throws', () => {
	it('stops the timer and leaves the elapsed line marked failed', async () => {
		const output = recorded_output(true)

		await expect(failing_wait(output)).rejects.toThrow('gh failed')
		expect(output.written.slice(-2)).toEqual([CLEAR_LINE, `⏱️ ${LABEL}: 2.0 s (failed)\n`])
		expect(vi.getTimerCount()).toBe(0)
	})
})
