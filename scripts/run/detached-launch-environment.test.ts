import { PassThrough } from 'node:stream'
import { agent_role_profile } from '#scripts/agent/agent-role-profile'
import { codex_agent_argv } from '#scripts/agent/codex-agent-argv'
import { afterEach, expect, it, vi } from 'vitest'
import { detached_launch } from './detached-launch'

// joshuafolkken/kit#9420: a reloaded supervisor's sessions start from the old process's environment —
// the account, path and git/gh/ssh credentials are kept; only the parent session's keys are removed.

const spawn = vi.hoisted(() => vi.fn())

vi.mock('node:child_process', () => ({ spawn }))

const LANE = '/work/.kit-lanes/9420'
const WORKER = agent_role_profile.OPENAI_PROFILES.worker
const KEPT: Readonly<Record<string, string>> = {
	HOME: '/Users/someone',
	PATH: '/usr/local/bin:/usr/bin',
	GH_TOKEN: 'gh-token',
	GH_CONFIG_DIR: '/Users/someone/.config/gh',
	SSH_AUTH_SOCK: '/Users/someone/.ssh/agent.sock',
	GIT_SSH_COMMAND: 'ssh -o BatchMode=yes',
}
const PARENT_KEY = 'CLAUDE_CODE_MESSAGING_TOKEN'

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllEnvs()
})

function fake_child(): PassThrough {
	return Object.assign(new PassThrough(), {
		pid: undefined,
		stdout: new PassThrough(),
		stderr: new PassThrough(),
		unref: vi.fn(),
	})
}

it('keeps the account, path and credentials while removing the parent session', () => {
	spawn.mockImplementation(fake_child)
	for (const [key, value] of Object.entries(KEPT)) vi.stubEnv(key, value)
	vi.stubEnv(PARENT_KEY, 'parent-token')

	detached_launch.launch(
		{ argv: codex_agent_argv.build('fullrun #9420', WORKER, LANE), cwd: LANE, profile: WORKER },
		vi.fn(),
	)

	const environment = spawn.mock.lastCall?.[2]?.env

	expect(environment).toMatchObject(KEPT)
	expect(environment?.[PARENT_KEY]).toBeUndefined()
})
