import { beforeEach, describe, expect, it, vi } from 'vitest'
import { project_profile, type ProjectShape } from './project-profile'
import { start } from './start'
import { start_dry_run } from './start-dry-run'
import { start_prompt } from './start-prompt'
import { start_steps } from './start-steps'

const SHAPE: ProjectShape = {
	profile: 'basic',
	reason: 'test',
	should_use_prettier: true,
	has_typescript: false,
	has_git: false,
	has_github: false,
	has_workflow: false,
}
const SELF_RUN_REFUSAL = 'Refusing to sync'
const IDENTITY_REFUSAL = 'run git config'
const INIT_COMMAND_FLAG = '--init-command'
const INIT_COMMAND = 'josh-app init'
const PREFLIGHT_FLAG = '--push-preflight-command'
const PREFLIGHT_COMMAND = 'josh-app start:preflight'
const START_USAGE = 'Usage: josh start'
const DRY_RUN_REPORT = 'dry-run report'
const NO_GIT = {
	has_git: false,
	has_github: false,
	has_origin: false,
	branch: undefined,
	has_commits: false,
	has_kit_committed: false,
}

// Every prerequisite the real machine or checkout would answer passes, so each test sets only the one
// it is about.
function pass_prerequisites(): void {
	vi.spyOn(start_steps, 'self_run_refusal').mockReturnValue(undefined)
	vi.spyOn(start_steps, 'github_cli_refusal').mockReturnValue(undefined)
	vi.spyOn(start_steps, 'git_identity_refusal').mockReturnValue(undefined)
	vi.spyOn(start_steps, 'uncommitted_refusal').mockReturnValue(undefined)
}

beforeEach(() => {
	vi.restoreAllMocks()
	vi.spyOn(project_profile, 'inspect_project').mockReturnValue(SHAPE)
	vi.spyOn(start_steps, 'read_git_state').mockReturnValue(NO_GIT)
	pass_prerequisites()
	vi.spyOn(start_steps, 'run_steps').mockResolvedValue(undefined)
	vi.spyOn(start_prompt, 'confirm_choices').mockResolvedValue('basic')
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('josh start', () => {
	it('stops before any step when --yes is given without --github', async () => {
		expect(await start.run(['--yes'], false)).toBe(1)
		expect(start_steps.run_steps).not.toHaveBeenCalled()
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining('Add --github'))
	})

	it('runs every step unattended with --yes, --github and a profile', async () => {
		expect(await start.run(['--yes', '--github', '--profile', 'full'], false)).toBe(0)
		expect(start_prompt.confirm_choices).not.toHaveBeenCalled()
		expect(start_steps.run_steps).toHaveBeenCalledWith(
			['git_init', 'initialize', 'commit', 'repository', 'labels', 'settings'],
			expect.objectContaining({
				profile: 'full',
				interaction: 'unattended',
				visibility: 'private',
			}),
		)
	})

	// The settings step writes only on an interactive run (`start-steps.test.ts`).
	it('tells the steps a run at a terminal is interactive', async () => {
		expect(await start.run(['--github'], true)).toBe(0)
		expect(start_steps.run_steps).toHaveBeenCalledWith(
			expect.arrayContaining(['settings']),
			expect.objectContaining({ interaction: 'interactive' }),
		)
	})

	it('offers the detected profile as the default at a terminal', async () => {
		expect(await start.run([], true)).toBe(0)
		expect(start_prompt.confirm_choices).toHaveBeenCalledWith(
			expect.objectContaining({ shape: SHAPE, consent: 'ask' }),
		)
	})
})

describe('josh start --dry-run (#3830)', () => {
	it('prints the plan and the dry-run report without running a step', async () => {
		vi.spyOn(start_dry_run, 'report').mockReturnValue(DRY_RUN_REPORT)

		expect(await start.run(['--dry-run'], false)).toBe(0)
		expect(start_steps.run_steps).not.toHaveBeenCalled()
		expect(start_prompt.confirm_choices).not.toHaveBeenCalled()
		expect(console.info).toHaveBeenCalledWith(DRY_RUN_REPORT)
	})
})

describe('josh start and the git author identity (#3754)', () => {
	it('stops before any step when the planned commit has no author identity', async () => {
		vi.mocked(start_steps.git_identity_refusal).mockReturnValue(IDENTITY_REFUSAL)

		expect(await start.run(['--yes', '--github'], false)).toBe(1)
		expect(start_steps.git_identity_refusal).toHaveBeenCalledWith(
			expect.arrayContaining(['commit']),
			process.cwd(),
		)
		expect(start_steps.run_steps).not.toHaveBeenCalled()
		expect(console.error).toHaveBeenCalledWith(IDENTITY_REFUSAL)
	})
})

describe('josh start stops and protects existing state', () => {
	it('stops before any step inside the kit source repository', async () => {
		vi.mocked(start_steps.self_run_refusal).mockReturnValue(SELF_RUN_REFUSAL)

		expect(await start.run(['--yes', '--github'], false)).toBe(1)
		expect(start_steps.run_steps).not.toHaveBeenCalled()
		expect(console.error).toHaveBeenCalledWith(SELF_RUN_REFUSAL)
	})

	it('stops before any step when gh is not ready', async () => {
		vi.mocked(start_steps.github_cli_refusal).mockReturnValue('run gh auth login')

		expect(await start.run(['--yes', '--github'], false)).toBe(1)
		expect(start_steps.run_steps).not.toHaveBeenCalled()
	})

	it('stops before any step when the user declines at the terminal', async () => {
		vi.mocked(start_prompt.confirm_choices).mockRejectedValue(new Error('Nothing was changed.'))

		expect(await start.run([], true)).toBe(1)
		expect(start_steps.run_steps).not.toHaveBeenCalled()
	})

	it('leaves an existing GitHub origin alone', async () => {
		vi.mocked(start_steps.read_git_state).mockReturnValue({
			...NO_GIT,
			has_git: true,
			has_github: true,
		})

		expect(await start.run(['--yes'], false)).toBe(0)
		expect(start_steps.run_steps).toHaveBeenCalledWith(
			['initialize', 'labels', 'settings'],
			expect.anything(),
		)
	})
})

describe('josh start and the setup pull request', () => {
	it('opens the setup pull request on GitHub only with --github (#2816)', async () => {
		vi.mocked(start_steps.read_git_state).mockReturnValue({
			...NO_GIT,
			has_git: true,
			has_github: true,
			has_origin: true,
			branch: 'main',
			has_commits: true,
		})

		expect(await start.run(['--yes'], false)).toBe(1)
		expect(start_steps.run_steps).not.toHaveBeenCalled()
		expect(await start.run(['--yes', '--github'], false)).toBe(0)
		expect(start_steps.run_steps).toHaveBeenCalledWith(
			['initialize', 'labels', 'setup_pr', 'settings'],
			expect.anything(),
		)
	})
})

describe('josh start options', () => {
	it('defaults to an interactive, private, profile-detecting run', () => {
		expect(start.parse_start_options([])).toStrictEqual({
			profile: undefined,
			is_yes: false,
			is_github: false,
			is_dry_run: false,
			visibility: 'private',
			init_command: undefined,
			push_preflight_command: undefined,
		})
	})

	it('reads the profile alongside every switch', () => {
		const args = ['--yes', '--profile', 'full', '--github', '--public', '--dry-run']

		expect(start.parse_start_options(args)).toStrictEqual({
			profile: 'full',
			is_yes: true,
			is_github: true,
			is_dry_run: true,
			visibility: 'public',
			init_command: undefined,
			push_preflight_command: undefined,
		})
	})

	it('names josh start in the usage for an unknown argument', () => {
		expect(() => start.parse_start_options(['--force'])).toThrow(START_USAGE)
	})

	it('rejects an unknown profile', () => {
		expect(() => start.parse_start_options(['--profile', 'python'])).toThrow(
			'Profile must be basic or full',
		)
	})
})

describe('the josh start initialize command option (#2872)', () => {
	it('reads the command apart from the profile pair', () => {
		const args = ['--profile', 'full', INIT_COMMAND_FLAG, INIT_COMMAND, '--yes']
		const options = start.parse_start_options(args)

		expect(options.init_command).toBe(INIT_COMMAND)
		expect(options.profile).toBe('full')
		expect(options.is_yes).toBe(true)
	})

	it.each([[[INIT_COMMAND_FLAG]], [[INIT_COMMAND_FLAG, ' ']], [[INIT_COMMAND_FLAG, '--yes']]])(
		'refuses the flag without a command: %j',
		(args) => {
			expect(() => start.parse_start_options(args)).toThrow(START_USAGE)
		},
	)

	it('hands the command to the steps and names it in the plan', async () => {
		vi.mocked(start_steps.read_git_state).mockReturnValue({
			...NO_GIT,
			has_git: true,
			has_github: true,
		})

		expect(await start.run(['--yes', INIT_COMMAND_FLAG, INIT_COMMAND], false)).toBe(0)
		expect(start_steps.run_steps).toHaveBeenCalledWith(
			['initialize', 'labels', 'settings'],
			expect.objectContaining({ init_command: INIT_COMMAND }),
		)
		expect(console.info).toHaveBeenCalledWith(
			expect.stringContaining(`1. Initialize with ${INIT_COMMAND}`),
		)
	})
})

describe('the josh start push preflight command option (#3702)', () => {
	it('reads the push preflight command beside the initialize command', () => {
		const args = [PREFLIGHT_FLAG, PREFLIGHT_COMMAND, INIT_COMMAND_FLAG, INIT_COMMAND, '--github']
		const options = start.parse_start_options(args)

		expect(options.push_preflight_command).toBe(PREFLIGHT_COMMAND)
		expect(options.init_command).toBe(INIT_COMMAND)
		expect(options.is_github).toBe(true)
	})

	it.each([[[PREFLIGHT_FLAG]], [[PREFLIGHT_FLAG, ' ']], [[PREFLIGHT_FLAG, '--yes']]])(
		'refuses the push preflight flag without a command: %j',
		(args) => {
			expect(() => start.parse_start_options(args)).toThrow(START_USAGE)
		},
	)

	it('hands the push preflight command to the steps only after every refusal', async () => {
		const args = ['--yes', PREFLIGHT_FLAG, PREFLIGHT_COMMAND]

		expect(await start.run(args, false)).toBe(1)
		expect(start_steps.run_steps).not.toHaveBeenCalled()
		expect(await start.run([...args, '--github'], false)).toBe(0)
		expect(start_steps.run_steps).toHaveBeenCalledWith(
			expect.arrayContaining(['repository']),
			expect.objectContaining({ push_preflight_command: PREFLIGHT_COMMAND }),
		)
	})
})
