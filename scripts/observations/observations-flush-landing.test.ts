import { git_gh_command } from '#scripts/gh/git-gh-command'
import type { OpenPull } from '#scripts/gh/git-gh-pr-auto-merge'
import { git_pr_checks } from '#scripts/gh/git-pr-checks'
import { git_command } from '#scripts/git/git-command'
import { main_sync } from '#scripts/git/main-sync'
import { error_text } from '#scripts/lib/error-message'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { observation_ledger_archive } from './observation-ledger-archive'
import { observations_flush } from './observations-flush'
import {
	DEFAULT_BRANCH,
	FLUSH_BRANCH,
	MODIFIED_LEDGER,
	MORNING_INSTANT,
} from './observations-flush-fixture'
import { observations_flush_landing } from './observations-flush-landing'
import { observations_flush_transaction } from './observations-flush-transaction'

// Requesting auto-merge before waiting gives a flush PR a landing path even when the wait ends
// early. The mocked git/GitHub harness also pins discovery of an open earlier flush
// (joshuafolkken/kit#2497).
vi.mock('#scripts/git/git-command', () => ({
	git_command: {
		add_path: vi.fn(),
		branch: vi.fn(),
		checkout: vi.fn(),
		checkout_b: vi.fn(),
		commit: vi.fn(),
		commit_count_beyond: vi.fn(),
		fast_forward_local: vi.fn(),
		fetch_branch: vi.fn(),
		get_default_branch: vi.fn(),
		head_commit: vi.fn(),
		push: vi.fn(),
		status: vi.fn(),
	},
}))
vi.mock('#scripts/gh/git-gh-command', () => ({
	git_gh_command: {
		pr_create: vi.fn(),
		pr_enable_auto_merge: vi.fn(),
		pr_list_open_with_head_prefix: vi.fn(),
		pr_merge: vi.fn(),
	},
}))
vi.mock('#scripts/gh/git-pr-checks', () => ({
	git_pr_checks: {
		read_merge_progress: vi.fn(),
		wait_for_pr_merged: vi.fn(),
		wait_for_pr_success: vi.fn(),
	},
}))
vi.mock('#scripts/git/main-sync', () => ({ main_sync: { run: vi.fn() } }))
// The ledger preparation reads real files; unmocked from the repository root it would make these
// tests depend on this checkout's own ledger lines (joshuafolkken/kit#4069).
vi.mock('./observation-ledger-prepare', () => ({
	observation_ledger_prepare: { prepare: vi.fn(async () => []) },
}))
// The archive reads GitHub and moves the ledger's files (joshuafolkken/kit#7336).
vi.mock('./observation-ledger-archive', () => ({
	observation_ledger_archive: { archive: vi.fn(async () => 0) },
}))
const { FLUSH_PREFIX } = vi.hoisted(() => ({ FLUSH_PREFIX: 'observations/' }))

vi.mock('./observations-flush-transaction', () => ({
	observations_flush_transaction: {
		BRANCH_PREFIX: FLUSH_PREFIX,
		pending: vi.fn(),
		run: vi.fn(),
	},
}))

const NO_COMMITS = 0
const ARCHIVED_FILES = 3
const PUSHED_SHA = 'c0ffee1'
const SUCCESS_EXIT_CODE = 0
const WAIT_INTERRUPTED = 'the wait was interrupted'
const GRAPHQL_FORBIDDEN = 'gh: Resource not accessible by integration (HTTP 403)'
const LANDING_PULL: OpenPull = {
	number: 2479,
	head_ref: 'observations/2026-09-23-160000',
	has_auto_merge: true,
}
const STUCK_PULL: OpenPull = {
	number: 2469,
	head_ref: 'observations/2026-09-23-153650',
	has_auto_merge: false,
}
const FLUSH_PULL: OpenPull = { number: 7647, head_ref: FLUSH_BRANCH, has_auto_merge: true }

function stub_git_on_default_branch(): void {
	vi.mocked(git_command.status).mockResolvedValue(MODIFIED_LEDGER)
	vi.mocked(git_command.branch).mockResolvedValue(DEFAULT_BRANCH)
	vi.mocked(git_command.get_default_branch).mockResolvedValue(DEFAULT_BRANCH)
	vi.mocked(git_command.fetch_branch).mockResolvedValue('')
	vi.mocked(git_command.commit_count_beyond).mockResolvedValue(NO_COMMITS)
	vi.mocked(git_command.checkout_b).mockResolvedValue('')
	vi.mocked(git_command.head_commit).mockResolvedValue(PUSHED_SHA)
}

function on_default_branch(): void {
	stub_git_on_default_branch()
	vi.mocked(observations_flush_transaction.pending).mockResolvedValue(false)
	vi.mocked(observations_flush_transaction.run).mockImplementation(async (_root, branch, steps) => {
		await steps.publish(branch, await steps.prepare())

		return branch
	})
	vi.mocked(git_gh_command.pr_list_open_with_head_prefix).mockResolvedValue([])
	vi.mocked(git_pr_checks.wait_for_pr_merged).mockResolvedValue('merged')
	vi.mocked(git_pr_checks.read_merge_progress).mockResolvedValue('waiting')
	vi.mocked(main_sync.run).mockResolvedValue(SUCCESS_EXIT_CODE)
}

async function flush_message(): Promise<string> {
	try {
		return await observations_flush.flush(new Date(MORNING_INSTANT))
	} catch (error) {
		return error_text.message_of(error)
	}
}

function first_call_order(command: (...args: Array<never>) => unknown): number {
	return vi.mocked(command).mock.invocationCallOrder[0] ?? NaN
}

describe('observations_flush — auto-merge', () => {
	beforeEach(() => {
		on_default_branch()
	})

	// #4036: bound to the commit this flush pushed, so a later push to the branch is not what lands.
	it('requests auto-merge on the flush branch, bound to the pushed head, before it starts waiting', async () => {
		await flush_message()

		expect(git_gh_command.pr_enable_auto_merge).toHaveBeenCalledWith(FLUSH_BRANCH, PUSHED_SHA)
		expect(first_call_order(git_gh_command.pr_enable_auto_merge)).toBeLessThan(
			first_call_order(git_pr_checks.wait_for_pr_merged),
		)
	})

	it('has already requested auto-merge when the wait is interrupted, so GitHub still lands it', async () => {
		vi.mocked(git_pr_checks.wait_for_pr_merged).mockRejectedValue(new Error(WAIT_INTERRUPTED))

		const message = await flush_message()

		expect(git_gh_command.pr_enable_auto_merge).toHaveBeenCalledWith(FLUSH_BRANCH, PUSHED_SHA)
		expect(message).toContain(WAIT_INTERRUPTED)
		expect(observations_flush_transaction.run).toHaveBeenCalledWith(
			process.cwd(),
			FLUSH_BRANCH,
			expect.any(Object),
		)
	})
})

describe('observations_flush — an auto-merge that does not land', () => {
	beforeEach(() => {
		on_default_branch()
	})

	it('reports a merge wait that ran out rather than claiming the merge', async () => {
		vi.mocked(git_pr_checks.wait_for_pr_merged).mockResolvedValue('waiting')

		const message = await flush_message()

		expect(message).toContain(observations_flush_landing.MERGE_TIMEOUT_REASON)
		expect(main_sync.run).not.toHaveBeenCalled()
	})

	it('reports a pull request the checks failed rather than claiming the merge', async () => {
		vi.mocked(git_pr_checks.wait_for_pr_merged).mockResolvedValue('failed')

		const message = await flush_message()

		expect(message).toContain(observations_flush_landing.MERGE_FAILED_REASON)
		expect(main_sync.run).not.toHaveBeenCalled()
	})

	it('falls back to waiting on the checks and merging itself when auto-merge is refused', async () => {
		vi.mocked(git_gh_command.pr_enable_auto_merge).mockRejectedValue(new Error(GRAPHQL_FORBIDDEN))
		vi.spyOn(console, 'warn').mockReturnValue(undefined)

		vi.mocked(git_pr_checks.wait_for_pr_success).mockResolvedValue({
			rollup: [],
			merge_state_status: 'CLEAN',
			review_decision: undefined,
			head_sha: PUSHED_SHA,
		})

		const message = await flush_message()

		expect(git_pr_checks.wait_for_pr_success).toHaveBeenCalledWith(FLUSH_BRANCH)
		expect(git_gh_command.pr_merge).toHaveBeenCalledWith(FLUSH_BRANCH, PUSHED_SHA)
		expect(git_pr_checks.wait_for_pr_merged).not.toHaveBeenCalled()
		expect(message).toBe(observations_flush.merged_message(FLUSH_BRANCH))
	})
})

// joshuafolkken/kit#9819: the reason reaches a person's warning, which must say which pull request.
describe('observations_flush — the pull request a landing that did not happen names', () => {
	beforeEach(() => {
		on_default_branch()
		vi.mocked(git_gh_command.pr_enable_auto_merge).mockResolvedValue(undefined)
	})

	it('names the pull request a failed landing left open', async () => {
		vi.mocked(git_pr_checks.wait_for_pr_merged).mockResolvedValue('failed')
		vi.mocked(git_gh_command.pr_list_open_with_head_prefix)
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([{ ...STUCK_PULL, head_ref: `${FLUSH_BRANCH}-later` }, FLUSH_PULL])

		const message = await flush_message()

		expect(message).toBe(
			`${observations_flush_landing.MERGE_FAILED_REASON}: #${String(FLUSH_PULL.number)} (\`${FLUSH_BRANCH}\`)`,
		)
	})

	it('names the branch when the pull request cannot be read', async () => {
		vi.mocked(git_pr_checks.wait_for_pr_merged).mockResolvedValue('waiting')
		vi.mocked(git_gh_command.pr_list_open_with_head_prefix)
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([])
			.mockRejectedValueOnce(new Error(GRAPHQL_FORBIDDEN))

		const message = await flush_message()

		expect(message).toBe(`${observations_flush_landing.MERGE_TIMEOUT_REASON}: \`${FLUSH_BRANCH}\``)
	})
})

describe('observations_flush — an earlier flush pull request still open', () => {
	beforeEach(() => {
		on_default_branch()
	})

	it('refuses by name when one will never land by itself, before cutting a branch', async () => {
		vi.mocked(git_gh_command.pr_list_open_with_head_prefix).mockResolvedValue([
			LANDING_PULL,
			STUCK_PULL,
		])

		const message = await flush_message()

		expect(message).toBe(observations_flush_landing.stuck_flush_message([STUCK_PULL]))
		expect(message).toContain('#2469')
		expect(message).toContain(STUCK_PULL.head_ref)
		expect(git_command.checkout_b).not.toHaveBeenCalled()
	})

	it('defers to one that is still landing with auto-merge, leaving the lines in the tree', async () => {
		vi.mocked(git_gh_command.pr_list_open_with_head_prefix).mockResolvedValue([LANDING_PULL])

		const message = await flush_message()

		expect(message).toBe(observations_flush_landing.landing_flush_message([LANDING_PULL]))
		expect(git_command.checkout_b).not.toHaveBeenCalled()
	})

	it('looks only at flush branches', async () => {
		await flush_message()

		expect(git_gh_command.pr_list_open_with_head_prefix).toHaveBeenCalledWith(FLUSH_PREFIX)
	})
})

describe('observations_flush — the merge progress of an earlier auto-merge flush', () => {
	beforeEach(() => {
		on_default_branch()
	})

	it('defers rather than refusing when one merged between the listing and its read', async () => {
		vi.mocked(git_gh_command.pr_list_open_with_head_prefix).mockResolvedValue([LANDING_PULL])
		vi.mocked(git_pr_checks.read_merge_progress).mockResolvedValue('merged')

		const message = await flush_message()

		expect(message).toBe(observations_flush_landing.landing_flush_message([LANDING_PULL]))
		expect(git_command.checkout_b).not.toHaveBeenCalled()
	})

	it('refuses by name when auto-merge is on but its checks failed, so it will never fire', async () => {
		vi.mocked(git_gh_command.pr_list_open_with_head_prefix).mockResolvedValue([LANDING_PULL])
		vi.mocked(git_pr_checks.read_merge_progress).mockResolvedValue('failed')

		const message = await flush_message()

		expect(message).toBe(observations_flush_landing.stuck_flush_message([LANDING_PULL]))
		expect(git_pr_checks.read_merge_progress).toHaveBeenCalledWith(LANDING_PULL.head_ref)
		expect(git_command.checkout_b).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#9821: a resumed flush is recut unless its pull request merged or may still land.
describe('observations_flush_landing.needs_recut', () => {
	beforeEach(() => {
		on_default_branch()
	})

	it.each([
		['merged', false],
		['failed', true],
	] as const)('answers %s merge progress with %s', async (progress, expected) => {
		vi.mocked(git_pr_checks.read_merge_progress).mockResolvedValue(progress)
		await expect(observations_flush_landing.needs_recut(FLUSH_BRANCH)).resolves.toBe(expected)
	})

	it('keeps a waiting flush whose own pull request is open', async () => {
		vi.mocked(git_gh_command.pr_list_open_with_head_prefix).mockResolvedValue([FLUSH_PULL])
		await expect(observations_flush_landing.needs_recut(FLUSH_BRANCH)).resolves.toBe(false)
	})

	it('cuts again a waiting flush with no pull request open on its exact branch', async () => {
		vi.mocked(git_gh_command.pr_list_open_with_head_prefix).mockResolvedValue([
			{ ...FLUSH_PULL, head_ref: `${FLUSH_BRANCH}-later` },
		])
		await expect(observations_flush_landing.needs_recut(FLUSH_BRANCH)).resolves.toBe(true)
	})
})

// joshuafolkken/kit#7336: the closed issues' files are archived, and the pull request says it moved
// them.
describe('observations_flush — the archive', () => {
	beforeEach(() => {
		on_default_branch()
	})

	it('archives and opens the pull request with the moving wording', async () => {
		vi.mocked(observation_ledger_archive.archive).mockResolvedValueOnce(ARCHIVED_FILES)

		await flush_message()

		expect(observation_ledger_archive.archive).toHaveBeenCalledOnce()
		expect(git_gh_command.pr_create).toHaveBeenCalledWith(
			observations_flush.COMMIT_MESSAGE,
			observations_flush.pull_request_body(ARCHIVED_FILES),
			'ignore-for-release',
		)
	})
})
