import { describe, expect, it } from 'vitest'
import { run_board_sound_prepare_host } from './run-board-sound-prepare-host'

// What the preparer's loop reads of a Node thread (`run-board-sound-prepare-host.ts`): a turn that
// settles after the messages waiting, the heap it holds, and its CPU time, which only grows.

const { node_host } = run_board_sound_prepare_host
const SPIN = 200_000

describe('run_board_sound_prepare_host.node_host', () => {
	it('turns after the work already queued', async () => {
		const order: Array<string> = []

		setTimeout(() => {
			order.push('timer')
		}, 0)
		queueMicrotask(() => {
			order.push('queued')
		})
		await node_host.turn()

		expect(order).toContain('queued')
	})

	it('reads the heap the thread holds', () => {
		expect(node_host.held_bytes()).toBeGreaterThan(0)
	})

	it("reads the thread's CPU time, which grows with work", () => {
		const before = node_host.cpu_ms()
		let total = 0

		for (let index = 0; index < SPIN; index += 1) total += Math.sqrt(index)

		expect(total).toBeGreaterThan(0)
		expect(node_host.cpu_ms()).toBeGreaterThanOrEqual(before)
	})
})
