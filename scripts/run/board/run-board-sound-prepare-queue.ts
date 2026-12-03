// The sound preparer's queue of themes (`run-board-sound-prepare-loop.ts`): each theme at most once,
// waiting or in flight. A theme asked for again moves to the front of the waiting ones — the one the
// board shows now goes next — and one already in flight is left to finish: a request never starts a
// second production of the same theme. A production that ends, done or failed, leaves the theme free,
// so a later request queues it again.

interface PrepareQueue {
	waiting: Array<string>
	in_flight: string | undefined
}

function queue_of(themes: ReadonlyArray<string>): PrepareQueue {
	return { waiting: [...new Set(themes)], in_flight: undefined }
}

// `theme` asked for: to the front of the waiting ones, unless it is in flight already.
function request(queue: PrepareQueue, theme: string): void {
	if (queue.in_flight === theme) return
	queue.waiting = [theme, ...queue.waiting.filter((waiting) => waiting !== theme)]
}

// The next theme taken in flight; none where none waits.
function take(queue: PrepareQueue): string | undefined {
	const [next, ...rest] = queue.waiting

	queue.waiting = rest
	queue.in_flight = next

	return next
}

// The theme in flight done with, done or failed.
function settle(queue: PrepareQueue): void {
	queue.in_flight = undefined
}

// Whether the queue holds no theme, waiting or in flight.
function is_idle(queue: PrepareQueue): boolean {
	return queue.in_flight === undefined && queue.waiting.length === 0
}

const run_board_sound_prepare_queue = { is_idle, queue_of, request, settle, take }

export { run_board_sound_prepare_queue, type PrepareQueue }
