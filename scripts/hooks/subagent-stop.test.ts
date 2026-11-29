import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { git_fixture_workspace, type FixtureWorkspace } from '#scripts/git/git-fixture-workspace'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { subagent_stop } from './subagent-stop'

const APP = 'src/app.ts'
const WORKTREE = '.claude/worktrees/producer-w1'
const TRANSCRIPT = '.josh/tmp/agent.jsonl'
const PRODUCER = 'producer'
const CHANGED = 'export const value = 2\n'
const NEW_FILE = 'src/new.ts'

const fixtures: Array<FixtureWorkspace> = []

function root(): string {
	return fixtures.at(-1)?.workspace ?? ''
}

function worktree(): string {
	return path.join(root(), WORKTREE)
}

function write(file: string, content: string): void {
	mkdirSync(path.dirname(file), { recursive: true })
	writeFileSync(file, content)
}

function payload(fields: Record<string, unknown>): string {
	return JSON.stringify({ agent_type: PRODUCER, cwd: worktree(), ...fields })
}

async function git(arguments_: Array<string>): Promise<void> {
	await git_fixture_workspace.git(worktree(), arguments_)
}

beforeEach(async () => {
	fixtures.push(git_fixture_workspace.open_workspace('subagent-stop-'))
	write(path.join(worktree(), '.gitignore'), '.josh/tmp/\n')
	write(path.join(worktree(), APP), 'export const value = 1\n')
	await git(['init', git_fixture_workspace.MAIN_BRANCH])
	await git(['add', '.'])
	await git(['commit', '-q', '-m', 'init'])
})

afterEach(async () => {
	rmSync(path.join(root(), TRANSCRIPT), { force: true })

	await Promise.all(
		fixtures.splice(0).map(async (fixture) => git_fixture_workspace.close_workspace(fixture)),
	)
})

describe('subagent_stop with uncommitted changes', () => {
	it('refuses a producer report over a tracked change', () => {
		write(path.join(worktree(), APP), CHANGED)

		const envelope = subagent_stop.decide(payload({}))

		expect(JSON.parse(envelope ?? '{}')).toMatchObject({ decision: 'block' })
		expect(envelope).toContain(APP)
		expect(envelope).toContain('git:checkpoint')
	})

	it('refuses a producer report over an untracked file', () => {
		write(path.join(worktree(), NEW_FILE), 'export {}\n')

		expect(subagent_stop.decide(payload({}))).toContain(NEW_FILE)
	})

	it('reads the worktree off the transcript when the hook runs in the checkout', () => {
		write(path.join(worktree(), APP), CHANGED)
		write(path.join(root(), TRANSCRIPT), `${JSON.stringify({ cwd: worktree() })}\n`)

		const raw = payload({ cwd: root(), agent_transcript_path: path.join(root(), TRANSCRIPT) })

		expect(subagent_stop.decide(raw)).toContain(APP)
	})

	it('lists the first five files and counts the rest', () => {
		const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name) => `src/${name}.ts`)

		for (const file of files) write(path.join(worktree(), file), 'export {}\n')

		const envelope = subagent_stop.decide(payload({}))

		expect(envelope).toContain('src/e.ts and 2 more')
		expect(envelope).not.toContain('src/f.ts')
	})
})

describe('subagent_stop letting the report through', () => {
	it('passes when only ignored files changed', () => {
		write(path.join(worktree(), '.josh/tmp/scratch.txt'), 'x\n')

		expect(subagent_stop.decide(payload({}))).toBeUndefined()
	})

	it('passes once the change is committed', async () => {
		write(path.join(worktree(), APP), CHANGED)
		await git(['commit', '-q', '-am', 'checkpoint'])

		expect(subagent_stop.decide(payload({}))).toBeUndefined()
	})

	it('passes an agent that is not a producer', () => {
		write(path.join(worktree(), APP), CHANGED)

		expect(subagent_stop.decide(payload({ agent_type: 'reviewer' }))).toBeUndefined()
	})

	it('passes a producer outside a worktree with no transcript to read', () => {
		write(path.join(worktree(), APP), CHANGED)

		const raw = payload({ cwd: root() })

		expect(subagent_stop.decide(raw)).toBeUndefined()
	})

	it('passes the stop that follows a refusal', () => {
		write(path.join(worktree(), APP), CHANGED)

		expect(subagent_stop.decide(payload({ stop_hook_active: true }))).toBeUndefined()
	})
})
