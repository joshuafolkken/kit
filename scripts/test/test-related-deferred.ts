import type { FileMapStamp } from '#scripts/josh/file-map-stamp'
import { test_pinned_logic } from './test-pinned-logic'

// **The count of related test files the cap left to CI, as one sentence** (joshuafolkken/kit#10077).
// Past `MAX_TEST_FILES` the rest runs in CI only, and a green `check:related`, a green gate and the
// review brief all read as "every related test passed" — so a red test past the cap went through two
// review rounds. The count rides the `test:related` green record (`FileMapStamp.deferred`) and every
// screen that vouches for that record prints this one line; none prints it when the cap cut nothing.

// The phrase both the selection's own line (`test-related-cap.ts`) and this note carry, so a screen that
// keeps only a check's last lines can still find the count in the output.
const DEFERRED_MARK = 'deferred to CI past the cap'

function field_of(count: number | undefined): { deferred?: number } {
	return count !== undefined && count > 0 ? { deferred: count } : {}
}

function note_of(count: number | undefined): string | undefined {
	if (count === undefined || count <= 0) return undefined
	const cap = String(test_pinned_logic.MAX_TEST_FILES)

	return `test:related: ${String(count)} related test file(s) ${DEFERRED_MARK} (${cap}) — not run locally`
}

function stamp_note(stamp: FileMapStamp | undefined): string | undefined {
	return note_of(stamp?.deferred)
}

// The last line carrying `DEFERRED_MARK`: a since-green run prints its own selection line first and the
// note of the count it vouches for (`test-related-run.ts`) last, so the last one is the count.
function mark_line(text: string): string | undefined {
	return text.split('\n').findLast((line) => line.includes(DEFERRED_MARK))
}

// The count that line states — the number before `DEFERRED_MARK` on the selection's line or this note —
// so the gate's own unit record can carry it to a later reuse.
const COUNT_PATTERN = new RegExp(String.raw`(\d+)\D*${DEFERRED_MARK}`, 'u')

function count_of(text: string): number | undefined {
	const count = COUNT_PATTERN.exec(mark_line(text) ?? '')?.[1]

	return count === undefined ? undefined : Number(count)
}

function report(count: number | undefined): void {
	const note = note_of(count)

	if (note !== undefined) process.stdout.write(`${note}\n`)
}

const test_related_deferred = {
	DEFERRED_MARK,
	count_of,
	field_of,
	mark_line,
	note_of,
	report,
	stamp_note,
}

export { test_related_deferred }
