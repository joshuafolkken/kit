import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { git_fixture_workspace, type FixtureWorkspace } from '#scripts/git/git-fixture-workspace'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { release_history } from './release-history'

// A fresh add-on repository's first `josh release`: the version came with the root commit, which has
// no parent to compare against, and later package.json commits never moved it. Real git pins that the
// root is still found as the base.

const VERSION = '0.1.0'
const NEXT_VERSION = '0.2.0'
const MANIFEST = 'package.json'
const SIDE_BRANCH = 'feature'
const SCOPED_NAME = '@scope/josh-theme-fixture'

const fixture: FixtureWorkspace = {
	workspace: '',
	previous_cwd: process.cwd(),
	restore_environment: undefined,
}

async function commit_manifest(fields: Record<string, string>, message: string): Promise<void> {
	const { git } = git_fixture_workspace

	await writeFile(path.join(fixture.workspace, MANIFEST), JSON.stringify(fields))
	await git(fixture.workspace, ['add', MANIFEST])
	await git(fixture.workspace, ['commit', '-qm', message])
}

async function merge_side_branch(): Promise<void> {
	const { git } = git_fixture_workspace

	await git(fixture.workspace, ['checkout', '-qb', SIDE_BRANCH])
	await writeFile(path.join(fixture.workspace, 'notes.txt'), 'side\n')
	await git(fixture.workspace, ['add', 'notes.txt'])
	await git(fixture.workspace, ['commit', '-qm', 'side work'])
	await git(fixture.workspace, ['checkout', '-q', 'main'])
	await git(fixture.workspace, ['merge', '-q', '--no-ff', '-m', 'Merge feature', SIDE_BRANCH])
}

async function arrange_fresh_repository(): Promise<string> {
	const { git } = git_fixture_workspace

	await git(fixture.workspace, ['init', '-q', git_fixture_workspace.MAIN_BRANCH])
	await commit_manifest({ name: 'josh-theme-fixture', version: VERSION }, 'Initial commit')
	const root = await git(fixture.workspace, ['rev-parse', 'HEAD'])

	await commit_manifest({ name: SCOPED_NAME, version: VERSION }, 'Scope the name')
	await commit_manifest({ name: SCOPED_NAME, version: VERSION, type: 'module' }, 'Deps')
	await merge_side_branch()
	process.chdir(fixture.workspace)

	return root
}

beforeEach(() => {
	Object.assign(fixture, git_fixture_workspace.open_workspace('josh-release-history-'))
})

afterEach(async () => {
	await git_fixture_workspace.close_workspace(fixture)
})

describe('release_history.read_release_plan — a fresh repository in real git', () => {
	it('takes the root commit that introduced the version as the base', async () => {
		const root = await arrange_fresh_repository()
		const plan = await release_history.read_release_plan(VERSION)

		expect(plan).toStrictEqual(
			expect.objectContaining({ base: root, pending: 1, next_version: NEXT_VERSION }),
		)
	})
})
