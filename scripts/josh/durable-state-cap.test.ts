import { closeSync, existsSync, openSync, readFileSync, writeFileSync, writeSync } from 'node:fs'
import path from 'node:path'
import { repository_lock } from '#scripts/git/repository-lock'
import { run_board_operation_read } from '#scripts/run/board/run-board-operation-read'
import { transcript_tail } from '#scripts/time-runtime/transcript-tail'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { durable_state_cap } from './durable-state-cap'

// joshuafolkken/kit#9358: the wake log, which every wake appends to, is cut at a size into one
// previous generation, and the new log starts with the old log's end so the board's tail read holds.

const TEST_PREFIX = 'josh-durable-state-cap-test-'
// The test log passes the limit and outgrows the kept tail, so a cut drops a partial first line.
const LIMITS = { limit_bytes: 4096, kept_bytes: 1000 }
const LINE_COUNT = 2000
const OLD_TEXT = 'old generation\n'
const LATE_LINE = 'written after the cut\n'

const make_directory = temporary_directory('suite')
const scratch = make_directory(TEST_PREFIX)

function log_text(): string {
	return Array.from({ length: LINE_COUNT }, (_, index) => `wake ${String(index)}\n`).join('')
}

function write_log(name: string, text: string): string {
	const target = path.join(scratch, name)

	writeFileSync(target, text, { mode: 0o600 })

	return target
}

function operation_at(log: string | undefined): unknown {
	const none = { log: undefined, root: undefined }
	const judgment = { log, root: undefined }

	return run_board_operation_read.read({ lanes: [], owner: none, judgment }).judgment
}

describe('durable_state_cap.cap_log', () => {
	it('cuts a log past the limit into one previous generation, replacing an older one', () => {
		const target = write_log('josh-run-wake-log-cut.log', log_text())
		const previous = durable_state_cap.previous_of(target)

		writeFileSync(previous, OLD_TEXT, { mode: 0o600 })

		expect(durable_state_cap.cap_log(target, LIMITS)).toBe(true)
		expect(readFileSync(previous, 'utf8')).not.toBe(OLD_TEXT)
		expect(previous.endsWith('josh-run-wake-log-cut-previous.log')).toBe(true)
	})

	it('starts the new log with whole lines from the old log’s end', () => {
		const text = log_text()
		const target = write_log('josh-run-wake-log-tail.log', text)

		durable_state_cap.cap_log(target, LIMITS)

		const kept = readFileSync(target, 'utf8')

		expect(kept).toBe(transcript_tail.read_tail(durable_state_cap.previous_of(target), kept.length))
		expect(text.endsWith(kept)).toBe(true)
		expect(kept.length).toBeLessThan(LIMITS.kept_bytes)
		expect(text.endsWith(`\n${kept}`)).toBe(true)
	})

	it('keeps a writer holding the log open with O_APPEND writing to the log, not the previous one', () => {
		const target = write_log('josh-run-wake-log-held-open.log', log_text())
		const descriptor = openSync(target, 'a')

		try {
			durable_state_cap.cap_log(target, LIMITS)
			writeSync(descriptor, LATE_LINE)
		} finally {
			closeSync(descriptor)
		}

		expect(
			readFileSync(target, 'utf8').endsWith(`wake ${String(LINE_COUNT - 1)}\n${LATE_LINE}`),
		).toBe(true)
		expect(existsSync(durable_state_cap.previous_of(target))).toBe(true)
	})
})

// joshuafolkken/kit#9494: a log that grew far past the limit between two cuts is not kept whole beside
// the live one.
describe('durable_state_cap.cap_log — the previous generation', () => {
	it('keeps the log’s last limit_bytes, not all of a far larger log', () => {
		const text = log_text()
		const target = write_log('josh-run-wake-log-bounded.log', text)

		durable_state_cap.cap_log(target, LIMITS)

		const kept = readFileSync(durable_state_cap.previous_of(target), 'utf8')

		expect(kept.length).toBeLessThanOrEqual(LIMITS.limit_bytes)
		expect(kept.length).toBeLessThan(text.length)
		expect(kept.startsWith('wake ')).toBe(true)
	})
})

describe('durable_state_cap.cap_log — logs it leaves alone', () => {
	it('leaves a log at or under the limit alone', () => {
		const target = write_log('josh-run-wake-log-small.log', OLD_TEXT)

		expect(durable_state_cap.cap_log(target, LIMITS)).toBe(false)
		expect(existsSync(durable_state_cap.previous_of(target))).toBe(false)
	})

	it('answers false for a log another process already removed', () => {
		expect(durable_state_cap.cap_log(path.join(scratch, 'josh-run-wake-log-gone.log'))).toBe(false)
	})

	it('leaves the log to a cut already holding the lock', () => {
		const target = write_log('josh-run-wake-log-held.log', log_text())
		const cut = repository_lock.with_lock_sync(
			() => durable_state_cap.cap_log(target, LIMITS),
			`${target}.cap.lock`,
			0,
		)

		expect(cut).toBe(false)
		expect(existsSync(durable_state_cap.previous_of(target))).toBe(false)
	})
})

describe('durable_state_cap — the board’s tail read after a cut', () => {
	it('reads the same newest operation from the new log as from the previous one', () => {
		const target = write_log('josh-run-wake-log-board.log', log_text())

		durable_state_cap.cap_log(target, LIMITS)

		expect(operation_at(target)).toStrictEqual(operation_at(durable_state_cap.previous_of(target)))
	})

	it('reads no operation, without throwing, from an empty or missing new log', () => {
		const empty = write_log('josh-run-wake-log-empty.log', '')

		expect(operation_at(empty)).toBeUndefined()
		expect(operation_at(path.join(scratch, 'josh-run-wake-log-missing.log'))).toBeUndefined()
	})
})

describe('durable_state_cap.is_previous', () => {
	it.each([
		['josh-run-wake-log-0123456789abcdef-previous.log', true],
		['josh-run-wake-log-0123456789abcdef.log', false],
		['josh-run-handoff-ledger-0123456789abcdef-previous.tsv', true],
		['josh-run-handoff-ledger-0123456789abcdef.tsv', false],
	])('answers %s with %s', (name, expected) => {
		expect(durable_state_cap.is_previous(name)).toBe(expected)
	})
})

// joshuafolkken/kit#9375: the hand-off ledger keeps its `.tsv` suffix in its previous generation.
describe('durable_state_cap.previous_of', () => {
	it.each([
		['x.log', 'x-previous.log'],
		['x.tsv', 'x-previous.tsv'],
	])('names the previous generation of %s %s', (name, expected) => {
		expect(durable_state_cap.previous_of(name)).toBe(expected)
	})
})
