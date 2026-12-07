import { vi } from 'vitest'
import type { FramePorts } from './run-board-frame-loop'
import { run_board_web_clock } from './web/run-board-web-clock'

// The screens a frame-loop test's board sleeps toward: a browser's display, its frames found by the
// same requestAnimationFrame the page's sleep waits on (`run-board-web-clock.ts`), and a terminal's
// timer. Each says which screen a frame was shown on and which is the first that can show a change.

const MS_PER_SECOND = 1000
// Spreads one display frame's jitter over the range (the golden ratio's fraction, a low-discrepancy
// sequence), so a jittered display wakes early and late in turn.
const SPREAD = 0.618034
const BOTH_WAYS = 2

// A display: its refresh rate, how far each frame's start strays from its refresh, and how long after
// its start a frame's callbacks run.
interface Display {
	name: string
	hz: number
	jitter_ms: number
	lag_ms: number
}

// How a board sleeps, its clock, the moment a frame drawn at `at_ms` is shown at, and the moment of
// the first screen that can show a change due at `due_ms` to a board free again at `free_ms`.
interface Sleeper {
	sleep: FramePorts['sleep']
	clock: () => number
	shown: (at_ms: number) => number
	shown_for: (due_ms: number, free_ms: number) => number
}

const DISPLAYS: ReadonlyArray<Display> = [
	{ name: '60 Hz', hz: 60, jitter_ms: 0, lag_ms: 0 },
	{ name: '120 Hz', hz: 120, jitter_ms: 0, lag_ms: 0 },
	{ name: 'jittered 60 Hz', hz: 60, jitter_ms: 4, lag_ms: 1 },
	{ name: 'jittered 120 Hz', hz: 120, jitter_ms: 2, lag_ms: 1 },
	// A phone saving power hands a page half its refresh.
	{ name: '30 Hz', hz: 30, jitter_ms: 0, lag_ms: 0 },
]

// When the display's frame `index` starts: on its refresh, strayed by up to its jitter.
function start_of(display: Display, index: number): number {
	const stray = ((index * SPREAD) % 1) * BOTH_WAYS - 1

	return (index * MS_PER_SECOND) / display.hz + stray * display.jitter_ms
}

// The display's first frame on a refresh after `ms`: the one a request made at `ms` is handed.
function next_index(display: Display, ms: number): number {
	return Math.floor((ms * display.hz) / MS_PER_SECOND) + 1
}

// The frames a display ran: the one running, and the half frame the clock had measured by each frame
// index, as its sleep judged that frame (`run-board-web-clock.ts` → `half_frame_ms`).
interface Seen {
	at: number
	halves: Map<number, number>
}

// The half frame the clock judged frame `index` by; its present measure for a frame not run.
function half_at(seen: Seen, index: number): number {
	return seen.halves.get(index) ?? run_board_web_clock.half_frame_ms()
}

// The start of the display's first frame from `index` on that the clock's sleep for `due` accepts: at
// most the half frame it measured by then before the due.
function first_frame(display: Display, seen: Seen, due: number, index: number): number {
	const at = start_of(display, index)

	return at >= due - half_at(seen, index) ? at : first_frame(display, seen, due, index + 1)
}

// A display whose frames start on its refresh, strayed by up to its jitter, the page's
// requestAnimationFrame handing each callback its frame's start; `seen` holds the frame running and
// the half frame the clock measured by each.
function stub_display(display: Display, seen: Seen): void {
	vi.stubGlobal('requestAnimationFrame', (on_frame: (at: number) => void) => {
		const now = performance.now()
		const index = next_index(display, now)
		const at = start_of(display, index)

		setTimeout(
			() => {
				seen.at = at
				on_frame(at)
				seen.halves.set(index, run_board_web_clock.half_frame_ms())
			},
			Math.ceil(Math.max(at, now) + display.lag_ms - now),
		)

		return 0
	})
}

// A browser's sleep on `display`: a frame is shown on the display frame it was drawn in, and the first
// frame that can show a change is the first one requested once the board is free that the sleep for
// the change accepts — at most half the display's frame, as the clock measured it, before its due
// (`run-board-web-clock.ts`).
function browser_of(display: Display): Sleeper {
	const offset_ms = Date.now() - performance.now()
	const seen: Seen = { at: NaN, halves: new Map() }

	stub_display(display, seen)

	return {
		sleep: run_board_web_clock.sleep,
		clock: () => performance.now(),
		shown: () => seen.at,
		shown_for: (due_ms, free_ms) =>
			first_frame(display, seen, due_ms - offset_ms, next_index(display, free_ms)),
	}
}

// A terminal's sleep: a timer, which fires at or after its due — here on it, with no slack — and a
// frame is shown at the moment it is drawn at, its due or, where the last frame ran past it, at once.
const TERMINAL: Sleeper = {
	sleep: async (ms) => {
		await new Promise<void>((resolve) => {
			setTimeout(resolve, ms)
		})
	},
	clock: () => Date.now(),
	shown: (at_ms) => at_ms,
	shown_for: (due_ms, free_ms) => Math.max(due_ms, free_ms),
}

const run_board_frame_display_fixture = { BOTH_WAYS, DISPLAYS, MS_PER_SECOND, TERMINAL, browser_of }

export { run_board_frame_display_fixture }
export type { Display, Sleeper }
