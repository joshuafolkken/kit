import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_cells } from './run-board-cells'
import { run_board_frame_loop, type FramePorts } from './run-board-frame-loop'
import { run_board_layer, type Layer } from './run-board-layer'
import { run_board_timing_frames } from './run-board-timing-frames'

// joshuafolkken/kit#9200: the frame loop hands demo mode's stat row each wake's lateness past its due
// moment and each frame's span, compose to write.

const { run, screen_of } = run_board_frame_loop
const SIZE = { rows: 2, columns: 8 }
const START = 1_000_000
const SECOND_MS = 1000
const STEP_MS = 100
const DIGITS = 10
// The ms past its due moment each wake of a late timer lands.
const JITTER_MS = 3
// A frame's write slower than the step, so the next frame is due before it ends.
const SLOW_WRITE_MS = 150
// One wake that lands past the second's end.
const STALL_MS = 1200

interface Fake {
	ports: FramePorts
	clock: { now_ms: number }
}

// A clock that sleeps `overshoot(ms)` past each sleep asked and takes `write_ms` to write a frame.
function fake_of(overshoot: (ms: number) => number, write_ms = 0): Fake {
	const clock = { now_ms: START }
	const ports: FramePorts = {
		now: () => clock.now_ms,
		sleep: async (ms) => {
			clock.now_ms += Math.max(0, ms) + overshoot(ms)
		},
		write: () => {
			clock.now_ms += write_ms
		},
		size: () => SIZE,
	}

	return { ports, clock }
}

// A layer that changes every `STEP_MS` — its step's digit — so every wake writes a frame.
function stepping(): Layer {
	return {
		is_decor: false,
		next_change_ms: (now_ms) => run_board_layer.boundary_after(now_ms, STEP_MS),
		draw: (canvas, at_ms) => {
			const digit = Math.floor(at_ms / STEP_MS) % DIGITS

			run_board_cells.put(canvas, 0, run_board_cells.char_id(String(digit)), 0)
		},
	}
}

async function ran(fake: Fake): Promise<void> {
	await run(
		{ layers: [stepping()], until_ms: START + SECOND_MS, is_still: false },
		fake.ports,
		screen_of(),
	)
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_frame_loop.run — woken', () => {
	it('hands each wake the ms it landed past its due moment', async () => {
		const woken = vi.spyOn(run_board_timing_frames, 'woken')

		await ran(fake_of(() => JITTER_MS))

		expect(woken.mock.calls.length).toBeGreaterThan(1)
		expect(woken.mock.calls.every(([, late_ms]) => late_ms === JITTER_MS)).toBe(true)
	})

	it('hands a wake landed past the second its whole lateness, at the moment it woke', async () => {
		const woken = vi.spyOn(run_board_timing_frames, 'woken')
		const slept = { count: 0 }
		const fake = fake_of(() => {
			slept.count += 1

			return slept.count === 1 ? STALL_MS : 0
		})

		await ran(fake)

		expect(woken.mock.calls[0]).toStrictEqual([START + STEP_MS + STALL_MS, STALL_MS])
	})

	it('hands a wake after a frame that ran past the next one’s due moment its lateness', async () => {
		const woken = vi.spyOn(run_board_timing_frames, 'woken')

		await ran(fake_of(() => 0, SLOW_WRITE_MS))

		expect(woken.mock.calls[0]?.[1]).toBe(SLOW_WRITE_MS - STEP_MS)
	})
})

describe('run_board_frame_loop.run — spanned', () => {
	it('hands every frame its moment and the ms it took to write', async () => {
		const spanned = vi.spyOn(run_board_timing_frames, 'spanned')
		const written: Array<number> = []
		const fake = fake_of(() => 0, JITTER_MS)
		const { write } = fake.ports

		fake.ports.write = (bytes) => {
			written.push(fake.clock.now_ms)
			write(bytes)
		}

		await ran(fake)

		expect(spanned.mock.calls).toStrictEqual(written.map((at_ms) => [at_ms, JITTER_MS]))
	})
})
