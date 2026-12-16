import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { agent_diagnostics } from '#scripts/agent/agent-diagnostics'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { git_gh_issue_write } from '#scripts/gh/git-gh-issue-write'
import { cli_body_repository } from '#scripts/josh/cli-body-repository-fixture'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_handoff_cli, type HandoffPorts } from './run-handoff-cli'
import { run_handoff_cli_fixture } from './run-handoff-cli-fixture'
import { run_handoff_retrospective } from './run-handoff-retrospective'

const make_directory = temporary_directory('suite')

// joshuafolkken/kit#5352: `josh run:handoff` waits for a kickoff, detaches a run and hands backlogrun on.

// joshuafolkken/kit#6056: the brief is read through `cli_body`, so it is a real file outside any work tree.
const TEMPORARY = make_directory('josh-run-handoff-')
const BRIEF_FILE = path.join(TEMPORARY, 'brief.md')
const MISSING_BRIEF = path.join(TEMPORARY, 'missing.md')
const BRIEF_FLAG = '--brief-file'
const { fake, ISSUE_URL, CLAUDE_SESSION, PID } = run_handoff_cli_fixture
const BRIEF_TEXT = 'Agreed brief'
const LANE_DIRECTORY = '/home/dev/.kit-lanes/12'

writeFileSync(BRIEF_FILE, BRIEF_TEXT)

const SONNET_MODEL = 'claude-sonnet-5-5'
const SONNET = { name: 'sonnet', model: SONNET_MODEL, effort: 'low', when: 'Small work' }
const ROUTED_JOSH = { handoff: { route: true }, worker: { default: 'sonnet', profiles: [SONNET] } }

function routed_repository(): string {
	const directory = make_directory('josh-run-handoff-route-')
	const manifest = JSON.stringify({ name: 'app', josh: ROUTED_JOSH })

	writeFileSync(path.join(directory, 'package.json'), manifest)

	return directory
}

const NO_REPOSITORY: string | undefined = undefined
// The one refusal reached after the start line and the log path are printed.
const FAILED_START = 'a failed start'
const HELD = { issue: '12', taken_at: '2026-11-01T00:00:00.000Z', pid: PID }
const REFUSALS: ReadonlyArray<{
	why: string
	argv: ReadonlyArray<string>
	overrides: Partial<HandoffPorts>
}> = [
	{ why: 'a missing brief flag', argv: ['kickoff', 'new'], overrides: {} },
	{
		why: 'an unreadable brief',
		argv: ['kickoff', 'new', BRIEF_FLAG, MISSING_BRIEF],
		overrides: {},
	},
	{
		why: 'no git repository',
		argv: ['prrun', '#3', BRIEF_FLAG, BRIEF_FILE],
		overrides: { repository_directory: async () => NO_REPOSITORY },
	},
	{
		why: FAILED_START,
		argv: ['halfrun', '#3', BRIEF_FLAG, BRIEF_FILE],
		overrides: { launch: () => ({ kind: 'failed', note: 'spawn' }) },
	},
	{
		why: 'a working tree another run holds',
		argv: ['fullrun', '13', BRIEF_FLAG, BRIEF_FILE],
		overrides: { tree_hold: async () => ({ kind: 'held', hold: HELD }) },
	},
	{
		why: 'an unreadable working-tree hold',
		argv: ['fullrun', '13', BRIEF_FLAG, BRIEF_FILE],
		overrides: { tree_hold: async () => ({ kind: 'unreadable' }) },
	},
]

beforeEach(() => {
	vi.spyOn(agent_diagnostics, 'check').mockReturnValue({ kind: 'ready' })
})

afterEach(() => {
	vi.restoreAllMocks()
})

// joshuafolkken/kit#7857: a `kickoff new` child that ends cleanly without filing is a failed hand-off.
describe('run_handoff_cli.run kickoff filing check', () => {
	it.each([
		{ why: 'no URL', result: 'Waiting for the background check.' },
		{ why: 'only a pull request URL', result: 'See https://github.com/o/r/pull/9' },
	])('fails a kickoff new whose final message names $why', async ({ result }) => {
		const { ports, lines } = fake({
			read_text: () => JSON.stringify({ type: 'result', result }),
		})
		const code = await run_handoff_cli.run(['kickoff', 'new', BRIEF_FLAG, BRIEF_FILE], ports)
		const refusal = lines.find((line) => line.startsWith('run:handoff: kickoff new'))
		const log = lines.find((line) => line.startsWith('log: '))?.slice('log: '.length)

		expect(code).toBe(1)
		expect(refusal).toContain(`read the log: ${String(log)}`)
		expect(refusal).toContain('gh issue list --search')
	})

	it('keeps a kickoff #N that names no URL a success', async () => {
		const { ports } = fake({
			read_text: () => JSON.stringify({ type: 'result', result: 'Planned.' }),
		})

		await expect(
			run_handoff_cli.run(['kickoff', '5', BRIEF_FLAG, BRIEF_FILE], ports),
		).resolves.toBe(0)
	})
})

// joshuafolkken/kit#8891: the keyword reaches the launch, so `josh.handoff.route` can route kickoff.
describe('run_handoff_cli.run — josh.handoff.route', () => {
	it('starts kickoff on the weakest worker profile in a repository with the route on', async () => {
		const { ports, requests } = fake({ cwd: routed_repository() })

		await run_handoff_cli.run(['kickoff', 'new', BRIEF_FLAG, BRIEF_FILE], ports)

		expect(requests[0]?.profile).toMatchObject({ role: 'scheduler', model: SONNET_MODEL })
	})
})

describe('run_handoff_cli.run', () => {
	it('waits for kickoff and prints its final message and the URLs it created', async () => {
		const { ports, lines, requests } = fake()
		const code = await run_handoff_cli.run(['kickoff', 'new', BRIEF_FLAG, BRIEF_FILE], ports)

		expect(code).toBe(0)
		expect(requests[0]?.argv.command).toBe('claude')
		expect(lines).toEqual(expect.arrayContaining([`created: ${ISSUE_URL}`, 'exit: 0']))
	})

	it('fails a kickoff whose child exits non-zero and says it left no final message', async () => {
		const { ports, lines } = fake({
			read_text: () => '',
			launch_attached: async () => ({ kind: 'completed', pid: PID, exit_code: 1 }),
		})
		const code = await run_handoff_cli.run(['kickoff', 'new', BRIEF_FLAG, BRIEF_FILE], ports)

		expect(code).toBe(1)
		expect(lines).toEqual(expect.arrayContaining(['final message: none — read the log', 'exit: 1']))
	})
})

// joshuafolkken/kit#9815: a settled hand-off removes its `brief-path` directory; any other end keeps it.
function made_brief(): { cwd: string; file: string; directory: string } {
	const cwd = make_directory('josh-run-handoff-brief-dir-')
	const directory = path.join(cwd, '.josh/tmp/handoff-brief-abc123')
	const file = path.join(directory, 'brief.md')

	mkdirSync(directory, { recursive: true })
	writeFileSync(file, BRIEF_TEXT)

	return { cwd, file, directory }
}

const UNSETTLED: ReadonlyArray<{ why: string; overrides: Partial<HandoffPorts> }> = [
	{
		why: 'the child exits non-zero',
		overrides: {
			read_text: () => '',
			launch_attached: async () => ({ kind: 'completed', pid: PID, exit_code: 1 }),
		},
	},
	{
		why: 'the child never starts',
		overrides: { launch_attached: async () => ({ kind: 'failed', note: 'spawn' }) },
	},
	{
		why: 'no Issue is filed',
		overrides: { read_text: () => JSON.stringify({ type: 'result', result: 'Waiting.' }) },
	},
]

describe('run_handoff_cli.run — brief directory', () => {
	it('removes the brief directory when a kickoff settles', async () => {
		const { cwd, file, directory } = made_brief()
		const { ports, removed } = fake({ cwd })

		await run_handoff_cli.run(['kickoff', 'new', BRIEF_FLAG, file], ports)

		expect(removed).toEqual([directory])
	})

	it.each(UNSETTLED)('keeps the brief directory when $why', async ({ overrides }) => {
		const { cwd, file } = made_brief()
		const { ports, removed } = fake({ cwd, ...overrides })

		await run_handoff_cli.run(['kickoff', 'new', BRIEF_FLAG, file], ports)

		expect(removed).toEqual([])
	})

	it('keeps the brief directory of a detached run, and a brief outside .josh/tmp', async () => {
		const { cwd, file } = made_brief()
		const { ports, removed } = fake({ cwd })

		const detached = await run_handoff_cli.run(['fullrun', '#3', BRIEF_FLAG, file], ports)
		const outside = await run_handoff_cli.run(['kickoff', 'new', BRIEF_FLAG, BRIEF_FILE], ports)

		expect([detached, outside, removed]).toEqual([0, 0, []])
	})
})

// joshuafolkken/kit#9616: a kickoff new is answered at its final message naming the Issue.
describe('run_handoff_cli.run — kickoff new settles', () => {
	it('starts kickoff new settling at a line naming the Issue, kickoff #N at its exit', async () => {
		const { ports, requests } = fake()

		await run_handoff_cli.run(['kickoff', 'new', BRIEF_FLAG, BRIEF_FILE], ports)
		await run_handoff_cli.run(['kickoff', '5', BRIEF_FLAG, BRIEF_FILE], ports)

		const settling = JSON.stringify({ type: 'result', result: `Filed ${ISSUE_URL}` })

		expect(requests[0]?.settles?.(settling)).toBe(true)
		expect(requests[1]?.settles).toBeUndefined()
	})

	it('says a settled kickoff was answered at its final message and still checks the filing', async () => {
		const { ports, lines } = fake({
			launch_attached: async (_request, on_spawn) => {
				on_spawn?.(PID)

				return { kind: 'completed', pid: PID, exit_code: 0, settled: true }
			},
		})
		const code = await run_handoff_cli.run(['kickoff', 'new', BRIEF_FLAG, BRIEF_FILE], ports)

		expect(code).toBe(0)
		expect(lines).toEqual(expect.arrayContaining([`created: ${ISSUE_URL}`]))
		expect(lines.some((line) => line.startsWith('exit: settled'))).toBe(true)
	})
})

describe('run_handoff_cli.run — detached runs', () => {
	it('starts fullrun in the background and points at a one-shot run:progress', async () => {
		const { ports, lines, requests } = fake()
		const code = await run_handoff_cli.run(['fullrun', '12', BRIEF_FLAG, BRIEF_FILE], ports)

		expect(code).toBe(0)
		expect(requests[0]?.profile).toMatchObject({ role: 'worker' })
		expect(lines.at(-1)).toContain('pnpm josh run:progress --once')
	})

	it('starts a run whose own issue holds the tree, as run:entry adopts it', async () => {
		const { ports, requests } = fake({ tree_hold: async () => ({ kind: 'held', hold: HELD }) })
		const code = await run_handoff_cli.run(['fullrun', '12', BRIEF_FLAG, BRIEF_FILE], ports)

		expect(code).toBe(0)
		expect(requests).toHaveLength(1)
	})
})

// joshuafolkken/kit#9234: a hand-off is the person's own start, so no label refuses it.
describe('run_handoff_cli.run — an issue a person starts', () => {
	it.each(['fullrun', 'prrun', 'halfrun'])('starts %s on a run:manual issue', async (keyword) => {
		const labels = ['run:manual', 'auto-ok']
		const raw = JSON.stringify({ labels: labels.map((name) => ({ name })), body: '' })
		const { ports, requests } = fake()

		vi.spyOn(git_gh_command, 'issue_get_labels_and_body').mockResolvedValue(raw)
		vi.spyOn(git_gh_issue_write, 'read_label_names').mockResolvedValue(labels)

		expect(await run_handoff_cli.run([keyword, '12', BRIEF_FLAG, BRIEF_FILE], ports)).toBe(0)
		expect(requests).toHaveLength(1)
	})
})

// joshuafolkken/kit#7811: concurrent children in one checkout each write under their own directory.
describe('run_handoff_cli.run scratch directory', () => {
	it('makes the child’s scratch directory before the start and names it in the prompt', async () => {
		const { ports, requests, directories } = fake({ now: () => 9 })

		await run_handoff_cli.run(['kickoff', 'new', BRIEF_FLAG, BRIEF_FILE], ports)

		expect(directories).toEqual(['/repo/.josh/tmp/handoff-kickoff-9'])
		expect(JSON.stringify(requests[0]?.argv)).toContain('.josh/tmp/handoff-kickoff-9/')
	})

	it('names the scratch directory and the log for one read of the start time', async () => {
		const times = [3, 4]
		const { ports, lines, directories } = fake({ now: () => times.shift() ?? 0 })

		await run_handoff_cli.run(['kickoff', 'new', BRIEF_FLAG, BRIEF_FILE], ports)

		expect(directories).toEqual(['/repo/.josh/tmp/handoff-kickoff-3'])
		expect(lines).toEqual(
			expect.arrayContaining([expect.stringMatching(/^log: .*-kickoff-3\.log$/u)]),
		)
	})
})

// The carry as read before the launch and then after the unit ends.
function marks_of(before: boolean, after: boolean): () => boolean {
	const reads = [before, after]

	return () => reads.shift() ?? after
}

// joshuafolkken/kit#6743: the retrospective unit is waited for and judged by its carry mark.
describe('run_handoff_cli.run retrospective', () => {
	it('hands the unit the generated brief and exits 0 once the carry marks it', async () => {
		const { ports, requests } = fake({ is_retrospective_done: marks_of(false, true) })
		const code = await run_handoff_cli.run(['retrospective'], ports)

		expect(code).toBe(0)
		expect(requests[0]?.profile).toMatchObject({ role: 'scheduler' })
		expect(JSON.stringify(requests[0]?.argv)).toContain(run_handoff_retrospective.DIGEST_COMMAND)
	})

	it('names the calling session as the close owner, since the carry is its record', async () => {
		const { ports, requests } = fake({
			environment: { ...CLAUDE_SESSION, CLAUDE_PID: '777' },
			is_retrospective_done: marks_of(false, true),
		})

		await run_handoff_cli.run(['retrospective'], ports)

		expect(JSON.stringify(requests[0]?.argv)).toContain(
			`${run_handoff_retrospective.CLOSE_COMMAND} ${run_handoff_retrospective.OWNER_FLAG} 777`,
		)
	})

	it('exits 1 when the unit ended cleanly without the carry mark', async () => {
		const { ports, lines } = fake({ is_retrospective_done: marks_of(false, false) })
		const code = await run_handoff_cli.run(['retrospective'], ports)

		expect(code).toBe(1)
		expect(lines.at(-1)).toContain('without run:carry --retrospective')
	})

	it('refuses without starting a unit when the carry is already marked', async () => {
		const { ports, lines, requests } = fake()
		const code = await run_handoff_cli.run(['retrospective'], ports)

		expect([code, requests]).toEqual([1, []])
		expect(lines.at(-1)).toContain('already marks the retrospective')
	})
})

describe('run_handoff_cli.run backlogrun', () => {
	it('hands backlogrun on with the main session provider as --agent', async () => {
		const { ports, backlogrun } = fake({ environment: { CODEX_THREAD_ID: 'thread' } })

		await run_handoff_cli.run(['backlogrun', '#7', '--only'], ports)

		expect(backlogrun).toHaveBeenCalledWith(['#7', '--only', '--agent', 'codex'])
	})

	it.each(['--stop', '--restart'])(
		'hands backlogrun %s on alone, as it must stand',
		async (flag) => {
			const { ports, backlogrun } = fake()

			await run_handoff_cli.run(['backlogrun', flag], ports)

			expect(backlogrun).toHaveBeenCalledWith([flag])
		},
	)

	it('keeps an --agent the person typed', async () => {
		const { ports, backlogrun } = fake()

		await run_handoff_cli.run(['backlogrun', '--agent', 'codex'], ports)

		expect(backlogrun).toHaveBeenCalledWith(['--agent', 'codex'])
	})
})

describe('run_handoff_cli.run lane boundary', () => {
	it.each(['kickoff', 'fullrun', 'halfrun', 'prrun', 'backlogrun'])(
		'refuses %s in a lane child before starting any worker',
		async (keyword) => {
			const { ports, lines, requests, backlogrun } = fake({
				cwd: LANE_DIRECTORY,
				environment: { ...CLAUDE_SESSION, JOSH_LANE_CHILD: '12' },
			})

			expect(await run_handoff_cli.run([keyword, '12', BRIEF_FLAG, BRIEF_FILE], ports)).toBe(1)
			expect(lines).toEqual([expect.stringContaining('continue the workflow in this session')])
			expect(requests).toEqual([])
			expect(backlogrun).not.toHaveBeenCalled()
		},
	)

	it.each([undefined, '99'])(
		'starts a consultation run with unrelated lane mark %s',
		async (mark) => {
			const { ports, requests } = fake({
				cwd: LANE_DIRECTORY,
				environment: { ...CLAUDE_SESSION, JOSH_LANE_CHILD: mark },
			})

			expect(await run_handoff_cli.run(['fullrun', '12', BRIEF_FLAG, BRIEF_FILE], ports)).toBe(0)
			expect(requests).toHaveLength(1)
		},
	)
})

describe('run_handoff_cli.run refusals', () => {
	it.each(REFUSALS)('refuses $why without starting a child', async ({ why, argv, overrides }) => {
		const { ports, lines, requests, directories } = fake(overrides)

		expect(await run_handoff_cli.run(argv, ports)).toBe(1)
		expect(lines.at(-1)).toMatch(/^run:handoff: /u)
		expect(lines.some((line) => line.startsWith('log: '))).toBe(why === FAILED_START)
		expect([requests, directories.length]).toEqual([[], why === FAILED_START ? 1 : 0])
	})

	// joshuafolkken/kit#6743: the usage a bad argument prints names the retrospective keyword too.
	it('names retrospective in the usage it prints for a bad argument', async () => {
		const { ports, lines } = fake()

		await run_handoff_cli.run(['unknown'], ports)

		expect(lines.at(-1)).toContain('| retrospective |')
	})

	// joshuafolkken/kit#9166: the usage names `--again` and the `brief-path` subcommand.
	it('names --again and brief-path in the usage it prints for a bad argument', async () => {
		const { ports, lines } = fake()

		await run_handoff_cli.run(['unknown'], ports)

		expect(lines.at(-1)).toContain('[--again] | brief-path |')
	})

	// joshuafolkken/kit#6056: the brief read is `cli_body`'s, so a brief in the work tree is refused.
	it('refuses a brief in the work tree that git does not ignore, naming why', async () => {
		const repository = cli_body_repository.create(make_directory('josh-run-handoff-repository-'))
		const brief_file = repository.write(cli_body_repository.UNIGNORED_DIRECTORY, BRIEF_TEXT)
		const { ports, lines, requests } = fake()
		const code = await run_handoff_cli.run(['kickoff', 'new', BRIEF_FLAG, brief_file], ports)

		expect(code).toBe(1)
		expect(lines.at(-1)).toContain('not git-ignored')
		expect(requests).toEqual([])
	})
})
