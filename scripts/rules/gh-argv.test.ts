import { describe, expect, it } from 'vitest'
import { gh_argv } from './gh-argv'

// The argv cut the `gh`-reading rows share; `scripts/behavior/pr-create-call.test.ts` covers it end to
// end through the PR-creation matcher.

function is_gh(segment: string): boolean {
	return segment.trim().startsWith(gh_argv.GH_COMMAND)
}

describe('gh_argv.positional_words', () => {
	it('drops flags and the value a value-taking flag takes', () => {
		expect(
			gh_argv.positional_words(['-R', 'o/r', 'pr', '--fill', 'create'], gh_argv.VALUE_TAKING_FLAGS),
		).toStrictEqual(['pr', 'create'])
	})

	it('keeps a word after a flag that takes no value', () => {
		expect(gh_argv.positional_words(['--web', 'view'], gh_argv.VALUE_TAKING_FLAGS)).toStrictEqual([
			'view',
		])
	})
})

describe('gh_argv.is_help_call', () => {
	it.each([
		[['pr', 'create', '--help'], true],
		[['pr', 'create', '-h'], true],
		[['pr', 'create', '--title', '-h'], false],
		[['pr', 'view', '12'], false],
	])('reads %j as a help call: %s', (args, expected) => {
		expect(gh_argv.is_help_call(args)).toBe(expected)
	})
})

describe('gh_argv.has_run_segment', () => {
	it.each([
		['git push && gh pr view 1', true],
		["bash -c 'git push && gh pr view 1'", true],
		['grep -E "x|gh pr view|y" file', false],
		['echo "gh pr view"', false],
	])('finds a run gh segment in %j: %s', (command, expected) => {
		expect(gh_argv.has_run_segment(command, is_gh)).toBe(expected)
	})
})
