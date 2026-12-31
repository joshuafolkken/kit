import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { git_fixture_workspace, type FixtureWorkspace } from '#scripts/git/git-fixture-workspace'
import { git_stash } from '#scripts/git/stash/git-stash'
import { stash_push_cli } from '#scripts/git/stash/stash-push-cli'
import { josh_command, type JoshResult } from '#scripts/josh/josh-run'
import { run_startup_store } from '#scripts/run/startup/run-startup-store'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_prime_cli } from './run-prime-cli'

// Real git in a throwaway repository: what is asserted is the working tree a failed update leaves.

const TIMEOUT_MS = 30_000
const MANIFEST = 'package.json'
const BASE = 'base\n'
const REWRITTEN = 'rewritten\n'
const FAILED = 1

const fixture: FixtureWorkspace = {
	workspace: '',
	previous_cwd: process.cwd(),
	restore_environment: undefined,
}

function manifest(): string {
	return path.join(fixture.workspace, MANIFEST)
}

async function git(...argv: ReadonlyArray<string>): Promise<string> {
	return await git_fixture_workspace.git(fixture.workspace, [...argv])
}

// The update rewrites the manifest and then fails; the push is the real one, on the fixture.
async function fake_josh(argv: ReadonlyArray<string>): Promise<JoshResult> {
	const [command, message = ''] = argv

	if (command === 'latest:if-required') {
		writeFileSync(manifest(), REWRITTEN)

		return { code: FAILED, out: 'required' }
	}

	if (command !== 'stash:push') return { code: 0, out: '' }

	return { code: 0, out: await stash_push_cli.set_aside({ message, dir: fixture.workspace }) }
}

async function commit_base(): Promise<void> {
	Object.assign(fixture, git_fixture_workspace.open_workspace('run-prime-'))
	await git('init', git_fixture_workspace.MAIN_BRANCH)
	writeFileSync(manifest(), BASE)
	await git('add', '.')
	await git('commit', '-m', 'base')
}

beforeEach(async () => {
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
	vi.spyOn(run_startup_store, 'record').mockResolvedValue(undefined)
	await commit_base()
	const { has_stashable_changes } = git_stash

	vi.spyOn(git_stash, 'has_stashable_changes').mockImplementation(
		async () => await has_stashable_changes(fixture.workspace),
	)
	vi.spyOn(josh_command, 'josh_run').mockImplementation(fake_josh)
})

afterEach(async () => {
	vi.restoreAllMocks()
	await git_fixture_workspace.close_workspace(fixture)
})

describe('run_prime_cli.run — the working tree', () => {
	it(
		'is clean after a failed update, whose rewrite no lane message matches',
		async () => {
			expect(await run_prime_cli.run([])).toBe(FAILED)
			expect(await git('status', '--porcelain')).toBe('')

			const entries = await git_stash.list(fixture.workspace)

			expect(entries).toHaveLength(1)
			expect(git_stash.select(entries, run_prime_cli.STASH_MESSAGE)).toStrictEqual(
				git_stash.select([], run_prime_cli.STASH_MESSAGE),
			)
		},
		TIMEOUT_MS,
	)

	it(
		"keeps a person's edits in place and stashes nothing",
		async () => {
			const edited = 'edited by a person\n'

			writeFileSync(manifest(), edited)

			expect(await run_prime_cli.run([])).toBe(FAILED)
			expect(readFileSync(manifest(), 'utf8')).toBe(edited)
			expect(await git('stash', 'list')).toBe('')
			expect(josh_command.josh_run).not.toHaveBeenCalled()
		},
		TIMEOUT_MS,
	)
})
