import { unref_timer } from '#scripts/lib/unref-timer'

// The waiting mark `josh release` shows while it polls for the tag, npm and the GitHub Release
// (`prompts/performance.md`, the waiting-mark rule). Each stage takes a minute or more of CI, and a command that
// prints nothing for that long cannot be told apart from one that hung.
//
// A terminal gets one line whose elapsed time is rewritten every second, cleared when the wait ends
// so the stage's result line takes its place. Anything else (an agent, a log) gets one static line:
// a rewritten line there would pile up as one line per second.

const TICK_MS = 1000
const SECONDS_PER_MINUTE = 60
const SECONDS_WIDTH = 2
const CLEAR_LINE = '\r\u{1B}[2K'

interface WaitOutput {
	isTTY?: boolean | undefined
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

// Returns the stop: it ends the ticker and clears the line, so nothing is left to overwrite.
function start_ticker(label: string, output: WaitOutput, now: Clock): () => void {
	const started_at = now()

	function paint(): void {
		output.write(`${CLEAR_LINE}${waiting_line(label)} ${format_elapsed(now() - started_at)}`)
	}

	paint()
	const timer = unref_timer.detached(setInterval(paint, TICK_MS))

	return function stop(): void {
		clearInterval(timer)
		output.write(CLEAR_LINE)
	}
}

async function during<Result>(
	label: string,
	work: () => Promise<Result>,
	output: WaitOutput = process.stdout,
	now: Clock = Date.now,
): Promise<Result> {
	if (output.isTTY !== true) {
		output.write(`${waiting_line(label)}\n`)

		return await work()
	}

	const stop = start_ticker(label, output, now)

	try {
		return await work()
	} finally {
		stop()
	}
}

const release_wait_line = { during, format_elapsed, TICK_MS }

export { release_wait_line }
export type { WaitOutput }
