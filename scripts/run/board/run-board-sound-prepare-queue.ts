import type { PartAsk } from './run-board-sound-prepare-book'

// The sound preparer's queue (`run-board-sound-prepare-loop.ts`): each theme waiting at most once, with
// the parts asked of it, and at most one job in flight. A theme asked for again moves to the front of
// the waiting ones — the one the board shows now goes next — its new parts added; one in flight is left
// to finish, and an ask for it carrying no part it is producing starts nothing. Parts asked of a theme
// in flight wait behind it as a job of their own, so one production of a theme runs at a time.

interface Job {
	theme: string
	parts: Array<PartAsk>
}

interface PrepareQueue {
	waiting: Array<Job>
	in_flight: Job | undefined
}

function queue_of(themes: ReadonlyArray<string>): PrepareQueue {
	return {
		waiting: [...new Set(themes)].map((theme) => ({ theme, parts: [] })),
		in_flight: undefined,
	}
}

function is_same(left: PartAsk, right: PartAsk): boolean {
	return left[0] === right[0] && left[1] === right[1]
}

// `parts` less those `job` holds.
function new_parts(job: Job | undefined, parts: ReadonlyArray<PartAsk>): Array<PartAsk> {
	return parts.filter((part) => !(job?.parts.some((held) => is_same(held, part)) ?? false))
}

// The job in flight where it is `theme`'s.
function flying_job(queue: PrepareQueue, theme: string): Job | undefined {
	return queue.in_flight?.theme === theme ? queue.in_flight : undefined
}

// The job `theme` waits as, with `parts` added.
function joined(queue: PrepareQueue, theme: string, parts: ReadonlyArray<PartAsk>): Job {
	const waiting = queue.waiting.find((job) => job.theme === theme)

	return { theme, parts: [...(waiting?.parts ?? []), ...new_parts(waiting, parts)] }
}

// `theme` asked for, with `parts`: to the front of the waiting ones, unless it is in flight and asks
// for no part beyond those it is producing.
function request(queue: PrepareQueue, theme: string, parts: ReadonlyArray<PartAsk> = []): void {
	const flying = flying_job(queue, theme)
	const asked = new_parts(flying, parts)

	if (flying !== undefined && asked.length === 0) return
	queue.waiting = [
		joined(queue, theme, asked),
		...queue.waiting.filter((job) => job.theme !== theme),
	]
}

// The next job taken in flight; none where none waits.
function take(queue: PrepareQueue): Job | undefined {
	const [next, ...rest] = queue.waiting

	queue.waiting = rest
	queue.in_flight = next

	return next
}

// The job in flight done with, done or failed.
function settle(queue: PrepareQueue): void {
	queue.in_flight = undefined
}

// Whether the queue holds no job, waiting or in flight.
function is_idle(queue: PrepareQueue): boolean {
	return queue.in_flight === undefined && queue.waiting.length === 0
}

const run_board_sound_prepare_queue = { is_idle, queue_of, request, settle, take }

export { run_board_sound_prepare_queue, type Job, type PrepareQueue }
