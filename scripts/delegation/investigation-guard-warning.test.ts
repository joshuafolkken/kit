import { rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { hook_context_fixture } from '#tools/hooks/hook-context-fixture'
import { temporary_directory } from '#tools/test/temporary-directory'
import { time_transcript_fixture } from '#tools/time/time-transcript-fixture'
import { afterAll, describe, expect, it } from 'vitest'
import { delegation_policy } from './delegation-policy'
import { investigation_outcome, refusal_path, warning_path } from './investigation-guard'
import { investigation_reads } from './investigation-reads'

// The pre-refusal warning: the call that brings a count one short of the refusal names the count and
// the threshold, a call further below stays silent, and the refusal at the threshold is unchanged.

const WORK_DIRECTORY = temporary_directory('suite')('investigation-guard-warning-')
const WRITTEN_TRANSCRIPTS: Array<string> = []
const { BRANCH, ms, result_line, target_turn_lines, turn_call_line } = time_transcript_fixture

const FILE_THRESHOLD = delegation_policy.INVESTIGATION_FILE_THRESHOLD
const SEARCH_THRESHOLD = delegation_policy.INVESTIGATION_SEARCH_TURN_THRESHOLD
const OPTIONS = {
	now_ms: ms(59),
	context: hook_context_fixture.of(process.cwd(), {}),
}
const NEXT_FILE = 'scripts/next.ts'
const SEARCH_MINUTES = 3
const SEARCH = { command: 'grep -rn needle scripts' }
const NEXT_SEARCH = { name: 'Bash', input: { command: 'rg haystack scripts' } }

function read_files(count: number): Array<string> {
	return Array.from({ length: count }, (_unused, index) => `scripts/warned-${String(index)}.ts`)
}

function search_turns(count: number): Array<string> {
	return Array.from({ length: count }, (_unused, turn) => {
		const minute = turn * SEARCH_MINUTES
		const id = `search-${String(minute)}`

		return [
			turn_call_line(minute, `message-${String(minute)}`, id, { name: 'Bash', input: SEARCH }),
			result_line(minute + 1, BRANCH, id),
		]
	}).flat()
}

const CLEAR = { reason: undefined, notice: undefined, fault: undefined }
const REFUSAL_CASE = 'refuses at the threshold with the unchanged reason and no warning'

function write_transcript(name: string, lines: ReadonlyArray<string>): string {
	const target = path.join(WORK_DIRECTORY, `${name}.jsonl`)

	writeFileSync(target, lines.join('\n'))
	WRITTEN_TRANSCRIPTS.push(target)

	return target
}

// One closed turn reading `count` subject files.
function files_transcript(name: string, count: number): string {
	return write_transcript(name, target_turn_lines(0, read_files(count)))
}

// A turn reading only an instruction document, which neither count holds.
function uncounted_lines(): Array<string> {
	return target_turn_lines(0, ['CLAUDE.md'])
}

function read_payload(transcript_path: string, file_path: string = NEXT_FILE): string {
	return JSON.stringify({
		hook_event_name: 'PreToolUse',
		transcript_path,
		tool_name: 'Read',
		tool_input: { file_path },
	})
}

function search_payload(transcript_path: string): string {
	return JSON.stringify({
		hook_event_name: 'PreToolUse',
		transcript_path,
		tool_name: NEXT_SEARCH.name,
		tool_input: NEXT_SEARCH.input,
	})
}

afterAll(() => {
	for (const transcript of WRITTEN_TRANSCRIPTS) {
		rmSync(refusal_path(transcript), { force: true })
		rmSync(warning_path(transcript), { force: true })
	}
})

describe('investigation guard — the pre-refusal warning on files', () => {
	it('warns on the read that brings the count one short of the threshold', () => {
		const transcript = files_transcript('file-warn', FILE_THRESHOLD - 2)
		const outcome = investigation_outcome(read_payload(transcript), OPTIONS)

		expect(outcome.reason).toBeUndefined()
		expect(outcome.notice).toContain(
			`file ${String(FILE_THRESHOLD - 1)} of ${String(FILE_THRESHOLD)}`,
		)
		expect(outcome.notice).toContain(investigation_reads.DELEGATION_POINTER)
	})

	it('stays silent on a read further below the threshold', () => {
		const transcript = write_transcript('file-below', uncounted_lines())

		expect(investigation_outcome(read_payload(transcript), OPTIONS)).toStrictEqual(CLEAR)
	})

	it('stays silent on a re-read, which adds nothing to the count', () => {
		const transcript = files_transcript('file-reread', FILE_THRESHOLD - 1)
		// The first file the transcript already read, as one string.
		const pending = read_files(1).join('')

		expect(investigation_outcome(read_payload(transcript, pending), OPTIONS).notice).toBeUndefined()
	})

	it(REFUSAL_CASE, () => {
		const transcript = files_transcript('file-refuse', FILE_THRESHOLD - 1)
		const outcome = investigation_outcome(read_payload(transcript), OPTIONS)

		expect(outcome.reason).toBe(investigation_reads.REASON)
		expect(outcome.notice).toBeUndefined()
	})
})

describe('investigation guard — the pre-refusal warning on search turns', () => {
	it('warns on the search turn that brings the count one short of the threshold', () => {
		const transcript = write_transcript('search-warn', search_turns(SEARCH_THRESHOLD - 2))
		const outcome = investigation_outcome(search_payload(transcript), OPTIONS)

		expect(outcome.reason).toBeUndefined()
		expect(outcome.notice).toContain(
			`search turn ${String(SEARCH_THRESHOLD - 1)} of ${String(SEARCH_THRESHOLD)}`,
		)
	})

	it('stays silent on the first search turn', () => {
		const transcript = write_transcript('search-below', uncounted_lines())

		expect(investigation_outcome(search_payload(transcript), OPTIONS).notice).toBeUndefined()
	})

	it(REFUSAL_CASE, () => {
		const transcript = write_transcript('search-refuse', search_turns(SEARCH_THRESHOLD - 1))
		const outcome = investigation_outcome(search_payload(transcript), OPTIONS)

		expect(outcome.reason).toBe(investigation_reads.REASON)
		expect(outcome.notice).toBeUndefined()
	})
})
