import { existsSync } from 'node:fs'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { start_exec } from '#scripts/init/start-exec'
import { package_manifest } from '#scripts/lib/package-manifest'
import { wait_line } from '#scripts/lib/wait-line'
import { propagate_targets } from '#scripts/propagate/propagate-targets'
import { repo_write } from '#scripts/repo/repo-write'
import { npm_registry } from '#scripts/version/npm-registry'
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
	is_main_protected: false,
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
	vi.spyOn(wait_line, 'during').mockImplementation(async (_label, work) => await work())
	vi.spyOn(npm_registry, 'read_public_listing').mockReturnValue({ kind: 'listed' })
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('theme_launch_steps.run_steps', () => {
	it('fast-forwards main to the wip branch after switching to main', async () => {
		await theme_launch_steps.run_steps(['merge_wip'], CONTEXT)

		expect(git_calls()).toEqual([SWITCH_MAIN, 'merge --ff-only wip/sample'])
	})

	it('commits the kit release on a detached HEAD and fast-forwards main to it', async () => {
		await theme_launch_steps.run_steps(['kit_release'], CONTEXT)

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

	// What the apply writes is `repo-write.test.ts`'s.
	it('applies the additive repository settings through the shared writer', async () => {
		vi.spyOn(repo_write, 'apply_here').mockReturnValue(0)

		await theme_launch_steps.run_steps(['settings'], CONTEXT)

		expect(repo_write.apply_here).toHaveBeenCalledWith(ROOT, 'additive')
	})

	it('stops at the settings step when a write failed', async () => {
		vi.spyOn(repo_write, 'apply_here').mockReturnValue(1)

		await expect(theme_launch_steps.run_steps(['settings'], CONTEXT)).rejects.toThrow(
			/stopped at: Apply the repository settings[\s\S]*repository-settings write failed/u,
		)
	})
})

describe('theme_launch_steps.run_steps — npm trust already set', () => {
	// The registry's answer seen 2026-12-16 after the npmjs.com form had set the same publisher.
	it('counts the 409 of a configuration already set as done and goes on to release', async () => {
		const conflict = [
			'npm error code E409',
			'npm error 409 Conflict - POST https://registry.npmjs.org/-/package/…/trust',
			'- a trusted publisher configuration that a token could also match already exists',
		].join('\n')

		vi.mocked(execaSync)
			.mockReturnValueOnce(npm_result(0))
			.mockReturnValueOnce(npm_result(1, conflict))
		await theme_launch_steps.run_steps(['trust', 'release'], CONTEXT)

		expect(vi.mocked(start_exec.run_local).mock.calls[0]?.[1]).toEqual(['josh', 'release'])
	})

	it('runs npm trust with stdin and stdout on the terminal, for its browser 2FA', async () => {
		vi.mocked(execaSync).mockReturnValue(npm_result(0))
		await theme_launch_steps.run_steps(['trust'], CONTEXT)

		expect(execaSync).toHaveBeenLastCalledWith(
			'npm',
			expect.arrayContaining(['trust', 'github']),
			expect.objectContaining({ stdio: ['inherit', 'inherit', ['pipe', 'inherit']] }),
		)
	})
})

describe('theme_launch_steps.run_steps — the kit peer floor', () => {
	it('installs kit without --save-peer and writes an open >= peer floor', async () => {
		await theme_launch_steps.run_steps(['kit_release'], CONTEXT)
		const sent = vi.mocked(execaSync).mock.calls.map((call) => JSON.stringify(call[1]))
		const floor = ['pkg', 'set', 'peerDependencies["@joshuafolkken/kit"]=>=1.3.0']

		expect(vi.mocked(start_exec.run_local).mock.calls[0]?.[1]).not.toContain('--save-peer')
		expect(sent).toEqual([JSON.stringify(floor)])
		expect(sent.join(',')).not.toContain('^')
	})
})

describe('theme_launch_steps.run_steps — a failed step', () => {
	it('stops with the progress report', async () => {
		vi.mocked(execaSync).mockImplementationOnce(() => {
			throw new Error('E403 publish refused')
		})

		await expect(theme_launch_steps.run_steps(['push', 'publish'], CONTEXT)).rejects.toThrow(
			/stopped at: Publish[\s\S]*Completed: Push main[\s\S]*Cause: E403 publish refused/u,
		)
	})
})

const PUBLISHED_VERSION = '0.1.0'

function stub_version(): void {
	vi.spyOn(package_manifest, 'read_manifest_if_valid').mockReturnValue({
		version: PUBLISHED_VERSION,
	})
}

// `pnpm publish` exited 0, yet npm answered 404 for many minutes after (seen 2026-12-18).
describe('theme_launch_steps.run_steps — publish waits for the registry', () => {
	afterEach(() => {
		vi.unstubAllEnvs()
	})

	it('ends once npm lists the published version', async () => {
		stub_version()
		await theme_launch_steps.run_steps(['publish'], CONTEXT)

		expect(npm_registry.read_public_listing).toHaveBeenCalledWith(
			STATE.package_name,
			PUBLISHED_VERSION,
		)
	})

	it('stops with the cause when npm never lists the version within the wait', async () => {
		stub_version()
		vi.stubEnv('JOSH_RELEASE_NPM_TIMEOUT_SECONDS', '1')
		vi.mocked(npm_registry.read_public_listing).mockReturnValue({ kind: 'absent' })

		await expect(theme_launch_steps.run_steps(['publish', 'sync'], CONTEXT)).rejects.toThrow(
			/stopped at: Publish[\s\S]*pnpm publish exited 0, yet npm never listed @someone\/josh-theme-sample@0\.1\.0/u,
		)
	})

	it('names the failed registry read, not absence, when every read fails within the wait', async () => {
		stub_version()
		vi.stubEnv('JOSH_RELEASE_NPM_TIMEOUT_SECONDS', '1')
		vi.mocked(npm_registry.read_public_listing).mockReturnValue({
			kind: 'unreadable',
			reason: 'HTTP 503',
		})

		await expect(theme_launch_steps.run_steps(['publish'], CONTEXT)).rejects.toThrow(
			/the npm registry read for @someone\/josh-theme-sample@0\.1\.0 kept failing \(HTTP 503\)/u,
		)
	})
})

// A sync run before npm listed the package left its files uncommitted, and the re-run's dirty-tree
// refusal stopped the resume (seen 2026-12-18).
describe('theme_launch_steps.run_steps — sync before npm lists the package', () => {
	it.each([
		[{}, /npm has no version of @someone\/josh-theme-sample: the publish never reached/u],
		[
			{ [PUBLISHED_VERSION]: '2026-12-18T02:48:31.250Z' },
			/npm carries .* but does not list it yet/u,
		],
	])('writes nothing and names the cause (releases %j)', async (times, cause) => {
		vi.spyOn(npm_registry, 'published_package_name').mockReturnValue(undefined)
		vi.spyOn(npm_registry, 'read_release_times').mockReturnValue(times)

		await expect(theme_launch_steps.run_steps(['sync'], CONTEXT)).rejects.toThrow(cause)
		expect(start_exec.run_local).not.toHaveBeenCalled()
	})

	it('stops on a failed registry read instead of reading it as never published', async () => {
		vi.spyOn(npm_registry, 'published_package_name').mockReturnValue(undefined)
		vi.spyOn(npm_registry, 'read_release_times').mockImplementation((_name, failure) => {
			if (failure === 'throw_unless_absent') throw new Error('registry down')

			return undefined
		})

		await expect(theme_launch_steps.run_steps(['sync'], CONTEXT)).rejects.toThrow(/registry down/u)
		expect(start_exec.run_local).not.toHaveBeenCalled()
	})

	it('runs josh sync once npm lists the package', async () => {
		vi.spyOn(npm_registry, 'published_package_name').mockReturnValue(STATE.package_name)

		await expect(theme_launch_steps.run_steps(['sync'], CONTEXT)).rejects.toThrow(/wrote no/u)
		expect(vi.mocked(start_exec.run_local).mock.calls[0]?.[1]).toEqual(['josh', 'sync'])
	})
})

describe('theme_launch_steps.run_steps — npm trust fails', () => {
	it('stops before release with the npmjs.com form fields', async () => {
		vi.mocked(execaSync).mockReturnValueOnce(npm_result(0)).mockReturnValueOnce(npm_result(1))

		await expect(theme_launch_steps.run_steps(['trust', 'release'], CONTEXT)).rejects.toThrow(
			/Publisher: GitHub Actions\n {2}Organization or user: someone\n {2}Repository: josh-theme-sample\n {2}Workflow filename: publish\.yml\n {2}Environment name: empty\n[\s\S]*"npm publish" checked[\s\S]*Set up connection[\s\S]*pnpm josh theme:launch/u,
		)
		expect(start_exec.run_local).not.toHaveBeenCalled()
	})

	it('stops before any npm call when package.json names no GitHub repository', async () => {
		await expect(
			theme_launch_steps.run_steps(['trust'], { ...CONTEXT, slug: undefined }),
		).rejects.toThrow(/no GitHub repository\.url, which npm trust needs/u)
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

describe('theme_launch_steps.run_steps — browser web-auth under safe-chain', () => {
	afterEach(() => {
		vi.unstubAllEnvs()
	})

	it.each([
		['login', ['login']],
		['publish', ['publish', '--access', 'public']],
	] as const)('spawns pnpm %s without the proxy env', async (step, args) => {
		stub_safe_chain_environment()
		stub_version()
		await theme_launch_steps.run_steps([step], CONTEXT)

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
