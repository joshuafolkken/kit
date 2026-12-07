/// <reference lib="dom" />
import { run_board_timing_frames } from '#scripts/run/board/run-board-timing-frames'

// joshuafolkken/kit#9182: a browser board's sleep (`BoardPorts.sleep`). It wakes on the display's frame
// — the first one within half the display's own frame of its due — so the board draws a due moment on
// the refresh nearest it, whatever the display's rate, never more than one a display frame; a timer past
// its due wakes it where no frame comes, so a hidden tab still advances. The board's clock is this
// browser's own (`BoardPorts.now`, `run-board-web-ports.ts`): no server time is ever sent, and every
// instant a round carries is drawn against it.
//
// The display's frame is measured from the frames' own timestamps, never taken from the board's frame
// ceiling, which says how often the board may draw, not how often the screen refreshes.

const HALF = 2
const MS_PER_SECOND = 1000
// Before the first two frames are seen: a 60 Hz display's frame, the commonest.
const USUAL_HZ = 60
// A gap longer than this is no display's frame (a 20 Hz one): the tab was hidden or the page stalled.
const SLOWEST_FRAME_MS = 50
// How far one longer gap raises the display's frame: a frame the page dropped barely moves it, a display
// gone slower is reached within a second; a shorter gap is taken at once.
const RISE = 1.02
// How long past its due a sleep waits for a frame before its timer wakes it.
const FALLBACK_MS = 50

// The display's frame as last measured, and the moment of the last display frame seen.
const display: { frame_ms: number; last_at: number | undefined } = {
	frame_ms: MS_PER_SECOND / USUAL_HZ,
	last_at: undefined,
}

// A display frame seen at `at`, asked for at `asked_at`: the gap since the last one measures the
// display's frame, which the live rate reads as the least time between two frames this screen can show.
// A gap is a whole number of display frames, so a shorter one is taken at once; a longer one raises the
// frame only where it was asked for in its first half — then no frame passed unseen in it. A draw longer
// than a display frame asks late and its gap spans two: the page's lateness, not a slower display.
function seen(at: number, asked_at: number): void {
	const last_at = display.last_at ?? at
	const gap = at - last_at

	display.last_at = at
	if (gap <= 0 || gap > SLOWEST_FRAME_MS) return
	const is_next = asked_at - last_at < gap / HALF

	display.frame_ms = Math.min(gap, is_next ? display.frame_ms * RISE : display.frame_ms)
	run_board_timing_frames.display_frame(display.frame_ms)
}

// Half the display's frame: a frame starting that much before a due moment is the one nearest it.
function half_frame_ms(): number {
	return display.frame_ms / HALF
}

// A sleep of `ms`, woken on a display frame.
async function sleep(ms: number): Promise<void> {
	const due = performance.now() + ms

	await new Promise<void>((resolve) => {
		const timer = setTimeout(resolve, Math.max(0, ms) + FALLBACK_MS)

		// The frame asked for at `asked_at`: it wakes the sleep, or asks for the next.
		function frame_asked_at(asked_at: number): FrameRequestCallback {
			return (at) => {
				seen(at, asked_at)

				if (at < due - half_frame_ms()) {
					requestAnimationFrame(frame_asked_at(performance.now()))

					return
				}

				clearTimeout(timer)
				resolve()
			}
		}

		requestAnimationFrame(frame_asked_at(performance.now()))
	})
}

const run_board_web_clock = { half_frame_ms, sleep }

export { run_board_web_clock }
