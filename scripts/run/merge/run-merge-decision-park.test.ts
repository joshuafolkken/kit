import { git_gh_command } from '#scripts/gh/git-gh-command'
import { issue_park } from '#scripts/issue/issue-park'
import { issue_state_cli } from '#scripts/issue/issue-state-cli'
import { session_language } from '#scripts/josh/session-language'
import { lane_registry } from '#scripts/lane/lane-registry'
import { lane_seat_fixture } from '#scripts/lane/lane-seat-fixture'
import { run_carry } from '#scripts/run/carry/run-carry'
import { run_ending } from '#scripts/run/ending/run-ending'
import { run_label } from '#scripts/run/label/run-label'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { run_merge_decision } from './run-merge-decision'
import { run_merge_decision_fixture } from './run-merge-decision-fixture'
import { run_merge_steps } from './run-merge-steps'

const IDEOGRAPHIC_SPACE = '\u{3000}'

const CHILD = '6268'
const NEEDS_DECISION = 'needs-decision'
const STALLED = 'run:stalled'
const MANUAL = 'run:manual'
const CARRY = {
	invocation: 'backlogrun',
	started_at: new Date().toISOString(),
	merged: 0,
	filed: 0,
	cuts: 0,
	failures: 0,
	outages: 0,
}
const CONTEXT = {
	child: CHILD,
	epic: undefined,
	repo: undefined,
	over: true as const,
	owner: run_carry.NO_OWNER,
	output: '/stub/6268.log',
}

beforeEach(() => {
	vi.spyOn(git_gh_command, 'issue_blocked_by_references').mockResolvedValue([])
	vi.spyOn(git_gh_command, 'issue_get_body').mockResolvedValue('')
	vi.spyOn(issue_state_cli, 'read_issue').mockResolvedValue({ kind: 'unreadable' })
	vi.spyOn(run_carry, 'repository_directory').mockResolvedValue('/stub')
	vi.spyOn(run_carry, 'read_carry').mockReturnValue({ kind: 'carried', carry: CARRY })
	vi.spyOn(run_label, 'unmark').mockResolvedValue(true)
	vi.spyOn(lane_registry, 'find_open_lane').mockResolvedValue(undefined)
	vi.spyOn(issue_park, 'apply').mockResolvedValue({ is_labelled: true, is_commented: true })
})
beforeEach(lane_seat_fixture.mock_stop)

describe('run_merge_steps — usage-limit park', () => {
	it('does not count a usage-limit park with a sent confirmation as failure', async () => {
		const confirmation = JSON.stringify({
			type: 'item.completed',
			item: {
				type: 'command_execution',
				command: 'pnpm josh notify --task-type confirmation --body-file .josh/tmp/question.md',
				exit_code: 0,
			},
		})

		vi.spyOn(run_ending, 'read_transcript').mockReturnValue(
			`${run_merge_decision_fixture.transcript('Park recorded; usage limit skipped the judgment.')}\n${confirmation}`,
		)
		const apply = vi.spyOn(run_carry, 'apply_change')

		expect(await run_merge_steps.do_failed(CONTEXT)).toMatchObject({
			is_parked: true,
			cause: NEEDS_DECISION,
		})
		expect(apply).not.toHaveBeenCalled()
	})
})

describe('run_merge_steps — questions park as decisions', () => {
	it.each(run_merge_decision_fixture.MESSAGES)(
		'does not count failure (ac-449e2c86): %s',
		async (message) => {
			vi.spyOn(run_ending, 'read_transcript').mockReturnValue(
				run_merge_decision_fixture.transcript(message),
			)
			const apply = vi.spyOn(run_carry, 'apply_change')

			const result = await run_merge_steps.do_failed(CONTEXT)

			expect(result).toMatchObject({ is_parked: true, cause: NEEDS_DECISION })
			expect(issue_park.apply).toHaveBeenCalledExactlyOnceWith(
				CHILD,
				NEEDS_DECISION,
				expect.stringContaining(message),
			)
			expect(apply).not.toHaveBeenCalled()
		},
	)

	it('refuses an unowned run before changing its labels', async () => {
		vi.spyOn(run_ending, 'read_transcript').mockReturnValue(
			run_merge_decision_fixture.transcript('Proceed?'),
		)
		vi.spyOn(run_carry, 'read_carry').mockReturnValue({
			kind: 'carried',
			carry: { ...CARRY, is_handed_off: true },
		})

		expect(await run_merge_steps.do_failed(CONTEXT)).toMatchObject({ is_refused: true })
		expect(issue_park.apply).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#9807, #10004: a person's work is read from the fixed stop mark on its own line.
const PERSON_WORK_MESSAGES = [
	'実装は完了しました。受け入れ条件はリリース後に人が確かめます。\n停止: 人の作業',
	'停止: 人の作業\n受け入れ条件 1 が残っています。',
	'受け入れ条件 1 が残っています。\n停止：人の作業 ',
]
// Prose without the mark, even prose that names a person's work, is a mechanical stop.
const MECHANICAL_MESSAGES = [
	'The gate failed on lint.',
	'lint で止まりました。人の作業は残っていません。',
	'受け入れ条件 1 が人の作業として残っています。',
	'この行は 停止: 人の作業 を文中で触れるだけです。',
]

describe('run_merge_steps — a person’s work parks as run:manual', () => {
	it.each(PERSON_WORK_MESSAGES)('parks run:manual, not run:stalled: %s', async (message) => {
		vi.spyOn(run_ending, 'read_transcript').mockReturnValue(
			run_merge_decision_fixture.transcript(message),
		)
		const apply = vi.spyOn(run_carry, 'apply_change')

		const result = await run_merge_steps.do_failed(CONTEXT)

		expect(result).toMatchObject({ is_parked: true, cause: MANUAL })
		expect(issue_park.apply).toHaveBeenCalledExactlyOnceWith(
			CHILD,
			MANUAL,
			expect.stringContaining(message),
		)
		expect(apply).not.toHaveBeenCalled()
	})

	it.each(MECHANICAL_MESSAGES)('keeps a mechanical stop on run:stalled: %s', async (message) => {
		vi.spyOn(run_ending, 'read_transcript').mockReturnValue(
			run_merge_decision_fixture.transcript(message),
		)

		await run_merge_steps.do_failed(CONTEXT)

		expect(issue_park.apply).toHaveBeenCalledExactlyOnceWith(CHILD, STALLED, expect.any(String))
	})
})

// joshuafolkken/kit#10004: a wait on a person's answer is read from the fixed stop mark, not from prose.
describe('run_merge_steps — the confirmation stop mark', () => {
	it.each(['停止: 確認待ち', `停止：確認待ち${IDEOGRAPHIC_SPACE}`])(
		'parks needs-decision on the mark with no question: %s',
		async (mark) => {
			vi.spyOn(run_ending, 'read_transcript').mockReturnValue(
				run_merge_decision_fixture.transcript(`方式の判断をもらうまで止めます。\n${mark}`),
			)

			await run_merge_steps.do_failed(CONTEXT)

			expect(issue_park.apply).toHaveBeenCalledExactlyOnceWith(
				CHILD,
				NEEDS_DECISION,
				expect.any(String),
			)
		},
	)

	it('keeps prose that names a wait without the mark on run:stalled', async () => {
		vi.spyOn(run_ending, 'read_transcript').mockReturnValue(
			run_merge_decision_fixture.transcript('承認を待っています。'),
		)

		await run_merge_steps.do_failed(CONTEXT)

		expect(issue_park.apply).toHaveBeenCalledExactlyOnceWith(CHILD, STALLED, expect.any(String))
	})
})

describe('run_merge_decision.park_event — a person’s work', () => {
	it('names run:manual, not a stall cause', () => {
		expect(run_merge_decision.park_event(CHILD, MANUAL)).toBe(`#${CHILD} parked (${MANUAL})`)
	})
})

describe('run_merge_steps — the decision park comment', () => {
	it('posts the decision prose in the session language (ac-bc8ebf54)', async () => {
		vi.stubEnv(session_language.ENV_KEY, 'ja')
		vi.spyOn(run_ending, 'read_transcript').mockReturnValue(
			run_merge_decision_fixture.transcript('Proceed?'),
		)

		await run_merge_steps.do_failed(CONTEXT)

		expect(issue_park.apply).toHaveBeenCalledExactlyOnceWith(
			CHILD,
			NEEDS_DECISION,
			expect.stringContaining('子があなたの回答を待っている'),
		)
		vi.unstubAllEnvs()
	})
})
