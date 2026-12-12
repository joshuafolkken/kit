import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { own_transcript } from '#scripts/cost-runtime/own-transcript'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { run_park_cli } from './run-park-cli'

const make_directory = temporary_directory('suite')

const { apply_mock } = vi.hoisted(() => ({
	apply_mock: vi.fn(async (_issue: string, _outcome: string, _body: string) => ({
		is_labelled: true,
		is_commented: true,
	})),
}))

vi.mock('#scripts/cost-runtime/own-transcript', () => ({ own_transcript: { read: vi.fn() } }))
vi.mock('#scripts/issue/issue-park', () => ({ issue_park: { apply: apply_mock } }))
vi.mock('./run-park', () => ({ run_park: { record: vi.fn(() => true), clear: vi.fn() } }))
vi.mock('./run-park-release', () => ({ run_park_release: { release: vi.fn(async () => 0) } }))
vi.mock('./run-park-lane', () => ({
	run_park_lane: { with_lane_note: (body: string): string => body },
}))
vi.mock('./run-park-post-merge', () => ({
	run_park_post_merge: { is_refused: vi.fn(async () => false) },
}))
vi.mock('./run-park-answered', () => ({
	run_park_answered: { refusal_of: vi.fn(async () => undefined) },
}))
vi.mock('#scripts/run/step/run-step-section', () => ({
	run_step_section: { PARK: 'run:park', print_once: vi.fn(() => 0) },
}))

const UNIT = 'design-consultant'
const ISSUE = '9546'
const DIRECTORY = '/lane/9546'
const BODY_FILE = path.join(make_directory('run-park-consultation-'), 'park.md')
const CONCLUSION = '相談: 1 — design-consultant: the cheaper path, reversible'
const OPTIONS =
	'### 選択肢\n1. Keep\n   - 層: A\n   - 必要な権限: owner コメント\n2. Drop\n   - 層: C\n   - 必要な権限: 人'
const BODY = `## Which?\n\n${OPTIONS}\n\n### 推奨\n1 cheaper\n${CONCLUSION}\n`
const ARGV = [
	ISSUE,
	'--body-file',
	BODY_FILE,
	'--outcome',
	'pnpm josh backlog:triage --apply 9546 --blocked-by 9533',
]

function transcript_with(subagent_type: string): string {
	const block = { type: 'tool_use', id: 'toolu_1', name: 'Agent', input: { subagent_type } }

	return JSON.stringify({ type: 'assistant', message: { content: [block] } })
}

beforeEach(() => {
	writeFileSync(BODY_FILE, BODY)
	apply_mock.mockClear()
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

// joshuafolkken/kit#9546: a `needs-decision` park goes through the `design-consultant` unit first.
describe('run:park design consultation', () => {
	it('refuses a park the session did not consult on, before any write', async () => {
		vi.mocked(own_transcript.read).mockReturnValue(transcript_with('investigator'))

		await expect(run_park_cli.run(ARGV, DIRECTORY)).resolves.toBe(1)
		expect(apply_mock).not.toHaveBeenCalled()
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining(UNIT))
	})

	it('posts a consulted park with its conclusion and the count marker', async () => {
		vi.mocked(own_transcript.read).mockReturnValue(transcript_with(UNIT))

		await expect(run_park_cli.run(ARGV, DIRECTORY)).resolves.toBe(0)
		const posted = String(apply_mock.mock.calls[0]?.[2])

		expect(posted).toContain(CONCLUSION)
		expect(posted).toContain('<!-- josh:design-consultation park calls=1 -->')
	})
})
