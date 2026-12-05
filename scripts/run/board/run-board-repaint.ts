// joshuafolkken/kit#8939: the redraws a live board was asked for — a demo-mode switch, a fold or the sound
// switch — counted, so the second drawing the old screen ends at the frame loop's next check
// (`run-board-frame-loop.ts` → `is_current`) and the board is redrawn at once, not on the next second.
// A request wakes the frame loop's sleep too (`asked`), so a key's redraw waits on no check: the loop
// sleeps to its next frame or the next request, whichever comes first.

interface Repaint {
	count: number
	// The sleep waiting now, woken by a request: set as a sleep starts and removed as it ends, by its
	// timer or by a request, so a board left open for hours holds one at most, never one per sleep.
	waiter?: (() => void) | undefined
}

function repaint_of(): Repaint {
	return { count: 0 }
}

function request(repaint: Repaint | undefined): void {
	if (repaint === undefined) return
	repaint.count += 1
	repaint.waiter?.()
}

// `slept` waited out, or ended by a request; either way the sleep's waiter is gone after it, and the
// request promise this sleep made, unsettled where the timer won, goes with it.
async function woken(repaint: Repaint, slept: Promise<void>): Promise<void> {
	const waiting: { wake: () => void } = { wake: () => 0 }
	const asked = new Promise<void>((resolve) => {
		waiting.wake = resolve
		repaint.waiter = resolve
	})

	try {
		await Promise.race([slept, asked])
	} finally {
		if (repaint.waiter === waiting.wake) repaint.waiter = undefined
	}
}

// A sleep that ends on `slept` or on a redraw asked for after this was taken — at once where one was
// asked already; none without a repaint to watch.
function asked_of(
	repaint: Repaint | undefined,
): ((slept: Promise<void>) => Promise<void>) | undefined {
	if (repaint === undefined) return undefined
	const { count } = repaint

	return async (slept) => {
		if (repaint.count === count) await woken(repaint, slept)
	}
}

// Whether no redraw was asked for since this check was taken; none without a repaint to watch.
function current_of(repaint: Repaint | undefined): (() => boolean) | undefined {
	if (repaint === undefined) return undefined
	const { count } = repaint

	return () => repaint.count === count
}

const run_board_repaint = { asked_of, current_of, repaint_of, request }

export { run_board_repaint }
export type { Repaint }
