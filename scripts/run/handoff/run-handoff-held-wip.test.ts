import { git_gh_issue_list } from '#scripts/gh/git-gh-issue-list'
import { git_ancestor } from '#scripts/git/git-ancestor'
import { git_spawn } from '#scripts/git/git-spawn'
import { describe, expect, it, vi } from 'vitest'
import { run_handoff_held_wip, type HeldPorts } from './run-handoff-held-wip'

// joshuafolkken/kit#9304: a `new` hand-off carries the unlanded wip branches `--held` names, with takers.

const KEY = 'JOSH_HANDOFF_HELD_WIP'
const NEW_LINE = 'kickoff new'
const NAMED = ['wip/a', 'wip/b', 'wip/c']
const A_HELD = 'wip/a#9216'
const ALL_HELD = 'wip/a#9216 wip/b wip/c'
const SHAS: Readonly<Record<string, string>> = { 'wip/a': 'a1', 'wip/b': 'b1', 'wip/c': 'c1' }

// `wip/a` is taken in by the open #9216; `wip/gone` was taken in by the closed #9100.
const TAKERS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
	open: { 'wip/a': '9216' },
	closed: { 'wip/gone': '9100' },
}

function ports(landed: ReadonlyArray<string> = []): HeldPorts {
	return {
		resolve: async (reference) => SHAS[reference],
		is_landed: async (sha) => landed.includes(sha),
		taker_of: async (branch, state) => TAKERS[state]?.[branch],
		note: vi.fn(),
	}
}

describe('run_handoff_held_wip.environment_of', () => {
	it('hands down every unlanded named branch with its taker on a new line', async () => {
		const result = await run_handoff_held_wip.environment_of(
			{ line: NEW_LINE, held: NAMED },
			ports(),
		)

		expect(result).toStrictEqual({ environment: { [KEY]: ALL_HELD } })
	})

	it('reads only the named branches and skips the landed ones', async () => {
		const fake = { ...ports(['c1']), resolve: vi.fn(ports().resolve) }
		const handoff = { line: NEW_LINE, held: ['wip/a', 'wip/c'] }
		const result = await run_handoff_held_wip.environment_of(handoff, fake)

		expect(result).toStrictEqual({ environment: { [KEY]: A_HELD } })
		expect(fake.resolve.mock.calls.map(([reference]) => reference)).toStrictEqual([
			'wip/a',
			'wip/c',
		])
	})

	it('hands down nothing once every named branch has landed', async () => {
		const handoff = { line: NEW_LINE, held: NAMED }
		const result = await run_handoff_held_wip.environment_of(handoff, ports(['a1', 'b1', 'c1']))

		expect(result).toStrictEqual({ environment: {} })
	})

	it('reads nothing without --held', async () => {
		const fake = { ...ports(), resolve: vi.fn(ports().resolve) }
		const result = await run_handoff_held_wip.environment_of({ line: NEW_LINE, held: [] }, fake)

		expect(result).toStrictEqual({ environment: {} })
		expect(fake.resolve).not.toHaveBeenCalled()
	})
})

describe('run_handoff_held_wip.environment_of deleted branches', () => {
	it('drops a branch no ref carries that a closed Issue took in, with a note', async () => {
		const fake = { ...ports(), resolve: vi.fn(ports().resolve), note: vi.fn() }
		const handoff = { line: NEW_LINE, held: ['wip/a', 'wip/gone'] }
		const result = await run_handoff_held_wip.environment_of(handoff, fake)

		expect(result).toStrictEqual({ environment: { [KEY]: A_HELD } })
		expect(fake.resolve).toHaveBeenCalledWith('origin/wip/gone')
		expect(fake.note.mock.calls).toStrictEqual([
			['--held: dropped wip/gone: it landed with #9100 and was cleaned up after merge'],
		])
	})

	it('reads a branch deleted locally from its origin ref', async () => {
		const origin_only: Readonly<Record<string, string>> = {
			'wip/a': 'a1',
			'origin/wip/b': 'b1',
			'wip/c': 'c1',
		}
		const fake = { ...ports(), resolve: async (reference: string) => origin_only[reference] }
		const result = await run_handoff_held_wip.environment_of({ line: NEW_LINE, held: NAMED }, fake)

		expect(result).toStrictEqual({ environment: { [KEY]: ALL_HELD } })
		expect(fake.note).not.toHaveBeenCalled()
	})
})

describe('run_handoff_held_wip.environment_of missing branches', () => {
	it('refuses a branch no ref carries and no closed Issue took in', async () => {
		const fake = { ...ports(), note: vi.fn() }
		const handoff = { line: NEW_LINE, held: ['wip/a', 'wip/typo'] }
		const result = await run_handoff_held_wip.environment_of(handoff, fake)

		expect(result).toStrictEqual({
			problem:
				'--held: wip/typo: no branch carries it and no closed Issue took it in (likely misspelled)',
		})
		expect(fake.note).not.toHaveBeenCalled()
	})

	it('refuses a branch no ref carries whose only taker is still open', async () => {
		const fake = { ...ports(), resolve: async (): Promise<string | undefined> => undefined }
		const result = await run_handoff_held_wip.environment_of(
			{ line: NEW_LINE, held: ['wip/a'] },
			fake,
		)

		expect(result).toStrictEqual({
			problem:
				'--held: wip/a: no branch carries it and no closed Issue took it in (likely misspelled)',
		})
	})
})

describe('run_handoff_held_wip.environment_of live closed taker', () => {
	it('reads the closed Issues most recently updated first for a deleted branch', async () => {
		vi.spyOn(git_spawn, 'read').mockRejectedValue(new Error('unknown revision'))
		const list = vi.spyOn(git_gh_issue_list, 'issue_list').mockResolvedValue({
			json: JSON.stringify([
				{ number: 9100, body: `- 取り込むブランチ: wip/gone @ ${'c'.repeat(40)}` },
			]),
			is_capped: false,
		})
		const result = await run_handoff_held_wip.environment_of({ line: NEW_LINE, held: ['wip/gone'] })

		expect(result).toStrictEqual({ environment: {} })
		expect(list).toHaveBeenCalledWith(
			expect.objectContaining({ body_term: 'wip/gone', state: 'closed', sort: 'updated' }),
		)
	})
})

describe('run_handoff_held_wip.environment_of refusals', () => {
	it('refuses --held on a line naming an Issue', async () => {
		const fake = { ...ports(), resolve: vi.fn(ports().resolve) }
		const handoff = { line: 'fullrun #42', held: NAMED }
		const result = await run_handoff_held_wip.environment_of(handoff, fake)

		expect(result).toStrictEqual({ problem: '--held needs `new` on the line' })
		expect(fake.resolve).not.toHaveBeenCalled()
	})

	it('refuses when the Issues taking a branch in cannot be read', async () => {
		const fake = {
			...ports(),
			taker_of: async (): Promise<string | undefined> => {
				throw new Error('rate limited')
			},
		}
		const result = await run_handoff_held_wip.environment_of({ line: NEW_LINE, held: NAMED }, fake)

		expect(result).toStrictEqual({
			problem: '--held: could not read the Issues taking it in: rate limited',
		})
	})
})

describe('run_handoff_held_wip.environment_of live ports', () => {
	const SHA_A = 'a'.repeat(40)
	const SHA_B = 'b'.repeat(40)

	function taken_by(branch: string): string {
		if (branch !== 'wip/a') return '[]'

		return JSON.stringify([
			{ number: 7, body: 'mentions wip/a in passing' },
			{ number: 9216, body: `- 取り込むブランチ: wip/a @ ${SHA_A}` },
		])
	}

	it('resolves the named branches, reads origin/main ancestry and adopt rows', async () => {
		const read = vi
			.spyOn(git_spawn, 'read')
			.mockImplementation(async (argv) =>
				argv.some((token) => token.startsWith('wip/a')) ? SHA_A : SHA_B,
			)
		const ancestor = vi.spyOn(git_ancestor, 'is_ancestor').mockResolvedValue(false)

		vi.spyOn(git_gh_issue_list, 'issue_list').mockImplementation(async (options) => ({
			json: taken_by(options.body_term ?? ''),
			is_capped: false,
		}))

		const handoff = { line: NEW_LINE, held: ['wip/a', 'wip/b'] }
		const result = await run_handoff_held_wip.environment_of(handoff)

		expect(result).toStrictEqual({ environment: { [KEY]: 'wip/a#9216 wip/b' } })
		expect(read.mock.calls[0]?.[0]).toContain('rev-parse')
		expect(ancestor).toHaveBeenCalledWith(SHA_A, 'origin/main')
	})
})

describe('run_handoff_held_wip.environment_of live issue listing failure', () => {
	it('reports a failed issue listing instead of reading it as no taker', async () => {
		vi.spyOn(git_spawn, 'read').mockResolvedValue('a'.repeat(40))
		vi.spyOn(git_ancestor, 'is_ancestor').mockResolvedValue(false)
		vi.spyOn(git_gh_issue_list, 'issue_list').mockResolvedValue({
			json: undefined,
			error: 'gh: HTTP 502',
			is_capped: false,
		})

		const result = await run_handoff_held_wip.environment_of({ line: NEW_LINE, held: ['wip/a'] })

		expect(result).toStrictEqual({
			problem: '--held: could not read the Issues taking it in: gh: HTTP 502',
		})
	})
})
