import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { design_consultation } from '#scripts/agent/design-consultation'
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

const ISSUE = '9588'
const DIRECTORY = '/lane/9588'
const BODY_FILE = path.join(make_directory('run-park-auto-pick-'), 'park.md')

function argv_of(outcome: string): Array<string> {
	return [ISSUE, '--body-file', BODY_FILE, '--outcome', outcome]
}

const ARGV = argv_of('person: pick a name')
const PARENT_ACT_ARGV = argv_of('pnpm josh backlog:triage --apply 9588 --blocked-by 9533')
const PERSON_OPTION = '2. Drop\n   - 層: C\n   - 必要な権限: 人'

function body_of(first_option: string, pick: string): string {
	return `## Which?\n\n### 選択肢\n${first_option}\n${PERSON_OPTION}\n\n### 推奨\n${pick}\n`
}

const AUTO_OPTION = '1. Keep\n   - 層: A\n   - 必要な権限: なし'
const SELF_DECIDED = body_of(AUTO_OPTION, '1 cheaper')

beforeEach(() => {
	apply_mock.mockClear()
	vi.spyOn(design_consultation, 'refusal_of').mockReturnValue(undefined)
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

// joshuafolkken/kit#9588: a pick the parent would adopt unasked is the child's to decide.
describe('run:park self-decided pick', () => {
	it('refuses a tier A, no-permission recommendation and points to Auto-decided', async () => {
		writeFileSync(BODY_FILE, SELF_DECIDED)

		await expect(run_park_cli.run(ARGV, DIRECTORY)).resolves.toBe(1)
		expect(apply_mock).not.toHaveBeenCalled()
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining('Auto-decided: <choice>'))
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining('Nothing was labelled'))
	})

	it('refuses before the design consultation is checked', async () => {
		writeFileSync(BODY_FILE, SELF_DECIDED)

		await run_park_cli.run(ARGV, DIRECTORY)

		expect(design_consultation.refusal_of).not.toHaveBeenCalled()
	})

	it('still parks a tier A pick whose outcome is the parent act', async () => {
		writeFileSync(BODY_FILE, SELF_DECIDED)

		await expect(run_park_cli.run(PARENT_ACT_ARGV, DIRECTORY)).resolves.toBe(0)
		expect(apply_mock).toHaveBeenCalledOnce()
	})

	it.each([
		[
			'a parent permission',
			body_of('1. Edit\n   - 層: A\n   - 必要な権限: 親（Issue 本文の編集）', '1 x'),
		],
		['a tier C pick', body_of('1. Keep\n   - 層: C\n   - 必要な権限: 人', '1 cheaper')],
		['no recommendation', body_of(AUTO_OPTION, '推奨なし — 人')],
	])('still parks %s', async (_name, body) => {
		writeFileSync(BODY_FILE, body)

		await expect(run_park_cli.run(ARGV, DIRECTORY)).resolves.toBe(0)
		expect(apply_mock).toHaveBeenCalledOnce()
	})
})
