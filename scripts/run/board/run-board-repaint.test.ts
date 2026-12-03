import { describe, expect, it } from 'vitest'
import { run_board_repaint, type Repaint } from './run-board-repaint'

const { asked_of, current_of, repaint_of, request } = run_board_repaint

describe('run_board_repaint.current_of', () => {
	it('stays current while no redraw is asked', () => {
		expect(current_of(repaint_of())?.()).toBe(true)
	})

	it('is no longer current once a redraw is asked', () => {
		const repaint = repaint_of()
		const is_current = current_of(repaint)

		request(repaint)

		expect(is_current?.()).toBe(false)
	})

	it('checks nothing without a repaint', () => {
		expect(current_of(undefined)).toBeUndefined()
	})
})

// The sleep never ends by its timer.
const NEVER = new Promise<void>(() => 0)
// Many sleeps of an unattended board, each ended by its timer.
const SLEEPS = 10_000

// What `repaint` holds beside its count: the waiters it keeps.
function held(repaint: Repaint): number {
	return Object.values(repaint).filter((value) => value !== undefined).length - 1
}

// One sleep of the loop on `asked`, ended by `slept` or a request.
async function slept_on(asked: ReturnType<typeof asked_of>, slept: Promise<void>): Promise<void> {
	await Promise.race([slept, asked?.(slept)])
}

// `count` sleeps one after another, each ended by its timer.
async function timed_out(asked: ReturnType<typeof asked_of>, count: number): Promise<void> {
	if (count === 0) return
	await slept_on(asked, Promise.resolve())
	await timed_out(asked, count - 1)
}

describe('run_board_repaint.asked_of', () => {
	it('ends a sleep at once for a request made before it started', async () => {
		const repaint = repaint_of()
		const asked = asked_of(repaint)

		request(repaint)

		await expect(slept_on(asked, NEVER)).resolves.toBeUndefined()
		expect(held(repaint)).toBe(0)
	})

	it('ends a sleep on a request made during it, and keeps no waiter after', async () => {
		const repaint = repaint_of()
		const sleep = slept_on(asked_of(repaint), NEVER)

		expect(held(repaint)).toBe(1)
		request(repaint)

		await expect(sleep).resolves.toBeUndefined()
		expect(held(repaint)).toBe(0)
	})

	it('keeps no waiter after many sleeps ended by their timer, and a request wakes the next', async () => {
		const repaint = repaint_of()
		const asked = asked_of(repaint)

		await timed_out(asked, SLEEPS)

		expect(held(repaint)).toBe(0)
		const sleep = slept_on(asked, NEVER)

		expect(held(repaint)).toBe(1)
		request(repaint)
		await expect(sleep).resolves.toBeUndefined()
	})

	it('watches nothing without a repaint', () => {
		expect(asked_of(undefined)).toBeUndefined()
	})
})

describe('run_board_repaint.request', () => {
	it('asks nothing without a repaint', () => {
		expect(() => {
			request(undefined)
		}).not.toThrow()
	})
})
