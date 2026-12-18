import path from 'node:path'
import { git_fixture_workspace } from '#scripts/git/git-fixture-workspace'
import { hook_context_fixture } from '#tools/hooks/hook-context-fixture'
import { time_transcript_fixture } from '#tools/time/time-transcript-fixture'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { split_filing } from './split-filing'

// A no-filing session briefed producers on two `wip/<name>` branches and filed the finished one while
// the other waited for an Issue of its own. The row refuses a `run:handoff … new` that leaves out a
// branch the session briefed.

const { ROW } = split_filing
const { git } = git_fixture_workspace
const fixture = git_fixture_workspace.open_workspace('split-filing-')
const REPOSITORY = path.join(fixture.workspace, 'repository')
const HANDOFF = 'pnpm josh run:handoff kickoff new --brief-file b.md --wip kept'

const MERGED = 'wip/merged'

async function commit(message: string): Promise<void> {
	await git(REPOSITORY, ['commit', '-q', '--allow-empty', '-m', message])
}

async function commit_on(branch: string, from: string): Promise<void> {
	await git(REPOSITORY, ['checkout', '-q', '-b', branch, from])
	await commit(branch)
}

beforeAll(async () => {
	await git(fixture.workspace, ['init', '-q', git_fixture_workspace.MAIN_BRANCH, REPOSITORY])
	await commit('base')
	await git(REPOSITORY, ['update-ref', 'refs/remotes/origin/main', 'main'])
	await git(REPOSITORY, ['branch', 'wip/landed', 'main'])
	await commit_on(MERGED, 'main')
	await commit_on('wip/kept', 'main')
	await git(REPOSITORY, ['merge', '-q', '--no-edit', MERGED])
	await commit_on('wip/other', 'main')
})

afterAll(async () => {
	await git_fixture_workspace.close_workspace(fixture)
})

const FILED_OTHER = 'pnpm josh run:handoff kickoff new --brief-file a.md --wip other'
const REFUSED = 'PreToolUse:Bash hook error: ⛔ split filing: merge it first'

// An earlier call and the result the harness wrote back for it.
interface Earlier {
	command: string
	outcome: 'ok' | 'refused' | 'failed'
}

function result_of(earlier: Earlier, minute: number, id: string): string {
	if (earlier.outcome === 'ok') return time_transcript_fixture.result_line(minute, 'main', id)
	const body = earlier.outcome === 'refused' ? REFUSED : 'exit 1'

	return time_transcript_fixture.error_result_line(minute, 'main', id, body)
}

function call_lines(earlier: Earlier, minute: number): ReadonlyArray<string> {
	const id = `toolu_${String(minute)}`

	return [
		time_transcript_fixture.josh_call_line(minute, 'main', earlier.command, id),
		result_of(earlier, minute, id),
	]
}

// The session's transcript: one `producer:brief` call per name, then its earlier calls.
function briefed(names: ReadonlyArray<string>, earlier: ReadonlyArray<Earlier>): string {
	const calls = [
		...names.map((name): Earlier => ({
			command: `pnpm josh producer:brief ${name} --request-quote "x"`,
			outcome: 'ok',
		})),
		...earlier,
	]

	return calls.flatMap((call, minute) => call_lines(call, minute)).join('\n')
}

function is_one_filing(
	names: ReadonlyArray<string>,
	command: string = HANDOFF,
	earlier: ReadonlyArray<Earlier> = [],
): boolean {
	const run = {
		transcript: path.join(fixture.workspace, 'missing.jsonl'),
		now_ms: 0,
		context: hook_context_fixture.of(REPOSITORY, {}),
	}

	return ROW.already_satisfied(briefed(names, earlier), { name: 'Bash', input: { command } }, run)
}

describe('split_filing — the trigger', () => {
	it.each([
		[HANDOFF, true],
		['pnpm josh run:handoff kickoff 12 --brief-file b.md', false],
		['pnpm josh issue:file "Title" --body-file b.md', false],
	])('reads %s as a new filing: %s', (command, expected) => {
		expect(ROW.is_trigger({ name: 'Bash', input: { command } })).toBe(expected)
	})
})

describe('split_filing — a branch the session briefed', () => {
	it('refuses the filing while a briefed branch is not merged into the --wip branch', () => {
		expect(is_one_filing(['kept', 'other'])).toBe(false)
	})

	it.each([
		['merged into the --wip branch', ['kept', 'merged'], HANDOFF],
		['given via --held', ['kept', 'other'], `${HANDOFF} --held other`],
		['landed on origin/main', ['kept', 'landed'], HANDOFF],
		['gone from git', ['kept', 'deleted'], HANDOFF],
	])('passes a branch %s', (_name, names, command) => {
		expect(is_one_filing(names, command)).toBe(true)
	})

	it('passes an unmerged branch no producer:brief of this session named', () => {
		expect(is_one_filing(['kept'])).toBe(true)
	})

	it('refuses a filing with no --wip branch while a briefed branch has not landed', () => {
		expect(is_one_filing(['kept'], 'pnpm josh run:handoff kickoff new --brief-file b.md')).toBe(
			false,
		)
	})
})

describe('split_filing — a branch an earlier filing of this session took', () => {
	it.each([
		['--wip', FILED_OTHER],
		['--held', 'pnpm josh run:handoff kickoff new --brief-file a.md --wip merged --held other'],
	])('passes a second filing when the first named the branch via %s', (_flag, first) => {
		expect(is_one_filing(['kept', 'other'], HANDOFF, [{ command: first, outcome: 'ok' }])).toBe(
			true,
		)
	})

	it('still refuses when the earlier call filed a numbered Issue, not a new one', () => {
		const command = 'pnpm josh run:handoff kickoff 12 --brief-file a.md --wip other'

		expect(is_one_filing(['kept', 'other'], HANDOFF, [{ command, outcome: 'ok' }])).toBe(false)
	})

	it.each(['refused', 'failed'] as const)(
		'still refuses when the earlier filing of the branch was %s',
		(outcome) => {
			expect(is_one_filing(['kept', 'other'], HANDOFF, [{ command: FILED_OTHER, outcome }])).toBe(
				false,
			)
		},
	)
})
