import { beforeEach, describe, expect, it, vi } from 'vitest'

const { order } = vi.hoisted(() => ({ order: new Array<string>() }))

vi.mock('#scripts/run/carry/run-carry', () => ({
	run_carry: {
		repository_directory: vi.fn(async () => '/repo/.git'),
		carry_path: vi.fn(() => '/repo/.git/carry'),
		read_carry: vi.fn(() => ({ kind: 'carried' })),
	},
}))
vi.mock('#scripts/issue/issue-state-cli')
vi.mock('#scripts/gh/git-gh-issue-read', () => ({
	git_gh_issue_read: { issue_list_comments: vi.fn(async () => '[]') },
}))
vi.mock('#scripts/issue/issue-read', () => ({
	issue_read: { parse_comments: vi.fn(), trusted_bodies: vi.fn() },
}))
vi.mock('#scripts/epic/epic-blocked-by', () => ({
	epic_blocked_by: { listing_epics: vi.fn(), record: vi.fn() },
}))
vi.mock('#scripts/epic/epic-decide', () => ({
	epic_decide: {
		decide: vi.fn(async () => {
			order.push('decide')

			return 0
		}),
	},
}))
vi.mock('#scripts/issue/prepared-prerequisite', () => ({
	prepared_prerequisite: {
		refusal: async () => undefined,
		publish: async () => 'n',
		NOT_PREPARED: 'n',
	},
}))
vi.mock('#scripts/run/park/run-park', () => ({
	run_park: {
		clear: vi.fn(() => {
			order.push('clear')
		}),
	},
}))
vi.mock('#scripts/josh/josh-run', () => ({
	josh_command: {
		josh_run: vi.fn(async (argv: ReadonlyArray<string>) => {
			order.push(`run:add ${argv[1] ?? ''}`)

			return await { code: 0 }
		}),
	},
}))

const { issue_read } = await import('#scripts/issue/issue-read')
const { epic_blocked_by } = await import('#scripts/epic/epic-blocked-by')
const { backlog_triage_cli } = await import('./backlog-triage-cli')

const DIRECTORY = '/repo'
const EPIC = 6672
const REASON = 'the parent takes both recommendations'
const OPTIONS = [
	'### 選択肢',
	'1. Keep the lane',
	'   - 層: A',
	'   - 必要な権限: なし',
	'2. Rotate the token',
	'   - 層: C',
	'   - 必要な権限: 信頼設定',
].join('\n')
const PARK = `## Which lane?\n\n${OPTIONS}\n\n### 推奨\n1 cheaper\n`
const FLAG = '--adopt-all'
const TWO_PAIRS = '6670:1,6671:1'

async function adopt_all(pairs: string, reason = REASON): Promise<number> {
	const argv = [FLAG, pairs, ...(reason === '' ? [] : ['--reason', reason])]

	return await backlog_triage_cli.run(argv, DIRECTORY)
}

beforeEach(() => {
	order.length = 0
	vi.mocked(issue_read.parse_comments).mockResolvedValue([])
	vi.mocked(issue_read.trusted_bodies).mockReturnValue([PARK])
	vi.mocked(epic_blocked_by.listing_epics).mockResolvedValue([EPIC])
	vi.spyOn(console, 'info').mockReturnValue()
	vi.spyOn(console, 'error').mockReturnValue()
})

// joshuafolkken/kit#9485: one reply adopts several parks; any refused pair writes nothing.
describe('backlog:triage --adopt-all', () => {
	it('adopts every pair in the reply order (ac-9f180933)', async () => {
		await expect(adopt_all(TWO_PAIRS)).resolves.toBe(0)

		expect(order).toStrictEqual([
			'decide',
			'clear',
			'run:add 6670',
			'decide',
			'clear',
			'run:add 6671',
		])
	})

	it('refuses the whole reply when one option is tier C (ac-9f180933)', async () => {
		await expect(adopt_all('6670:1,6671:2')).resolves.toBe(1)

		expect(order).toStrictEqual([])
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining('nothing was adopted'))
	})

	it.each([
		['a malformed pair', '6670:1,6671', REASON],
		['an issue named twice', '6670:1,6670:1', REASON],
		['no reason', TWO_PAIRS, ''],
	])('refuses %s with the usage and writes nothing', async (_case, pairs, reason) => {
		await expect(adopt_all(pairs, reason)).resolves.toBe(1)

		expect(order).toStrictEqual([])
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining(FLAG))
	})
})
