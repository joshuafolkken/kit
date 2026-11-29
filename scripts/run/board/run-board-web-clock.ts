// joshuafolkken/kit#9182: a browser board's clock and sleep (`BoardPorts.now`, `BoardPorts.sleep`). The
// clock is the server's: this browser's own, moved by the offset its server's bases say
// (`BaseMessage.now`), so the rows a base types and the clocks it draws keep the server's time. A
// base's time is taken when it was sent, so each sample is short of the offset by the way it took:
// the largest sample is kept, and a sample lower by more than `CLOCK_JUMP_MS` is taken as the
// server's clock set back. The sleep wakes on the display's frame — the first one within half a
// refresh of its due — so the board draws on the frames the screen shows; a timer past its due wakes
// it where no frame comes, so a hidden tab still advances.

const CLOCK_JUMP_MS = 2000
const HALF_FRAME_MS = 8
// How long past its due a sleep waits for a frame before its timer wakes it.
const FALLBACK_MS = 50

interface Clock {
	offset_ms: number | undefined
}

function local_ms(): number {
	return performance.timeOrigin + performance.now()
}

function clock_of(): Clock {
	return { offset_ms: undefined }
}

// The server's time now, as this browser reads it.
function now_of(clock: Clock): number {
	return Math.round(local_ms() + (clock.offset_ms ?? 0))
}

// A base's time taken in: the offset kept, raised, or set back where the server's clock was.
function seen(clock: Clock, server_ms: number): void {
	const sample = server_ms - local_ms()
	const kept = clock.offset_ms

	if (kept === undefined || sample > kept || sample < kept - CLOCK_JUMP_MS) clock.offset_ms = sample
}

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

const run_board_web_clock = { clock_of, now_of, seen, sleep }

export { run_board_web_clock }
export type { Clock }
