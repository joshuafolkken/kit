import { git_gh_issue_list } from '#scripts/gh/git-gh-issue-list'
import { git_ancestor } from '#scripts/git/git-ancestor'
import { git_spawn } from '#scripts/git/git-spawn'
import { describe, expect, it, vi } from 'vitest'
import { run_handoff_held_wip, type HeldPorts } from './run-handoff-held-wip'

// joshuafolkken/kit#9304: a `new` hand-off carries the session's unlanded wip branches with their takers.

const KEY = 'JOSH_HANDOFF_HELD_WIP'
const NEW_LINE = 'kickoff new'

function ports(landed: ReadonlyArray<string> = []): HeldPorts {
	return {
		list_branches: async () => [
			{ branch: 'wip/a', sha: 'a1' },
			{ branch: 'wip/b', sha: 'b1' },
			{ branch: 'wip/c', sha: 'c1' },
		],
		is_landed: async (sha) => landed.includes(sha),
		taker_of: async (branch) => (branch === 'wip/a' ? '9216' : undefined),
	}
}

describe('run_handoff_held_wip.environment_of', () => {
	it('hands down every unlanded branch with its taker on a new line', async () => {
		const result = await run_handoff_held_wip.environment_of({ line: NEW_LINE }, ports())

		expect(result).toStrictEqual({ [KEY]: 'wip/a#9216 wip/b wip/c' })
	})

	it('leaves out landed branches and the one --wip names', async () => {
		const handoff = { line: NEW_LINE, wip: 'wip/b' }
		const result = await run_handoff_held_wip.environment_of(handoff, ports(['c1']))

		expect(result).toStrictEqual({ [KEY]: 'wip/a#9216' })
	})

	it('hands down nothing once every branch has landed', async () => {
		const result = await run_handoff_held_wip.environment_of(
			{ line: NEW_LINE },
			ports(['a1', 'b1', 'c1']),
		)

		expect(result).toStrictEqual({})
	})

	it('reads no branches on a line naming an Issue', async () => {
		const fake = { ...ports(), list_branches: vi.fn(ports().list_branches) }
		const result = await run_handoff_held_wip.environment_of({ line: 'fullrun #42' }, fake)

		expect(result).toStrictEqual({})
		expect(fake.list_branches).not.toHaveBeenCalled()
	})
})

describe('run_handoff_held_wip.environment_of live ports', () => {
	const SHA_A = 'a'.repeat(40)
	const SHA_B = 'b'.repeat(40)
	const SHA_C = 'c'.repeat(40)

	function taken_by(branch: string): string {
		if (branch !== 'wip/a') return '[]'

		return JSON.stringify([
			{ number: 7, body: 'mentions wip/a in passing' },
			{ number: 9216, body: `- 取り込むブランチ: wip/a @ ${SHA_A}` },
		])
	}

	it('reads local wip refs, origin/main ancestry and adopt rows', async () => {
		const read = vi
			.spyOn(git_spawn, 'read')
			.mockResolvedValue([`wip/a ${SHA_A}`, `wip/b ${SHA_B}`, `wip/c ${SHA_C}`, ''].join('\n'))
		const ancestor = vi
			.spyOn(git_ancestor, 'is_ancestor')
			.mockImplementation(async (sha) => sha === SHA_B)

		vi.spyOn(git_gh_issue_list, 'issue_list').mockImplementation(async (options) => ({
			json: taken_by(options.body_term ?? ''),
			is_capped: false,
		}))

		const result = await run_handoff_held_wip.environment_of({ line: NEW_LINE })

		expect(result).toStrictEqual({ [KEY]: 'wip/a#9216 wip/c' })
		expect(read.mock.calls[0]?.[0]).toContain('refs/heads/wip/')
		expect(ancestor).toHaveBeenCalledWith(SHA_A, 'origin/main')
	})
})
