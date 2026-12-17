import { time_transcript_fixture } from '#tools/time/time-transcript-fixture'
import { describe, expect, it } from 'vitest'
import { FILING_COMMAND, filings_tail } from './delivered-rules-fixture'
import { turn_filings } from './turn-filings'

// joshuafolkken/kit#2119: the filing count over a transcript tail, including that a guard-refused
// filing is not counted. The filing cap itself is `issue:file`'s step since joshuafolkken/kit#4750,
// pinned in `scripts/issue/issue-file-cap.test.ts`.

const THREE = 3
const ONE_REFUSED = 1
const HELD_MINUTE = 30
const HELD_ID = 'filing-held'
const { BRANCH, result_line } = time_transcript_fixture
// The line `issue:file` holds an unacknowledged duplicate with (`issue-file-pass.ts`).
const PIPED_FAILURE =
	'✖ duplicate candidate(s) 12 not declared separate — read each (`issue-fold-existing.md`); fold into a duplicate, or reissue with `--distinct 12` when each is a separate deliverable.'
const BACKGROUND_LAUNCH = 'Command running in background with ID: b1x2y3'
const HELD_CALL_LINE = time_transcript_fixture.tool_call_line(
	HELD_MINUTE,
	time_transcript_fixture.BRANCH,
	{ name: 'Bash', input: { command: FILING_COMMAND }, id: HELD_ID },
)
const HELD_RESULT_LINE = time_transcript_fixture.error_result_line(
	HELD_MINUTE,
	time_transcript_fixture.BRANCH,
	HELD_ID,
	'✖ duplicate candidate(s) 12 not declared separate',
)

describe('filing_count', () => {
	it('counts every filing the tail carries', () => {
		expect(turn_filings.filing_count(filings_tail(THREE))).toBe(THREE)
	})

	it('is zero for a tail with no filing', () => {
		expect(turn_filings.filing_count('')).toBe(0)
	})

	it('does not count a guard-refused filing', () => {
		expect(turn_filings.filing_count(filings_tail(THREE, ONE_REFUSED))).toBe(THREE - ONE_REFUSED)
	})

	// joshuafolkken/kit#2808: `issue:file` holding a filing itself exits non-zero with no guard named.
	it('does not count a filing issue:file held without any guard refusing it', () => {
		const tail = [filings_tail(THREE), HELD_CALL_LINE, HELD_RESULT_LINE].join('\n')

		expect(turn_filings.filing_count(tail)).toBe(THREE)
	})

	// A pipe (`issue:file … | tail`) hands back the call as a success; josh's failure line says it filed
	// nothing.
	it('does not count a filing whose piped output reports a failure', () => {
		const piped = result_line(HELD_MINUTE, BRANCH, HELD_ID, PIPED_FAILURE)

		expect(turn_filings.filing_count([HELD_CALL_LINE, piped].join('\n'))).toBe(0)
	})
})

// `unasked-filing.ts` reads which filings came back: a call still in hand has filed nothing yet.
function is_filing(command: string): boolean {
	return command === FILING_COMMAND
}

describe('settled_count', () => {
	it('counts the filings that came back without failing', () => {
		expect(turn_filings.settled_count(filings_tail(THREE, ONE_REFUSED), is_filing)).toBe(
			THREE - ONE_REFUSED,
		)
	})

	it('does not count a filing still in hand', () => {
		expect(turn_filings.settled_count(HELD_CALL_LINE, is_filing)).toBe(0)
	})

	it('does not settle a filing whose piped output reports a failure', () => {
		const tail = [HELD_CALL_LINE, result_line(HELD_MINUTE, BRANCH, HELD_ID, PIPED_FAILURE)].join(
			'\n',
		)

		expect(turn_filings.settled_count(tail, is_filing)).toBe(0)
	})

	it('does not count a filing launched in the background', () => {
		const tail = [
			HELD_CALL_LINE,
			result_line(HELD_MINUTE, BRANCH, HELD_ID, BACKGROUND_LAUNCH),
		].join('\n')

		expect(turn_filings.settled_count(tail, is_filing)).toBe(0)
	})

	it('reads the filing commands the caller names', () => {
		expect(turn_filings.settled_count(filings_tail(THREE), () => false)).toBe(0)
	})
})

// joshuafolkken/kit#2422: the stop guard asks whether *this turn* filed, so a filing before the last
// prompt must not count.
const PROMPT_LINE = JSON.stringify({
	type: 'user',
	timestamp: '2026-09-23T00:00:00.000Z',
	message: { role: 'user', content: 'next task' },
})

describe('turn_filing_count', () => {
	it('counts only the filings after the last prompt', () => {
		const tail = [filings_tail(THREE), PROMPT_LINE, filings_tail(ONE_REFUSED + 1)].join('\n')

		expect(turn_filings.turn_filing_count(tail)).toBe(ONE_REFUSED + 1)
	})

	it('is zero when the filings all precede the last prompt', () => {
		expect(turn_filings.turn_filing_count([filings_tail(THREE), PROMPT_LINE].join('\n'))).toBe(0)
	})

	it('reads the whole tail when no prompt is on it', () => {
		expect(turn_filings.turn_filing_count(filings_tail(THREE))).toBe(THREE)
	})
})
