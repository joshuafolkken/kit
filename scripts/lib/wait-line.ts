import { unref_timer } from '#scripts/lib/unref-timer'
import { time_format } from '#scripts/time-runtime/time-format'

const ESC = '\u{1B}'

// The waiting mark a long poll shows — `josh release`'s pull request, tag, npm and GitHub Release
// waits (`prompts/performance.md`, the waiting-mark rule). Each takes a minute or more of CI, and a
// command that prints nothing for that long cannot be told apart from one that hung. It sits in
// `scripts/lib` because `scripts/gh` (the pull request wait) cannot import `scripts/release`.
//
// A terminal gets one line whose elapsed time is rewritten every second. Anything else (an agent, a
// log) gets one static line: a rewritten line there would pile up as one line per second. Either way
// the wait ends with one `⏱️ <label>: <seconds>` line, so how long it took stays readable after it.

const TICK_MS = 1000
const SECONDS_PER_MINUTE = 60
const SECONDS_WIDTH = 2
const CLEAR_LINE = `\r${ESC}[2K`
const FAILED_SUFFIX = ' (failed)'
const ELLIPSIS = '…'
const FIXED_WIDTH = 4 // `⏳` (two columns) and the two spaces around the label

interface WaitOutput {
	isTTY?: boolean | undefined
	columns?: number | undefined
	write: (text: string) => boolean
}

type Clock = () => number

function format_elapsed(elapsed_ms: number): string {
	const total_seconds = Math.floor(elapsed_ms / TICK_MS)
	const minutes = Math.floor(total_seconds / SECONDS_PER_MINUTE)
	const seconds = String(total_seconds % SECONDS_PER_MINUTE).padStart(SECONDS_WIDTH, '0')

	return `${String(minutes)}:${seconds}`
}

function waiting_line(label: string): string {
	return `⏳ ${label}`
}

// The one place a finished wait or step is spelled; `release-step-time.ts` prints its lines through it.
function elapsed_line(label: string, elapsed_ms: number, is_failed: boolean): string {
	const suffix = is_failed ? FAILED_SUFFIX : ''

	return `⏱️ ${label}: ${time_format.format_seconds(elapsed_ms)}${suffix}`
}

// A line wider than the terminal wraps, and the rewrite clears only the last row — so each second
// would leave one more row behind. The label is cut with an ellipsis; the elapsed time stays. The
// last column stays free (a full row can wrap early) and `⏳` counts as two columns.
function fit_line(label: string, elapsed: string, columns: number | undefined): string {
	if (columns === undefined) return `${waiting_line(label)} ${elapsed}`

	const room = columns - 1 - FIXED_WIDTH - elapsed.length
	const cut = label.length <= room ? label : `${label.slice(0, Math.max(room - 1, 0))}${ELLIPSIS}`

	return room < 1 ? elapsed : `${waiting_line(cut)} ${elapsed}`
}

// Returns the stop: it ends the ticker and clears the line for the elapsed line that replaces it.
function start_ticker(label: string, output: WaitOutput, now: Clock): () => void {
	const started_at = now()

	function paint(): void {
		const elapsed = format_elapsed(now() - started_at)

		output.write(CLEAR_LINE + fit_line(label, elapsed, output.columns))
	}

	paint()
	const timer = unref_timer.detached(setInterval(paint, TICK_MS))

	return function stop(): void {
		clearInterval(timer)
		output.write(CLEAR_LINE)
	}
}

function start_wait(label: string, output: WaitOutput, now: Clock): () => void {
	if (output.isTTY === true) return start_ticker(label, output, now)

	output.write(`${waiting_line(label)}\n`)

	return function stop(): void {
		// A static line has nothing to clear.
	}
}

async function during<Result>(
	label: string,
	work: () => Promise<Result>,
	output: WaitOutput = process.stdout,
	now: Clock = Date.now,
): Promise<Result> {
	const started_at = now()
	const stop = start_wait(label, output, now)
	const outcome = { is_failed: true }

	try {
		const result = await work()

		outcome.is_failed = false

		return result
	} finally {
		stop()
		output.write(`${elapsed_line(label, now() - started_at, outcome.is_failed)}\n`)
	}
}

const wait_line = { during, elapsed_line, format_elapsed, TICK_MS }

export { wait_line }
export type { WaitOutput }
