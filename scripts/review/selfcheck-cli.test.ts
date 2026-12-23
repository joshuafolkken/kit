import { writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { change_base } from '#scripts/git/change-base'
import { git_command } from '#scripts/git/git-command'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { review_finding_ledger } from './review-finding-ledger'
import { review_interaction } from './review-interaction'
import { review_level_here } from './review-level-here'
import { review_record_store } from './review-record-store'
import { review_record_store_fixture } from './review-record-store-fixture'
import { selfcheck_cli } from './selfcheck-cli'
import { selfcheck_report, type Sections } from './selfcheck-report'

const USAGE_LINE =
	'Usage: josh review:selfcheck [--interaction-answered] [--dismiss <path>:<line>[:<word>]=<reason>]...'
const STALE_TARGET = 'README.md:1'
const STALE_SECTIONS: Sections = {
	stale: { text: `${STALE_TARGET} name repos (renamed to targets)`, exit_code: 1 },
	readers: { readers: [], omitted: 0, has_failed: false },
	interaction: [],
	commands: { lines: [], failed: 0 },
}
const REASON = 'names the local-repos check'
const NAMING_TEXT = 'the `local-repos` check\n'
const WIP_BRANCH = 'wip/x'
const ANSWERED = '--interaction-answered'
const VERDICT_NOTE = '`wip:verdict` still needs the attested interaction review'
const DISMISS = '--dismiss'
const DUE = ['scripts/run/ship/x.ts']
const ISSUE = 5832
const make_directory = temporary_directory('suite')
const TEST_DIRECTORY = make_directory('selfcheck-record-')

// The fixture changes read as level `low`; a case about level `low` says so itself.
beforeEach(() => {
	vi.spyOn(review_level_here, 'is_low').mockResolvedValue(false)
})

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllEnvs()
})

// A checkout on the issue's branch that keeps the ledger, whose review store holds only round 1's
// `/code-review` line.
async function code_round_only(name: string): Promise<string> {
	const root = review_record_store_fixture.kept_root(path.join(TEST_DIRECTORY, name))
	const line = review_finding_ledger.zero_round_line('2026-11-02', ISSUE)

	await review_record_store.append(ISSUE, [line])
	vi.spyOn(git_command, 'branch').mockResolvedValue(`${String(ISSUE)}-lane`)
	vi.spyOn(console, 'info').mockReturnValue(undefined)

	return root
}

async function slots_of(root: string): Promise<ReadonlyArray<string>> {
	return review_interaction.round_one_slots(await review_interaction.status_of(ISSUE, DUE, root))
}

describe('selfcheck_cli.run', () => {
	it('refuses an argument with the usage line and exit 2, before reading git', async () => {
		const error = vi.spyOn(console, 'error').mockReturnValue(undefined)

		expect(await selfcheck_cli.run(['--all'])).toBe(selfcheck_report.FAILED_EXIT)
		expect(error).toHaveBeenCalledWith(USAGE_LINE)
	})

	it('refuses another argument beside --interaction-answered', async () => {
		const error = vi.spyOn(console, 'error').mockReturnValue(undefined)

		expect(await selfcheck_cli.run([ANSWERED, '--all'])).toBe(selfcheck_report.FAILED_EXIT)
		expect(error).toHaveBeenCalledWith(USAGE_LINE)
	})

	it('passes a level-`low` change with no self-check, saying none is due', async () => {
		const info = vi.spyOn(console, 'info').mockReturnValue(undefined)

		vi.spyOn(change_base, 'resolved').mockResolvedValue('0123456789abcdef')
		vi.spyOn(review_level_here, 'is_low').mockResolvedValue(true)

		expect(await selfcheck_cli.run([])).toBe(0)
		expect(info).toHaveBeenCalledWith('review:selfcheck: low: no review — no self-check is due')
	})

	it.each(['--help', '-h'])(
		'prints the usage and succeeds for %s, before reading git',
		async (flag) => {
			const info = vi.spyOn(console, 'info').mockReturnValue(undefined)
			const resolved = vi.spyOn(change_base, 'resolved')

			expect(await selfcheck_cli.run([flag])).toBe(0)
			expect(info).toHaveBeenCalledWith(USAGE_LINE)
			expect(resolved).not.toHaveBeenCalled()
		},
	)
})

// joshuafolkken/kit#5832: a passing, due self-check run with `--interaction-answered` records the
// interaction round, so round 1 opens the code slot alone and no separate interaction reviewer runs.
describe('selfcheck_cli.record_answer', () => {
	it('records the answers on a passing due change, so round 1 owes no interaction reviewer', async () => {
		const root = await code_round_only('answered')

		await selfcheck_cli.record_answer(DUE, 0)

		expect(await review_interaction.status_of(ISSUE, DUE, root)).toBe('ok')
		expect(await slots_of(root)).toEqual(['code'])
		expect(console.info).not.toHaveBeenCalledWith(expect.stringContaining(VERDICT_NOTE))
	})

	it('records nothing on a failed self-check, so the interaction reviewer still runs', async () => {
		const root = await code_round_only('failed')

		await selfcheck_cli.record_answer(DUE, 1)

		expect(await review_interaction.status_of(ISSUE, DUE, root)).toBe('missing')
		expect(await slots_of(root)).toEqual(['code', 'interaction'])
	})

	it('records nothing when no interaction review is due', async () => {
		const root = await code_round_only('not-due')

		await selfcheck_cli.record_answer([], 0)

		expect(await review_interaction.status_of(ISSUE, DUE, root)).toBe('missing')
	})

	it('records the answer under the branch name when the branch names no issue', async () => {
		const root = await code_round_only('wip-answered')

		vi.mocked(git_command.branch).mockResolvedValue(WIP_BRANCH)
		await selfcheck_cli.record_answer(DUE, 0)

		expect(await readFile(review_record_store.file_path(WIP_BRANCH), 'utf8')).toContain(WIP_BRANCH)
		expect(await review_interaction.status_of(ISSUE, DUE, root)).toBe('missing')
		expect(console.info).toHaveBeenCalledWith(expect.stringContaining(VERDICT_NOTE))
	})

	it('records nothing on a detached HEAD, which every detached work tree shares', async () => {
		await code_round_only('detached')
		const error = vi.spyOn(console, 'error').mockReturnValue(undefined)

		vi.mocked(git_command.branch).mockResolvedValue('HEAD')
		await selfcheck_cli.record_answer(DUE, 0)

		expect(error).toHaveBeenCalledWith(expect.stringContaining('detached HEAD'))
	})
})

describe('selfcheck_cli.run reading --dismiss', () => {
	it.each([
		['a blank reason', [DISMISS, `${STALE_TARGET}=  `]],
		['a missing value', [DISMISS]],
		['a repeated --interaction-answered', [ANSWERED, ANSWERED]],
	])('refuses %s with the usage line and exit 2', async (_name, argv) => {
		const error = vi.spyOn(console, 'error').mockReturnValue(undefined)

		expect(await selfcheck_cli.run(argv)).toBe(selfcheck_report.FAILED_EXIT)
		expect(error).toHaveBeenCalledWith(USAGE_LINE)
	})
})

// joshuafolkken/kit#9993: `--dismiss` takes a false-positive q2 line out of the verdict and records it.
describe('selfcheck_cli.finish', () => {
	it('passes once its only stale line is dismissed, recording the dismissal on the issue', async () => {
		const root = await code_round_only('dismissed')
		const dismissals = [{ target: STALE_TARGET, reason: REASON }]

		expect(
			await selfcheck_cli.finish(root, STALE_SECTIONS, { is_answered: false, dismissals }),
		).toBe(0)
		expect(await readFile(review_record_store.file_path(ISSUE), 'utf8')).toContain(
			`${STALE_TARGET} ${REASON}`,
		)
	})

	it('exits 1 while the stale line is not dismissed', async () => {
		const root = await code_round_only('standing')

		expect(
			await selfcheck_cli.finish(root, STALE_SECTIONS, { is_answered: false, dismissals: [] }),
		).toBe(1)
	})

	it('refuses with exit 2 a dismissal no stale line matches', async () => {
		const root = await code_round_only('unmatched')
		const error = vi.spyOn(console, 'error').mockReturnValue(undefined)
		const stray = 'docs/a.md:9'
		const dismissals = [{ target: stray, reason: REASON }]

		expect(
			await selfcheck_cli.finish(root, STALE_SECTIONS, { is_answered: false, dismissals }),
		).toBe(selfcheck_report.FAILED_EXIT)
		expect(error).toHaveBeenCalledWith(expect.stringContaining(stray))
	})
})

async function dismissed_on_wip(name: string): Promise<string> {
	const root = await code_round_only(name)
	const dismissals = [{ target: STALE_TARGET, reason: REASON }]

	writeFileSync(path.join(root, 'README.md'), NAMING_TEXT)
	vi.mocked(git_command.branch).mockResolvedValue(WIP_BRANCH)
	await selfcheck_cli.finish(root, STALE_SECTIONS, { is_answered: false, dismissals })

	return root
}

// joshuafolkken/kit#10079: a `wip/` branch names no issue, so its own name keys the record.
describe('selfcheck_cli.finish off an issue branch', () => {
	const bare = { is_answered: false, dismissals: [] }

	it('passes a bare rerun on the dismissal recorded on the same branch', async () => {
		const root = await dismissed_on_wip('wip-rerun')

		expect(await selfcheck_cli.finish(root, STALE_SECTIONS, bare)).toBe(0)
	})

	it('exits 1 on a line that was not dismissed', async () => {
		const root = await dismissed_on_wip('wip-standing')
		const other = { ...STALE_SECTIONS.stale, text: 'README.md:2 name repos (renamed to targets)' }

		expect(await selfcheck_cli.finish(root, { ...STALE_SECTIONS, stale: other }, bare)).toBe(1)
	})

	it('records no dismissal on a detached HEAD, so the next run is still red', async () => {
		const root = await code_round_only('detached-dismissed')
		const dismissals = [{ target: STALE_TARGET, reason: REASON }]

		vi.spyOn(console, 'error').mockReturnValue(undefined)
		vi.mocked(git_command.branch).mockResolvedValue('HEAD')
		await selfcheck_cli.finish(root, STALE_SECTIONS, { is_answered: false, dismissals })

		expect(await selfcheck_cli.finish(root, STALE_SECTIONS, bare)).toBe(1)
	})

	it.each(['wip/y', 'wip-x'])('does not read the record from %s', async (branch) => {
		const root = await dismissed_on_wip(`wip-other-${branch.replace('/', '-')}`)

		vi.mocked(git_command.branch).mockResolvedValue(branch)

		expect(await selfcheck_cli.finish(root, STALE_SECTIONS, bare)).toBe(1)
	})
})

// The interaction review of kit#9993: `wip:finish` reruns a bare `review:selfcheck`.
describe('selfcheck_cli.finish on a bare rerun', () => {
	it('passes on the dismissal recorded while its file is unchanged', async () => {
		const root = await code_round_only('rerun')
		const dismissals = [{ target: STALE_TARGET, reason: REASON }]

		writeFileSync(path.join(root, 'README.md'), NAMING_TEXT)
		await selfcheck_cli.finish(root, STALE_SECTIONS, { is_answered: false, dismissals })

		expect(
			await selfcheck_cli.finish(root, STALE_SECTIONS, { is_answered: false, dismissals: [] }),
		).toBe(0)
	})

	it('exits 1 once the dismissed file changed', async () => {
		const root = await code_round_only('rerun-edited')
		const dismissals = [{ target: STALE_TARGET, reason: REASON }]

		await selfcheck_cli.finish(root, STALE_SECTIONS, { is_answered: false, dismissals })
		writeFileSync(path.join(root, 'README.md'), 'edited\n')

		expect(
			await selfcheck_cli.finish(root, STALE_SECTIONS, { is_answered: false, dismissals: [] }),
		).toBe(1)
	})
})

describe('selfcheck_cli.guarded', () => {
	it('answers a git call that throws with exit 2, never as 1 found or 0 pass', async () => {
		const error = vi.spyOn(console, 'error').mockReturnValue(undefined)

		vi.spyOn(change_base, 'resolved').mockRejectedValue(new Error('no repository'))

		expect(await selfcheck_cli.guarded([])).toBe(selfcheck_report.FAILED_EXIT)
		expect(error).toHaveBeenCalledWith('review:selfcheck: Error: no repository')
	})
})

describe('selfcheck_cli.child_environment', () => {
	it('drops the parent pnpm script context, so a probe resolves its own cwd', () => {
		const root = '/lane/root'

		vi.stubEnv('INIT_CWD', root)
		vi.stubEnv('npm_package_json', `${root}/package.json`)
		vi.stubEnv('PNPM_SCRIPT_SRC_DIR', root)
		vi.stubEnv('JOSH_SESSION_LANG', 'ja')

		const environment = selfcheck_cli.child_environment()

		expect(environment['INIT_CWD']).toBeUndefined()
		expect(environment['npm_package_json']).toBeUndefined()
		expect(environment['PNPM_SCRIPT_SRC_DIR']).toBeUndefined()
		expect(environment['JOSH_SESSION_LANG']).toBe('ja')
	})
})
