import path from 'node:path'
import { PACKAGE_DIR } from '#scripts/init/init-paths'
import { resolve_tsx_runner } from '#scripts/josh/josh-logic'
import { shell_quote } from '#scripts/lib/shell-quote'
import { execaSync } from 'execa'
import { describe, expect, it, vi } from 'vitest'
import { build_upgrade_command, shell_upgrade_command } from './upgrade-shell-command'
import { create_version_command_config } from './version-command-config'
import { version_commands } from './version-commands'
import { fetch_latest_version } from './version-remote'
import { version_targets } from './version-targets'

vi.mock('execa', () => ({ execaSync: vi.fn() }))
vi.mock('#scripts/registry-migration/npm-acquisition', () => ({
	npm_acquisition: { is_project_npm: () => false },
}))
vi.mock('./version-remote', () => ({
	fetch_latest_version: vi.fn(),
	fetch_release_times: vi.fn(),
}))
vi.mock('./version-targets', () => ({
	version_targets: { read_global_version: vi.fn(), read_project_version: vi.fn() },
}))

const mocked_execa_sync = vi.mocked(execaSync)
const mocked_fetch_latest = vi.mocked(fetch_latest_version)
const mocked_read_global = vi.mocked(version_targets.read_global_version)
const mocked_read_project = vi.mocked(version_targets.read_project_version)

type ExecaSyncResult = ReturnType<typeof execaSync>

function fake_sync_result(exit_code: number | undefined): ExecaSyncResult {
	const result = { exitCode: exit_code }

	return result as unknown as ExecaSyncResult
}

function fake_failed_result(fields: {
	isTerminated: boolean
	shortMessage?: string
}): ExecaSyncResult {
	const result = { exitCode: undefined, ...fields }

	return result as unknown as ExecaSyncResult
}

const SHADOW_WARNING = '⚠ PATH shadowing'
const KIT_PACKAGE = '@joshuafolkken/kit'

function config_with(
	overrides: Partial<{ self_directory: string; resolve_warning: () => string | undefined }>,
): ReturnType<typeof create_version_command_config> {
	return create_version_command_config({
		package_name: KIT_PACKAGE,
		versions_endpoint: '/users/joshuafolkken/packages/npm/kit/versions?per_page=1',
		...overrides,
	})
}

const SPAWN_OPTIONS = {
	stdio: 'inherit',
	reject: false,
	timeout: expect.any(Number) as number,
}

describe('version_commands.run_upgrade_command', () => {
	it('runs the consumer command through sh -c and returns its exit code', () => {
		const upgrade_command = 'npm i -g pkg'

		mocked_execa_sync.mockReturnValue(fake_sync_result(0))

		expect(version_commands.run_upgrade_command(shell_upgrade_command(upgrade_command))).toBe(0)
		expect(mocked_execa_sync).toHaveBeenCalledWith('sh', ['-c', upgrade_command], SPAWN_OPTIONS)
	})

	it('runs a kit-built command as argument vectors, never through a shell', () => {
		const command = build_upgrade_command('1.0.0', true, config_with({}))

		mocked_execa_sync.mockReturnValue(fake_sync_result(0))
		version_commands.run_upgrade_command(command)

		expect(mocked_execa_sync).toHaveBeenNthCalledWith(
			2,
			'pnpm',
			['add', '-D', `${KIT_PACKAGE}@1.0.0`],
			SPAWN_OPTIONS,
		)
		expect(mocked_execa_sync.mock.calls.map(([file]) => file)).not.toContain('sh')
	})

	it('stops at the first failing step, as the && in its text says', () => {
		const command = build_upgrade_command('1.0.0', true, config_with({}))

		mocked_execa_sync.mockReturnValue(fake_sync_result(2))

		expect(version_commands.run_upgrade_command(command)).toBe(2)
		expect(mocked_execa_sync).toHaveBeenCalledTimes(1)
	})
})

describe('version_commands.run_upgrade_command when a step yields no exit code', () => {
	it('yields the failure code 1 for a timed-out step', () => {
		mocked_execa_sync.mockReturnValue(fake_failed_result({ isTerminated: true }))

		expect(version_commands.run_upgrade_command(shell_upgrade_command('cmd'))).toBe(1)
	})

	it('names the cause when a step cannot be spawned', () => {
		const error_spy = vi.spyOn(console, 'error').mockImplementation(vi.fn())
		const cause = 'spawnSync tsx ENOENT'

		mocked_execa_sync.mockReturnValue(
			fake_failed_result({ isTerminated: false, shortMessage: cause }),
		)

		expect(version_commands.run_upgrade_command(shell_upgrade_command('cmd'))).toBe(2)
		expect(error_spy).toHaveBeenCalledWith(`Failed to execute sh: ${cause}`)
		error_spy.mockRestore()
	})
})

describe('version_commands.run_all_upgrade_commands', () => {
	const commands = [shell_upgrade_command('a'), shell_upgrade_command('b')]

	it('returns 0 and runs no command for an empty list', () => {
		expect(version_commands.run_all_upgrade_commands([])).toBe(0)
		expect(mocked_execa_sync).not.toHaveBeenCalled()
	})

	it('runs every command and returns 0 when all succeed', () => {
		mocked_execa_sync.mockReturnValue(fake_sync_result(0))

		expect(version_commands.run_all_upgrade_commands(commands)).toBe(0)
		expect(mocked_execa_sync).toHaveBeenCalledTimes(2)
	})

	it('surfaces a non-zero exit code while still running every command', () => {
		const error_spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)

		mocked_execa_sync
			.mockReturnValueOnce(fake_sync_result(3))
			.mockReturnValueOnce(fake_sync_result(0))

		expect(version_commands.run_all_upgrade_commands(commands)).toBe(3)
		expect(mocked_execa_sync).toHaveBeenCalledTimes(2)
		expect(error_spy).toHaveBeenCalledWith(
			expect.stringContaining('successful steps remain applied'),
		)
		expect(error_spy).toHaveBeenCalledWith(expect.stringContaining('Failed: a'))
		error_spy.mockRestore()
	})
})

const KIT_STALE = '1.0.0'
const KIT_LATEST = '1.1.0'
// `format_target_status` pads the version to a fixed column before the staleness marker.
const STATUS_PAD_WIDTH = 12
const STATUS_GAP = ' '.repeat(STATUS_PAD_WIDTH - KIT_STALE.length)
const TSX_RUNNER = resolve_tsx_runner()
const TSX_TEXT = [TSX_RUNNER.executable, ...TSX_RUNNER.leading_arguments]
	.map((argument) => shell_quote.word(argument))
	.join(' ')

// kit declares no upstreams, so neither the no-op guard nor the post-upgrade outcome report may
// touch its output — this pins the whole rendered report, not just a fragment of it.
describe('version_commands.run_check for a package with no upstreams', () => {
	it('renders the unchanged dual report with both upgrade hints', () => {
		mocked_read_global.mockReturnValue(KIT_STALE)
		mocked_read_project.mockReturnValue(KIT_STALE)
		mocked_fetch_latest.mockReturnValue(KIT_LATEST)
		const info_spy = vi.spyOn(console, 'info').mockImplementation(() => undefined)

		version_commands.run_check(config_with({}))

		expect(String(info_spy.mock.calls[0]?.[0])).toBe(
			[
				KIT_PACKAGE,
				`  Global:  ${KIT_STALE}${STATUS_GAP}⚠ → ${KIT_LATEST}`,
				`  Project:  ${KIT_STALE}${STATUS_GAP}⚠ → ${KIT_LATEST}`,
				`  Latest:  ${KIT_LATEST}`,
				'',
				`Run: pnpm add -g --config.@joshuafolkken:registry=https://registry.npmjs.org/ ${KIT_PACKAGE}@${KIT_LATEST}`,
				`Run: node ${shell_quote.word(path.join(PACKAGE_DIR, 'dist/registry-migrate.mjs'))} ${KIT_LATEST} && pnpm add -D ${KIT_PACKAGE}@${KIT_LATEST} && ${TSX_TEXT} node_modules/${KIT_PACKAGE}/scripts/gh/fix-gh-packages.ts`,
			].join('\n'),
		)
		info_spy.mockRestore()
	})
})

describe('version_commands.run_upgrade for a package with no upstreams', () => {
	it('runs both scope commands and reports no upstream outcome', () => {
		mocked_read_global.mockReturnValue(KIT_STALE)
		mocked_read_project.mockReturnValue(KIT_STALE)
		mocked_fetch_latest.mockReturnValue(KIT_LATEST)
		mocked_execa_sync.mockReturnValue(fake_sync_result(0))
		const info_spy = vi.spyOn(console, 'info').mockImplementation(() => undefined)

		expect(version_commands.run_upgrade(config_with({}))).toBe(0)
		expect(mocked_execa_sync).toHaveBeenCalledTimes(4)
		expect(info_spy).not.toHaveBeenCalled()
		info_spy.mockRestore()
	})
})

describe('version_commands.build_extras', () => {
	it('omits the running binary when no self_dir is configured', () => {
		const extras = version_commands.build_extras(config_with({}))

		expect(extras.running).toBeUndefined()
	})

	it('includes the warning produced by the resolve_warning hook', () => {
		const extras = version_commands.build_extras(
			config_with({ resolve_warning: () => SHADOW_WARNING }),
		)

		expect(extras.warning).toBe(SHADOW_WARNING)
	})

	it('omits the warning when the resolve_warning hook returns undefined', () => {
		const extras = version_commands.build_extras(config_with({ resolve_warning: () => undefined }))

		expect(extras.warning).toBeUndefined()
	})
})
