import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const execa_sync_mock = vi.hoisted(() => vi.fn().mockReturnValue({ exitCode: 0 }))
const sync_mock = vi.hoisted(() => vi.fn())
const refresh_mock = vi.hoisted(() => vi.fn().mockReturnValue(0))
const write_mock = vi.hoisted(() => vi.fn())
const build_update_command_mock = vi.hoisted(() =>
	vi.fn().mockReturnValue(['pnpm', 'update', '--latest']),
)

const rm_mock = vi.hoisted(() => vi.fn())
const CACHE_DIRECTORY = vi.hoisted(() => 'cache-directory-fixture')

vi.mock('execa', () => ({ execaSync: execa_sync_mock }))
vi.mock('node:fs', () => ({
	readFileSync: vi.fn().mockReturnValue('{"pnpm":{"overrides":{}},"packageManager":"pnpm@11.0.9"}'),
	writeFileSync: write_mock,
	mkdtempSync: vi.fn().mockReturnValue(CACHE_DIRECTORY),
	rmSync: rm_mock,
}))
vi.mock('./safe-chain-version-update', () => ({
	safe_chain_version_update: { sync: sync_mock },
}))
vi.mock('./latest-notices', () => ({ latest_notices: { refresh: refresh_mock } }))
vi.mock('#scripts/overrides/overrides-files', () => ({
	overrides_files: {
		read_current_sources: vi.fn().mockReturnValue({ package_json: '{}', workspace_yaml: '' }),
		read_current_overrides: vi.fn().mockReturnValue({}),
	},
}))
vi.mock('#scripts/overrides/overrides-logic', () => ({
	overrides_check: {
		compare: vi.fn().mockReturnValue({ is_changed: false, added: [], removed: [], modified: [] }),
		describe_sources: vi.fn().mockReturnValue('no overrides found'),
		format_diff_lines: vi.fn().mockReturnValue([]),
		list_excluded_package_names: vi.fn().mockReturnValue([]),
		build_update_command: build_update_command_mock,
	},
}))

const { latest_update } = await import('./latest-update')

const PNPM = 'pnpm'
const UPDATE_ARGS = ['update', '--latest']
const FAILED_UPDATE_EXIT_CODE = 3

describe('latest_update.run — execaSync dispatch', () => {
	it('calls execaSync with the first argument as the command', () => {
		latest_update.run([PNPM, ...UPDATE_ARGS])

		expect(execa_sync_mock).toHaveBeenCalledWith(
			PNPM,
			UPDATE_ARGS,
			expect.objectContaining({ reject: false }),
		)
	})

	it('does nothing when arguments array is empty', () => {
		execa_sync_mock.mockClear()
		latest_update.run([])

		expect(execa_sync_mock).not.toHaveBeenCalled()
	})

	it('passes stdio inherit option to execaSync', () => {
		latest_update.run([PNPM, ...UPDATE_ARGS])

		expect(execa_sync_mock).toHaveBeenCalledWith(
			expect.any(String),
			expect.any(Array),
			expect.objectContaining({ stdio: 'inherit' }),
		)
	})

	it('returns the exit code from execaSync', () => {
		execa_sync_mock.mockReturnValueOnce({ exitCode: 42 })

		expect(latest_update.run([PNPM, ...UPDATE_ARGS])).toBe(42)
	})

	it('returns 1 when execaSync exitCode is absent', () => {
		execa_sync_mock.mockReturnValueOnce({})

		expect(latest_update.run([PNPM, ...UPDATE_ARGS])).toBe(1)
	})
})

describe('latest_update.build_update_commands', () => {
	beforeEach(() => {
		build_update_command_mock.mockReturnValue([PNPM, ...UPDATE_ARGS])
	})

	// The argument-less re-resolution stage is the one that reaches the indirect tiers a direct-only
	// `--latest` leaves pinned (joshuafolkken/kit#2200); it must run after the `--latest` stage.
	it('runs the all-tiers re-resolution stage after the --latest stage', () => {
		expect(latest_update.build_update_commands()).toEqual([
			[PNPM, ...UPDATE_ARGS],
			[PNPM, 'update'],
		])
	})

	it('still runs the re-resolution stage when every direct dep is overridden', () => {
		build_update_command_mock.mockReturnValue(undefined)

		expect(latest_update.build_update_commands()).toEqual([[PNPM, 'update']])
	})
})

describe('latest_update.run_update_stages', () => {
	beforeEach(() => {
		execa_sync_mock.mockReset()
		execa_sync_mock.mockReturnValue({ exitCode: 0 })
	})

	it('runs every stage in order and returns 0 when all succeed', () => {
		expect(
			latest_update.run_update_stages([
				[PNPM, ...UPDATE_ARGS],
				[PNPM, 'update'],
			]),
		).toBe(0)
		expect(execa_sync_mock).toHaveBeenCalledTimes(2)
	})

	it('stops at the first failing stage', () => {
		execa_sync_mock.mockReturnValueOnce({ exitCode: 5 })

		expect(
			latest_update.run_update_stages([
				[PNPM, ...UPDATE_ARGS],
				[PNPM, 'update'],
			]),
		).toBe(5)
		expect(execa_sync_mock).toHaveBeenCalledTimes(1)
	})
})

describe('latest_update.main — preinstall sync guard', () => {
	beforeEach(() => {
		sync_mock.mockReset()
		execa_sync_mock.mockReturnValue({ exitCode: 0 })
	})

	it('calls the safe-chain pin sync when update succeeds', () => {
		latest_update.main()

		expect(sync_mock).toHaveBeenCalledOnce()
	})

	it('skips preinstall sync when update fails', () => {
		execa_sync_mock.mockReturnValue({ exitCode: 1 })
		latest_update.main()

		expect(sync_mock).not.toHaveBeenCalled()
	})
})

// `josh latest` chains on this command's exit code, and `josh adopt` on `josh latest`'s: a failed
// update that exited zero went on to the audit, the gate and a pull request reported as a success.
describe('latest_update.main — exit code', () => {
	beforeEach(() => {
		process.exitCode = undefined
	})

	afterEach(() => {
		process.exitCode = undefined
	})

	it('fails the command with the failing stage exit code', () => {
		execa_sync_mock.mockReturnValue({ exitCode: FAILED_UPDATE_EXIT_CODE })
		latest_update.main()

		expect(process.exitCode).toBe(FAILED_UPDATE_EXIT_CODE)
	})

	it('leaves the exit code alone when the update succeeds', () => {
		execa_sync_mock.mockReturnValue({ exitCode: 0 })
		latest_update.main()

		expect(process.exitCode).toBeUndefined()
	})
})

// In kit, the notices follow the settled versions; a failed regeneration fails the command.
describe('latest_update.main — third-party notices', () => {
	beforeEach(() => {
		process.exitCode = undefined
		refresh_mock.mockReset()
		refresh_mock.mockReturnValue(0)
	})

	afterEach(() => {
		process.exitCode = undefined
	})

	it('regenerates the notices after a successful update, and never after a failed one', () => {
		execa_sync_mock.mockReturnValue({ exitCode: 0 })
		latest_update.main()

		expect(refresh_mock).toHaveBeenCalledOnce()
		refresh_mock.mockClear()
		execa_sync_mock.mockReturnValue({ exitCode: FAILED_UPDATE_EXIT_CODE })
		latest_update.main()

		expect(refresh_mock).not.toHaveBeenCalled()
	})

	it('fails the command when the regeneration fails', () => {
		execa_sync_mock.mockReturnValue({ exitCode: 0 })
		refresh_mock.mockReturnValue(1)
		latest_update.main()

		expect(process.exitCode).toBe(1)
	})
})

// Regression for joshuafolkken/kit#2805: a metadata cache written through safe-chain before a
// version aged in would hide that version until the cache expired, so every stage resolves against
// a cache directory created for this run alone, removed once the update is done.
describe('latest_update.main — fresh metadata cache', () => {
	beforeEach(() => {
		execa_sync_mock.mockReset()
		execa_sync_mock.mockReturnValue({ exitCode: 0 })
		rm_mock.mockReset()
		build_update_command_mock.mockReturnValue([PNPM, ...UPDATE_ARGS])
	})

	it('runs both update stages against the run-owned cache directory', () => {
		latest_update.main()

		const flag = `--config.cache-dir=${CACHE_DIRECTORY}`

		expect(execa_sync_mock).toHaveBeenNthCalledWith(
			1,
			PNPM,
			[...UPDATE_ARGS, flag],
			expect.any(Object),
		)
		expect(execa_sync_mock).toHaveBeenNthCalledWith(2, PNPM, ['update', flag], expect.any(Object))
	})

	it('removes the cache directory after the update', () => {
		latest_update.main()

		expect(rm_mock).toHaveBeenCalledWith(CACHE_DIRECTORY, { recursive: true, force: true })
	})
})

describe('latest_update.main — packageManager preservation', () => {
	beforeEach(() => {
		write_mock.mockReset()
		execa_sync_mock.mockReturnValue({ exitCode: 0 })
	})

	it('does not write package.json to strip packageManager field', () => {
		latest_update.main()

		const stripping_call = write_mock.mock.calls.find(([, content]) => {
			if (typeof content !== 'string') return false

			return !content.includes('packageManager')
		})

		expect(stripping_call).toBeUndefined()
	})
})
