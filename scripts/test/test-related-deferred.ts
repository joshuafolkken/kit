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

function report(count: number | undefined): void {
	const note = note_of(count)

	if (note !== undefined) process.stdout.write(`${note}\n`)
}

const test_related_deferred = { DEFERRED_MARK, field_of, note_of, report, stamp_note }

export { test_related_deferred }
