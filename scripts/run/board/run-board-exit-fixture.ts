import { EventEmitter } from 'node:events'
import {
	run_board_exit_record,
	type ExitPorts,
	type ExitRecord,
	type RecordStore,
} from './run-board-exit-record'

// The exit guard's tests' process: an in-memory record store, event emitters for `process` and its
// stdout, and the exits, error lines and leaves the guard caused.

const STARTED_MS = Date.parse('2026-11-20T12:00:00.000Z')
const UPTIME_MS = 90_000
const PID = 4242

interface ExitFixture {
	ports: ExitPorts
	files: { text?: string | undefined }
	process: EventEmitter
	stdout: EventEmitter
	exits: Array<number>
	errors: Array<string>
	leaves: Array<string>
	clock: { now_ms: number }
}

type ExitGuard = ReturnType<typeof run_board_exit_record.start>

function memory_store(files: ExitFixture['files']): RecordStore {
	return {
		read: () => files.text,
		write: (text) => {
			files.text = text
		},
		remove: () => {
			files.text = undefined
		},
	}
}

function fixture(text?: string): ExitFixture {
	const files: ExitFixture['files'] = { text }
	const clock = { now_ms: STARTED_MS }
	// eslint-disable-next-line unicorn/prefer-event-target -- stands in for `process`, a Node EventEmitter
	const process = new EventEmitter()
	// eslint-disable-next-line unicorn/prefer-event-target -- stands in for `process.stdout`, a Node stream
	const stdout = new EventEmitter()
	const exits: Array<number> = []
	const errors: Array<string> = []
	const leaves: Array<string> = []
	const ports: ExitPorts = {
		store: memory_store(files),
		now: () => clock.now_ms,
		pid: PID,
		targets: {
			process,
			stdout,
			exit: (code) => {
				exits.push(code)
			},
			error: (line) => {
				errors.push(line)
			},
		},
	}

	return { ports, files, process, stdout, exits, errors, leaves, clock }
}

// A live board's guard taken at `STARTED_MS`, its screen entered, the clock moved on by `UPTIME_MS`.
function watching(board: ExitFixture): ExitGuard {
	const guard = run_board_exit_record.start(board.ports)

	guard.on_exit(() => {
		board.leaves.push('left')
	})
	board.clock.now_ms = STARTED_MS + UPTIME_MS

	return guard
}

function recorded(board: ExitFixture): ExitRecord | undefined {
	return run_board_exit_record.take(board.ports.store)
}

const run_board_exit_fixture = { UPTIME_MS, PID, fixture, watching, recorded }

export { run_board_exit_fixture }
export type { ExitFixture }
