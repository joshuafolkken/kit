import { describe, expect, it } from 'vitest'
import { run_park_push_again } from './run-park-push-again'

const NAME = 'option 1'

// joshuafolkken/kit#9361: pushing the head the pull request already has sends no synchronize event.
describe('run_park_push_again.problem_of', () => {
	it.each([
		'1. head を再 push して CI を起動し直す',
		'1. Re-push the head to restart CI',
		'1. コミットなしで再 push する',
		'1. Re-push with no new commit',
	])('refuses %j, which names no new commit (ac-5ead11fe)', (title) => {
		expect(run_park_push_again.problem_of(title, NAME)).toContain(
			'option 1 pushes the head again with no new commit',
		)
	})

	it.each([
		'1. 修正コミットを積んで再 push する',
		'1. Re-push with the fix commit',
		'1. Rerun the failed check',
		'1. Fix the pre-push hook',
		undefined,
	])('accepts %j (ac-5ead11fe)', (title) => {
		expect(run_park_push_again.problem_of(title, NAME)).toBeUndefined()
	})
})
