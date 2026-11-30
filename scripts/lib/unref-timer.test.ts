import { describe, expect, it, vi } from 'vitest'
import { unref_timer } from './unref-timer'

// joshuafolkken/kit#9182: a timer is let go of the Node process where it can be, and a browser's number
// timer passes through untouched instead of throwing `unref is not a function`.

const LONG_MS = 60_000

describe('unref_timer.detached', () => {
	it('lets go of a Node timer and returns the same timer', () => {
		const timer = setTimeout(() => undefined, LONG_MS)

		expect(unref_timer.detached(timer)).toBe(timer)
		expect(timer.hasRef()).toBe(false)
		clearTimeout(timer)
	})

	it('lets go of a Node interval', () => {
		const timer = setInterval(() => undefined, LONG_MS)

		unref_timer.detached(timer)
		expect(timer.hasRef()).toBe(false)
		clearInterval(timer)
	})

	it('returns a browser number timer as it is, without throwing', () => {
		const browser_id = 7 as unknown as ReturnType<typeof setTimeout>

		expect(unref_timer.detached(browser_id)).toBe(7)
	})

	it('calls unref once on a handle that has one', () => {
		const unref = vi.fn()
		const handle = { unref } as unknown as ReturnType<typeof setTimeout>

		unref_timer.detached(handle)
		expect(unref).toHaveBeenCalledTimes(1)
	})
})
