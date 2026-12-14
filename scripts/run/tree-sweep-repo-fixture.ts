import { realpathSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { git_fixture_workspace, type FixtureWorkspace } from '#scripts/git/git-fixture-workspace'

// The real repository `tree-sweep-cli.test.ts` and `tree-sweep-repo.test.ts` sweep: the sweep's safety
// is in what git does with the trees, so a mocked git would pin the arguments, not the outcome
// (joshuafolkken/kit#9367).
const { git, open_workspace, close_workspace, MAIN_BRANCH } = git_fixture_workspace
const SLOW_MS = 60_000
const WORKTREE = 'worktree'
const ORPHAN_BRANCH = 'worktree-agent-orphan'
const AGENTS = ['merged', 'wip', 'dirty', 'orphan', 'locked', 'gone'] as const

type Agent = (typeof AGENTS)[number]

const fixture: FixtureWorkspace = {
	previous_cwd: '',
	restore_environment: undefined,
	workspace: '',
}

function root(): string {
	return realpathSync(fixture.workspace)
}

function tree(name: Agent): string {
	return path.join(root(), '.claude', 'worktrees', `agent-${name}`)
}

function outside_tree(): string {
	return path.join(root(), '.kit-lanes', 'lane')
}

async function add(name: Agent, extra: ReadonlyArray<string> = []): Promise<void> {
	await git(root(), [WORKTREE, 'add', ...extra, '-b', `worktree-agent-${name}`, tree(name)])
}

// The message names the tree: two empty commits on one parent within a second would share a hash.
async function commit(directory: string): Promise<void> {
	await git(directory, ['commit', '--allow-empty', '-m', path.basename(directory)])
}

// One tree per row of the issue's table, plus a lane outside `.claude/worktrees/agent-*`. Sequential:
// concurrent `worktree add` calls race on the repository's lock files.
async function add_trees(): Promise<void> {
	await add('merged')
	await add('wip')
	await add('dirty')
	await add('orphan')
	await add('locked', ['--lock', '--reason', 'claude agent'])
	await add('gone', ['--lock', '--reason', 'initializing'])
	await git(root(), [WORKTREE, 'add', '-b', 'lane', outside_tree()])
}

async function change_trees(): Promise<void> {
	await commit(tree('wip'))
	await git(root(), ['branch', 'wip/board', 'worktree-agent-wip'])
	await commit(tree('orphan'))
	writeFileSync(path.join(tree('dirty'), 'note.txt'), 'unsaved\n')
	rmSync(tree('gone'), { recursive: true, force: true })
}

// `git branch` lists in ref order already.
async function branches(): Promise<Array<string>> {
	const output = await git(root(), ['branch', '--format=%(refname:short)'])

	return output.split('\n')
}

async function registrations(): Promise<string> {
	return await git(root(), [WORKTREE, 'list', '--porcelain'])
}

function are_listed(listed: string, names: ReadonlyArray<Agent>): ReadonlyArray<boolean> {
	return names.map((name) => listed.includes(`agent-${name}`))
}

// Opens the repository with its trees and moves into it; `close` undoes both.
async function open(): Promise<void> {
	Object.assign(fixture, open_workspace('kit-tree-sweep-'))
	await git(root(), ['init', MAIN_BRANCH])
	await commit(root())
	await add_trees()
	await change_trees()
	process.chdir(root())
}

async function close(): Promise<void> {
	await close_workspace(fixture)
}

const tree_sweep_repo_fixture = {
	AGENTS,
	ORPHAN_BRANCH,
	SLOW_MS,
	WORKTREE,
	are_listed,
	branches,
	close,
	commit,
	git,
	open,
	outside_tree,
	registrations,
	root,
	tree,
}

export { tree_sweep_repo_fixture }
