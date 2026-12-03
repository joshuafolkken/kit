// joshuafolkken/kit#8939: the redraws a live board was asked for — a demo-mode switch, a fold or the sound
// switch — counted, so the second drawing the old screen ends at the frame loop's next check
// (`run-board-frame-loop.ts` → `is_current`) and the board is redrawn at once, not on the next second.
// A request wakes the frame loop's sleep too (`asked`), so a key's redraw waits on no check: the loop
// sleeps to its next frame or the next request, whichever comes first.

interface Repaint {
	count: number
	// The next request, as one promise every sleeper shares, so sleeping adds no listener per sleep.
	next?: { asked: Promise<void>; wake: () => void } | undefined
}

function repaint_of(): Repaint {
	return { count: 0 }
}

function request(repaint: Repaint | undefined): void {
	if (repaint === undefined) return
	repaint.count += 1
	repaint.next?.wake()
	repaint.next = undefined
}

// A promise of the next request and what settles it.
function next_of(): NonNullable<Repaint['next']> {
	const woken: { wake: () => void } = { wake: () => 0 }
	const asked = new Promise<void>((resolve) => {
		woken.wake = resolve
	})

	return { asked, wake: woken.wake }
}

// The moment a redraw is asked for after this was taken — at once where one was asked already; none
// without a repaint to watch.
function asked_of(repaint: Repaint | undefined): (() => Promise<void>) | undefined {
	if (repaint === undefined) return undefined
	const { count } = repaint

	return async () => {
		if (repaint.count !== count) return
		repaint.next ??= next_of()
		await repaint.next.asked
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
