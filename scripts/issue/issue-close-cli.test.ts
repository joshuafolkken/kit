import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { repo_party } from '#scripts/discovery/repo-party'
import { lane_paths } from '#scripts/lane/lane-paths'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { issue_close_cli } from './issue-close-cli'

// joshuafolkken/kit#10064: the person-approved completed close. The GitHub read and write and the
// owners are mocked, so what refuses before any write, and the close's arguments, are read back.

const mocks = vi.hoisted(() => ({
	issue_get_state_and_relations: vi.fn<(issue_number: string) => Promise<string | undefined>>(),
	issue_close:
		vi.fn<
			(issue_number: string, comment: string | undefined, reason?: string) => Promise<boolean>
		>(),
}))

vi.mock('#scripts/gh/git-gh-command', () => ({
	git_gh_command: {
		issue_close: mocks.issue_close,
		issue_get_state_and_relations: mocks.issue_get_state_and_relations,
	},
}))

const ISSUE = '10044'
const OWNER = 'joshuafolkken'
const THIRD_PARTY_OWNER = 'someone-else'
const REASON = '計測が終わり、判断は #10050 に記録した。'
const FLAG = '--reason-file'
const make_directory = temporary_directory('suite')
const work = make_directory('issue-close-cli-')
const REASON_FILE = path.join(work, 'reason.md')
const EMPTY_FILE = path.join(work, 'empty.md')
const CLOSE_ARGV = [ISSUE, FLAG, REASON_FILE]

function state_json(state: string): string {
	return JSON.stringify({ state, labels: [], blockedBy: { nodes: [] } })
}

beforeEach(() => {
	writeFileSync(REASON_FILE, `${REASON}\n`)
	writeFileSync(EMPTY_FILE, '  \n')
	mocks.issue_get_state_and_relations.mockReset().mockResolvedValue(state_json('OPEN'))
	mocks.issue_close.mockReset().mockResolvedValue(true)
	vi.spyOn(repo_party, 'current_owner').mockReturnValue(OWNER)
	vi.spyOn(repo_party, 'placeholder_owners').mockReturnValue([OWNER])
	vi.spyOn(lane_paths, 'lane_issue_of').mockReturnValue(undefined)
})

describe('issue_close_cli.run — the close', () => {
	it('posts the reason and closes as completed', async () => {
		await expect(issue_close_cli.run(CLOSE_ARGV)).resolves.toBe(0)
		expect(mocks.issue_close).toHaveBeenCalledExactlyOnceWith(ISSUE, REASON)
	})

	it('exits 1 when the close fails', async () => {
		mocks.issue_close.mockResolvedValue(false)

		await expect(issue_close_cli.run(CLOSE_ARGV)).resolves.toBe(1)
	})
})

describe('issue_close_cli.run — refusals', () => {
	it.each([
		['no reason flag', [ISSUE]],
		['an unknown flag', [...CLOSE_ARGV, '--not-a-flag']],
		['an empty reason file', [ISSUE, FLAG, EMPTY_FILE]],
		['a missing reason file', [ISSUE, FLAG, path.join(work, 'missing.md')]],
	])('refuses %s with nothing written', async (_label, argv) => {
		await expect(issue_close_cli.run(argv)).resolves.toBe(1)
		expect(mocks.issue_close).not.toHaveBeenCalled()
	})

	// The review of joshuafolkken/kit#10064: a lane child never closes its own Issue as done.
	it('refuses inside a lane with nothing read or written', async () => {
		vi.spyOn(lane_paths, 'lane_issue_of').mockReturnValue(ISSUE)

		await expect(issue_close_cli.run(CLOSE_ARGV)).resolves.toBe(1)
		expect(mocks.issue_get_state_and_relations).not.toHaveBeenCalled()
		expect(mocks.issue_close).not.toHaveBeenCalled()
	})

	it.each([
		['an Issue already closed', state_json('CLOSED')],
		['an Issue whose state was not read', undefined],
	])('refuses %s before the close', async (_label, state) => {
		mocks.issue_get_state_and_relations.mockResolvedValue(state)

		await expect(issue_close_cli.run(CLOSE_ARGV)).resolves.toBe(1)
		expect(mocks.issue_close).not.toHaveBeenCalled()
	})

	it.each([
		['a third-party target', [THIRD_PARTY_OWNER]],
		['an unread owner', [undefined]],
		['a fork whose upstream is third-party', [OWNER, THIRD_PARTY_OWNER]],
	])('refuses %s with nothing read or written', async (_label, owners) => {
		vi.spyOn(repo_party, 'placeholder_owners').mockReturnValue(owners)

		await expect(issue_close_cli.run(CLOSE_ARGV)).resolves.toBe(1)
		expect(mocks.issue_get_state_and_relations).not.toHaveBeenCalled()
		expect(mocks.issue_close).not.toHaveBeenCalled()
	})
})
