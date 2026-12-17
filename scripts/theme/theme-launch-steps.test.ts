import { existsSync } from 'node:fs'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { start_exec } from '#scripts/init/start-exec'
import { propagate_targets } from '#scripts/propagate/propagate-targets'
import { execaSync } from 'execa'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LaunchState } from './theme-launch-plan'
import { theme_launch_steps, type LaunchContext } from './theme-launch-steps'

vi.mock('execa', () => ({ execaSync: vi.fn() }))

// The step actions with git, gh and the package manager stubbed: what is sent, in what order, and the
// report a failed step stops with.

const ROOT = '/repo/josh-theme-sample'
const SWITCH_MAIN = 'switch main'
// execaSync(file, args, options): where the options sit in a recorded call.
const OPTIONS_INDEX = 2

const STATE: LaunchState = {
	theme: 'sample',
	package_name: '@someone/josh-theme-sample',
	dirty_refusal: undefined,
	is_gh_signed_in: true,
	kit_spec: 'file:./.kit/kit.tgz',
	kit_installed: '1.2.9',
	kit_latest: '1.3.0',
	has_unmerged_wip: true,
	is_logged_in: true,
	is_published: false,
	has_origin: true,
	has_publish_workflow: false,
	release_count: 0,
	has_main_merge: false,
}

const CONTEXT: LaunchContext = { root: ROOT, state: STATE, slug: 'someone/josh-theme-sample' }

function npm_result(exit_code: number, stderr = ''): ReturnType<typeof execaSync> {
	const value: unknown = { exitCode: exit_code, stdout: '', stderr }

	return value as ReturnType<typeof execaSync>
}

function git_calls(): ReadonlyArray<string> {
	return vi.mocked(start_exec.git_run).mock.calls.map(([args]) => args.join(' '))
}

beforeEach(() => {
	vi.spyOn(console, 'info').mockImplementation(vi.fn())
	vi.spyOn(start_exec, 'git_run').mockImplementation(vi.fn())
	vi.spyOn(start_exec, 'git_read').mockReturnValue('abc123')
	vi.spyOn(start_exec, 'run_local').mockImplementation(vi.fn())
	vi.spyOn(propagate_targets, 'installed_version').mockReturnValue('1.3.0')
	vi.spyOn(git_gh_exec, 'exec_gh_api_sync').mockReturnValue('')
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('theme_launch_steps.run_steps', () => {
	it('fast-forwards main to the wip branch after switching to main', () => {
		theme_launch_steps.run_steps(['merge_wip'], CONTEXT)

		expect(git_calls()).toEqual([SWITCH_MAIN, 'merge --ff-only wip/sample'])
	})

	it('commits the kit release on a detached HEAD and fast-forwards main to it', () => {
		theme_launch_steps.run_steps(['kit_release'], CONTEXT)

		expect(vi.mocked(start_exec.run_local).mock.calls[0]?.[1]).toContain(
			'@joshuafolkken/kit@>=1.3.0',
		)
		expect(git_calls()).toEqual([
			SWITCH_MAIN,
			'switch --detach',
			'add --all',
			'commit --message Point kit at release >=1.3.0',
			SWITCH_MAIN,
			'merge --ff-only abc123',
		])
	})

	it('enables vulnerability alerts before automated security fixes, then auto-merge', () => {
		theme_launch_steps.run_steps(['settings'], CONTEXT)
		const sent = vi.mocked(git_gh_exec.exec_gh_api_sync).mock.calls.map(([request]) => request.path)

		expect(sent).toEqual([
			'repos/{owner}/{repo}/vulnerability-alerts',
			'repos/{owner}/{repo}/automated-security-fixes',
			'repos/{owner}/{repo}',
		])
	})
})

describe('theme_launch_steps.run_steps — npm trust already set', () => {
	// The registry's answer seen 2026-12-16 after the npmjs.com form had set the same publisher.
	it('counts the 409 of a configuration already set as done and goes on to release', () => {
		const conflict = [
			'npm error code E409',
			'npm error 409 Conflict - POST https://registry.npmjs.org/-/package/…/trust',
			'- a trusted publisher configuration that a token could also match already exists',
		].join('\n')

		vi.mocked(execaSync)
			.mockReturnValueOnce(npm_result(0))
			.mockReturnValueOnce(npm_result(1, conflict))
		theme_launch_steps.run_steps(['trust', 'release'], CONTEXT)

		expect(vi.mocked(start_exec.run_local).mock.calls[0]?.[1]).toEqual(['josh', 'release'])
	})

	it('runs npm trust with stdin and stdout on the terminal, for its browser 2FA', () => {
		vi.mocked(execaSync).mockReturnValue(npm_result(0))
		theme_launch_steps.run_steps(['trust'], CONTEXT)

		expect(execaSync).toHaveBeenLastCalledWith(
			'npm',
			expect.arrayContaining(['trust', 'github']),
			expect.objectContaining({ stdio: ['inherit', 'inherit', ['pipe', 'inherit']] }),
		)
	})
})

describe('theme_launch_steps.run_steps — the kit peer floor', () => {
	it('installs kit without --save-peer and writes an open >= peer floor', () => {
		theme_launch_steps.run_steps(['kit_release'], CONTEXT)
		const sent = vi.mocked(execaSync).mock.calls.map((call) => JSON.stringify(call[1]))
		const floor = ['pkg', 'set', 'peerDependencies["@joshuafolkken/kit"]=>=1.3.0']

		expect(vi.mocked(start_exec.run_local).mock.calls[0]?.[1]).not.toContain('--save-peer')
		expect(sent).toEqual([JSON.stringify(floor)])
		expect(sent.join(',')).not.toContain('^')
	})
})

describe('theme_launch_steps.run_steps — a failed step', () => {
	it('stops with the progress report', () => {
		vi.mocked(execaSync).mockImplementationOnce(() => {
			throw new Error('E403 publish refused')
		})

		expect(() => theme_launch_steps.run_steps(['push', 'publish'], CONTEXT)).toThrow(
			/stopped at: Publish[\s\S]*Completed: Push main[\s\S]*Cause: E403 publish refused/u,
		)
	})
})

describe('theme_launch_steps.run_steps — npm trust fails', () => {
	it('stops before release with the npmjs.com form fields', () => {
		vi.mocked(execaSync).mockReturnValueOnce(npm_result(0)).mockReturnValueOnce(npm_result(1))

		expect(() => theme_launch_steps.run_steps(['trust', 'release'], CONTEXT)).toThrow(
			/Publisher: GitHub Actions\n {2}Organization or user: someone\n {2}Repository: josh-theme-sample\n {2}Workflow filename: publish\.yml\n {2}Environment name: empty\n[\s\S]*"npm publish" checked[\s\S]*Set up connection[\s\S]*pnpm josh theme:launch/u,
		)
		expect(start_exec.run_local).not.toHaveBeenCalled()
	})

	it('stops before any npm call when package.json names no GitHub repository', () => {
		expect(() => theme_launch_steps.run_steps(['trust'], { ...CONTEXT, slug: undefined })).toThrow(
			/no GitHub repository\.url, which npm trust needs/u,
		)
		expect(execaSync).not.toHaveBeenCalled()
	})
})

// The options the last execaSync call was given; the call is read as a plain argument list, since the
// mocked type keeps only execa's two-argument overload.
function last_options(): Record<string, unknown> {
	const call: ReadonlyArray<unknown> = vi.mocked(execaSync).mock.calls.at(-1) ?? []
	const options = call.at(OPTIONS_INDEX)

	return typeof options === 'object' && options !== null ? { ...options } : {}
}

function last_cwd(): unknown {
	return last_options()['cwd']
}

// What safe-chain's `pnpm` function hands its child while the registry proxy runs.
const SAFE_CHAIN_PROXY = 'http://127.0.0.1:52123'
const SAFE_CHAIN_CA = '/home/someone/.safe-chain/ca-bundle.pem'

function stub_safe_chain_environment(): void {
	vi.stubEnv('HTTPS_PROXY', SAFE_CHAIN_PROXY)
	vi.stubEnv('GLOBAL_AGENT_HTTP_PROXY', SAFE_CHAIN_PROXY)
	vi.stubEnv('NODE_EXTRA_CA_CERTS', SAFE_CHAIN_CA)
}

function last_environment(): Record<string, unknown> {
	const { env } = last_options()

	return typeof env === 'object' && env !== null ? { ...env } : {}
}

describe('theme_launch_steps.without_safe_chain_proxy', () => {
	it("drops safe-chain's proxy and CA bundle and keeps the rest", () => {
		const environment = {
			HTTPS_PROXY: SAFE_CHAIN_PROXY,
			GLOBAL_AGENT_HTTP_PROXY: SAFE_CHAIN_PROXY,
			NODE_EXTRA_CA_CERTS: SAFE_CHAIN_CA,
			PATH: '/usr/bin',
		}

		expect(theme_launch_steps.without_safe_chain_proxy(environment)).toEqual({ PATH: '/usr/bin' })
	})

	it("keeps a proxy of the person's own, which safe-chain's twin variable does not mark", () => {
		const environment = { HTTPS_PROXY: 'http://proxy.example:8080', NODE_EXTRA_CA_CERTS: '/ca.pem' }

		expect(theme_launch_steps.without_safe_chain_proxy(environment)).toEqual(environment)
	})
})

describe('theme_launch_steps.run_steps — browser web-auth under safe-chain', () => {
	afterEach(() => {
		vi.unstubAllEnvs()
	})

	it.each([
		['login', ['login']],
		['publish', ['publish', '--access', 'public']],
	] as const)('spawns pnpm %s without the proxy env', (step, args) => {
		stub_safe_chain_environment()
		theme_launch_steps.run_steps([step], CONTEXT)

		expect(vi.mocked(execaSync).mock.calls.at(-1)?.slice(0, OPTIONS_INDEX)).toEqual(['pnpm', args])
		expect(last_options()).toMatchObject({ cwd: ROOT, stdio: 'inherit', extendEnv: false })
		expect(last_environment()).not.toHaveProperty('HTTPS_PROXY')
		expect(last_environment()).not.toHaveProperty('GLOBAL_AGENT_HTTP_PROXY')
		expect(last_environment()).not.toHaveProperty('NODE_EXTRA_CA_CERTS')
		expect(start_exec.run_local).not.toHaveBeenCalled()
	})

	it("runs npm's browser login without the proxy env", () => {
		stub_safe_chain_environment()
		vi.mocked(execaSync).mockReturnValueOnce(npm_result(0))

		theme_launch_steps.npm_outside_project(['login'], true)

		expect(last_options()).toMatchObject({
			stdio: ['inherit', 'inherit', ['pipe', 'inherit']],
			extendEnv: false,
		})
		expect(last_environment()).not.toHaveProperty('HTTPS_PROXY')
		expect(last_environment()).not.toHaveProperty('NODE_EXTRA_CA_CERTS')
	})
})

describe('theme_launch_steps.npm_outside_project', () => {
	it('removes its empty directory after the npm call', () => {
		vi.mocked(execaSync).mockReturnValueOnce(npm_result(0))

		theme_launch_steps.npm_outside_project(['whoami'], false)
		const directory = last_cwd()

		expect(typeof directory).toBe('string')
		expect(existsSync(String(directory))).toBe(false)
	})
})
