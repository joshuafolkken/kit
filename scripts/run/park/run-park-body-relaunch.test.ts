import { describe, expect, it } from 'vitest'
import { run_park_body } from './run-park-body'

const PICK = '1 the lane moves'
const CHILD = 'なし'
const RELAUNCH = '親（lane:launch 9330）'
const RELAUNCH_TITLE = '1. Relaunch the lane'
const PUSH_AGAIN_TITLE = '1. head を再 push して CI を起動し直す'

function park_of(title: string, permission: string): string {
	return [
		'## How does the lane move?',
		'### 選択肢',
		title,
		'   - 層: A',
		`   - 必要な権限: ${permission}`,
		'### 推奨',
		PICK,
	].join('\n')
}

// joshuafolkken/kit#9361: an option that pushes the unchanged head again starts no CI.
describe('run_park_body.problem_of on a push-again option', () => {
	it('refuses an option pushing the head again with no new commit (ac-5ead11fe)', () => {
		expect(run_park_body.problem_of(park_of(PUSH_AGAIN_TITLE, CHILD))).toContain(
			'option 1 pushes the head again with no new commit',
		)
	})

	it('still reads a push-again park posted before the check as a park', () => {
		expect(run_park_body.is_park(park_of(PUSH_AGAIN_TITLE, CHILD))).toBe(true)
	})

	it.each(['1. 修正コミットを積んで再 push する', '1. Re-push with the fix commit'])(
		'accepts %j, which names the commit it pushes (ac-5ead11fe)',
		(title) => {
			expect(run_park_body.problem_of(park_of(title, CHILD))).toBeUndefined()
		},
	)
})

// joshuafolkken/kit#9361: a pick asking the parent to relaunch the lane is the launch the child
// already is.
describe('run_park_body.relaunch_pick', () => {
	it.each([
		[RELAUNCH, true],
		['親（issue:file …）', false],
		[CHILD, false],
	])('answers %j as %j (ac-643135cc)', (permission, expected) => {
		expect(run_park_body.relaunch_pick(park_of(RELAUNCH_TITLE, permission))).toBe(expected)
	})

	it('reads the permission of a parent pick, and none for a pick the child runs', () => {
		expect(run_park_body.parent_pick_permission(park_of(RELAUNCH_TITLE, RELAUNCH))).toBe(RELAUNCH)
		expect(run_park_body.parent_pick_permission(park_of(RELAUNCH_TITLE, CHILD))).toBeUndefined()
	})
})
