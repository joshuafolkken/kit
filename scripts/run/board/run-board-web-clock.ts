/// <reference lib="dom" />
import { run_board_frame_pace } from './run-board-frame-pace'

// joshuafolkken/kit#9182: a browser board's sleep (`BoardPorts.sleep`). It wakes on the display's frame
// — the first one within half the board's shortest frame of its due — so the board draws on the frames
// the screen shows, whatever its refresh, never more than one a display frame; a timer past its due
// wakes it where no frame comes, so a hidden tab still advances. The board's clock is this browser's
// own (`BoardPorts.now`, `run-board-web-ports.ts`): no server time is ever sent, and every instant a
// round carries is drawn against it.

const HALF = 2
const HALF_FRAME_MS = run_board_frame_pace.MIN_FRAME_MS / HALF
// How long past its due a sleep waits for a frame before its timer wakes it.
const FALLBACK_MS = 50

// A sleep of `ms`, woken on a display frame.
async function sleep(ms: number): Promise<void> {
	const due = performance.now() + ms

	await new Promise<void>((resolve) => {
		const timer = setTimeout(resolve, Math.max(0, ms) + FALLBACK_MS)

		function on_frame(at: number): void {
			if (at < due - HALF_FRAME_MS) {
				requestAnimationFrame(on_frame)

				return
			}

			clearTimeout(timer)
			resolve()
		}

		requestAnimationFrame(on_frame)
	})
}

const run_board_web_clock = { HALF_FRAME_MS, sleep }

export { run_board_web_clock }
