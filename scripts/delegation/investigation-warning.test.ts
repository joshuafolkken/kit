import { changed_paths_sync } from '#scripts/git/changed-paths-sync'
import { hook_decision } from '#scripts/josh/hook-decision'
import { hook_context_fixture } from '#tools/hooks/hook-context-fixture'
import { time_transcript_fixture } from '#tools/time/time-transcript-fixture'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { delegation_policy } from './delegation-policy'
import { investigation_warning } from './investigation-warning'

// The warning text alone, apart from the hook: it names the file one short of the refusal, and stays
// silent below it and on a call the refusal never judges.

const { ms, target_turn_lines } = time_transcript_fixture

const FILE_THRESHOLD = delegation_policy.INVESTIGATION_FILE_THRESHOLD
const NEXT_FILE = 'scripts/next.ts'
const NEXT_READ = { name: 'Read', input: { file_path: NEXT_FILE } }
const EDIT = { name: 'Edit', input: { file_path: NEXT_FILE, old_string: 'a', new_string: 'b' } }
const NEVER = { refused_at_ms: hook_decision.NEVER_MS, warned_at_ms: hook_decision.NEVER_MS }
const RUN = {
	transcript: 'main-line.jsonl',
	now_ms: ms(59),
	context: hook_context_fixture.of(process.cwd(), {}),
}

function files_tail(count: number): string {
	const files = Array.from(
		{ length: count },
		(_unused, index) => `scripts/warned-${String(index)}.ts`,
	)

	return target_turn_lines(0, files).join('\n')
}

describe('investigation_warning.text', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('names the file one short of the threshold', () => {
		expect(
			investigation_warning.text(files_tail(FILE_THRESHOLD - 2), NEXT_READ, RUN, NEVER),
		).toContain(`file ${String(FILE_THRESHOLD - 1)} of ${String(FILE_THRESHOLD)}`)
	})

	it('stays silent further below the threshold', () => {
		expect(investigation_warning.text(files_tail(0), NEXT_READ, RUN, NEVER)).toBeUndefined()
	})

	it('names the boundary when a branch-edited file lowers the transcript count', () => {
		vi.spyOn(changed_paths_sync, 'read_changed_paths').mockReturnValue(['scripts/warned-0.ts'])

		expect(
			investigation_warning.text(files_tail(FILE_THRESHOLD - 1), NEXT_READ, RUN, NEVER),
		).toContain(`file ${String(FILE_THRESHOLD - 1)} of ${String(FILE_THRESHOLD)}`)
	})

	it('stays silent on a call the refusal never judges', () => {
		expect(
			investigation_warning.text(files_tail(FILE_THRESHOLD - 2), EDIT, RUN, NEVER),
		).toBeUndefined()
	})
})
