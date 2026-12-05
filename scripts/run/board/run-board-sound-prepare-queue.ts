import { run_board_sound_prepare_ask, type Ask } from './run-board-sound-prepare-ask'

// The sound preparer's queue (`run-board-sound-prepare-loop.ts`): each ask waiting at most once, by its
// id, and at most one job in flight. A single sound an effect waits on — a part, an event's — goes
// before every theme, behind the single ones asked before it; a theme asked for again goes to the front
// of the themes — the one the board shows now goes next. One in flight is left to
// finish, and an ask for it starts nothing, so each sound is produced once at a time.

type Job = Ask

interface PrepareQueue {
	waiting: Array<Job>
	in_flight: Job | undefined
}

const { is_single, theme_ask } = run_board_sound_prepare_ask

// A queue holding `themes` waiting, none by default: a thread starts with the board's asks alone.
function queue_of(themes: ReadonlyArray<string> = []): PrepareQueue {
	return { waiting: [...new Set(themes)].map((theme) => theme_ask(theme)), in_flight: undefined }
}

// `job` asked for: behind the single sounds waiting and before the themes, unless it is in flight.
function request(queue: PrepareQueue, job: Job): void {
	if (queue.in_flight?.id === job.id) return
	const others = queue.waiting.filter((each) => each.id !== job.id)

	queue.waiting = [
		...others.filter((each) => is_single(each)),
		job,
		...others.filter((each) => !is_single(each)),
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
