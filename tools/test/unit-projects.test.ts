import { existsSync } from 'node:fs'
import path from 'node:path'
import { agent_headless } from '#scripts/agent/agent-headless'
import { agent_role_profile } from '#scripts/agent/agent-role-profile'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import { RETRY_PENDING_KEY, RETRY_PENDING_VALUE } from '#scripts/gh/git-gh-comments-unreadable'
import { GIT_BINARY_KEY } from '#scripts/git/constants'
import { agent_session_environment } from '#scripts/josh/agent-session-environment'
import { platform_temporary } from '#scripts/josh/platform-temporary'
import { lane_child_mark_keys } from '#scripts/lane/lane-child-mark-keys'
import { review_pair } from '#scripts/review/review-pair'
import { run_board_theme } from '#scripts/run/board/theme/run-board-theme'
import { run_board_theme_addon_find } from '#scripts/run/board/theme/run-board-theme-addon-find'
import { run_headless_keys } from '#scripts/run/headless/run-headless-keys'
import { run_ship_detach } from '#scripts/run/ship/run-ship-detach'
import { run_startup } from '#scripts/run/startup/run-startup'
import { test_read_trace } from '#scripts/test/test-read-trace'
import { PURE_FILES } from '#tools/test/pure-files'
import { GUARD_LOG_KEY } from '#tools/test/unit-guard-environment'
import { unit_projects, type UnitProject } from '#tools/test/unit-projects'
import { VITEST_INCLUDE_GLOBS } from '#tools/test/vitest-include-globs'
import { afterEach, describe, expect, it, vi } from 'vitest'

const {
	DEPENDENCY_OPTIMIZER,
	INHERITED_JOSH_KEYS,
	ISOLATED_PROJECT,
	MACHINE_GUARD,
	MAIN_EXCLUDE,
	OPTIMIZED_DEPENDENCIES,
	PURE_PROJECT,
	READ_RECORDER,
	SOUND_GUARD,
	STATE_GUARD,
	STDOUT_GUARD,
	TELEGRAM_GUARD,
	TEST_FILE_ENVIRONMENT,
	UNIT_LOCALE,
	UNIT_PROJECTS,
	unit_environment,
	unit_projects_for,
} = unit_projects

function project(name: string): UnitProject['test'] {
	const found = UNIT_PROJECTS.find((entry) => entry.test.name === name)

	if (found === undefined) throw new Error(`no ${name} project`)

	return found.test
}

// isolate:false is the only reason the split exists; if the pure project ever runs isolated the whole
// change is a no-op that still pays two projects' startup, and if the isolated project runs
// isolate:false a state-mutating test could pass here and fail in CI.
describe('the unit suite splits into a pure and an isolated project', () => {
	it('runs exactly the two projects', () => {
		expect(UNIT_PROJECTS.map((entry) => entry.test.name)).toEqual([PURE_PROJECT, ISOLATED_PROJECT])
	})

	it('runs the pure project without per-file isolation', () => {
		expect(project(PURE_PROJECT).isolate).toBe(false)
	})

	it('keeps the isolated project isolated', () => {
		expect(project(ISOLATED_PROJECT).isolate).toBe(true)
	})
})

// The green condition is identical to the single-project suite only if every included test file lands
// in exactly one project: the pure project runs the classifier's list, and the isolated project runs
// the main globs with that same list excluded, so their union is every included file bar the
// packed-consumer smoke test and nothing runs twice.
describe('the two projects partition the suite without gaps or overlap', () => {
	it('runs the classifier list as the pure project', () => {
		expect(project(PURE_PROJECT).include).toEqual([...PURE_FILES])
	})

	it('runs the main globs as the isolated project', () => {
		expect(project(ISOLATED_PROJECT).include).toEqual([...VITEST_INCLUDE_GLOBS])
	})

	it('excludes every pure file from the isolated project so nothing runs twice', () => {
		for (const file of PURE_FILES) {
			expect(project(ISOLATED_PROJECT).exclude, `${file} runs in both projects`).toContain(file)
		}
	})

	// joshuafolkken/kit#5105: vitest applies a command line's `--exclude` to the root config alone.
	it('adds a command line --exclude to both projects, and nothing without one', () => {
		const excluded = 'tools/test/heavy.test.ts'
		const narrowed = unit_projects_for(['vitest', 'related', '--exclude', excluded, '--run'])

		for (const entry of narrowed) expect(entry.test.exclude).toContain(excluded)

		for (const entry of unit_projects_for(['vitest', 'run'])) {
			expect(entry.test.exclude).not.toContain(excluded)
		}
	})

	it('keeps the packed-consumer smoke test out of both projects', () => {
		expect(project(PURE_PROJECT).include).not.toContain(MAIN_EXCLUDE[0])
		expect(project(ISOLATED_PROJECT).exclude).toEqual(expect.arrayContaining([...MAIN_EXCLUDE]))
	})
})

// Both `globalSetup` entries and `coverage` are read once at the root, so the projects must carry the
// per-run env and timeout themselves or a project would silently run with vitest's defaults.
describe('each project carries the per-run environment and timeout', () => {
	it.each([PURE_PROJECT, ISOLATED_PROJECT])('preserves file-level spies in %s', (name) => {
		expect(project(name).restoreMocks).toBe(false)
	})

	it.each([PURE_PROJECT, ISOLATED_PROJECT])(
		'clears mock history before each test in %s',
		(name) => {
			expect(project(name).clearMocks).toBe(true)
		},
	)

	it.each([PURE_PROJECT, ISOLATED_PROJECT])('gives %s the session env and timeout', (name) => {
		expect(project(name).env['CLAUDE_CODE_SESSION_ID']).toBe('vitest-session')
		expect(project(name).testTimeout).toBeGreaterThan(0)
	})

	// joshuafolkken/kit#2436: a package-manager wrapper's loopback proxy would otherwise reach every
	// suite that asserts what a `gh` spawn receives, passing in CI and failing on a wrapped machine.
	it.each([PURE_PROJECT, ISOLATED_PROJECT])('blanks every proxy spelling for %s', (name) => {
		const { env } = project(name)

		for (const key of agent_session_environment.PROXY_KEYS) expect(env[key]).toBe('')
		expect(env[agent_session_environment.PROXY_CERTIFICATE_KEY]).toBe('')
	})

	// joshuafolkken/kit#3419: a supervisor outliving its session would otherwise record a gone owner on
	// every fixture's hold, which then reads back as stale.
	it.each([PURE_PROJECT, ISOLATED_PROJECT])('blanks the agent session pid for %s', (name) => {
		expect(project(name).env[agent_session_environment.AGENT_PID_KEY]).toBe('')
	})
})

// joshuafolkken/kit#5029: the supervisor's retry-pending mark reached the gate's run alone, so a test
// green in the lane's `test:related` went red in the ship's gate.
describe('the unit environment blanks inherited ship and lane marks without a list', () => {
	afterEach(() => {
		vi.unstubAllEnvs()
		vi.resetModules()
	})

	it('builds the projects env from the environment the config process inherits', async () => {
		vi.stubEnv(RETRY_PENDING_KEY, RETRY_PENDING_VALUE)
		vi.resetModules()
		const loaded = await import('#tools/test/unit-projects')

		expect(loaded.unit_projects.ENV[RETRY_PENDING_KEY]).toBe('')
	})

	it('blanks a ship mark it has no entry for, by its prefix alone', () => {
		expect(unit_environment({ JOSH_SHIP_FUTURE_MARK: '1' })['JOSH_SHIP_FUTURE_MARK']).toBe('')
	})
})

// joshuafolkken/kit#8769: a hand-kept list of blanked keys let every `JOSH_*` key it missed reach the
// suite from a developer's shell, so a test could pass locally and fail in CI, which has none of them.
describe('the unit environment blanks every inherited JOSH_ key the allow-list does not keep', () => {
	// The keys earlier leaks named one at a time (#2456, #3623, #5029, #5863, #6902, #7035, #7309, #7509,
	// #8214), each read from its owner so a renamed key still has to start with `JOSH_` to stay covered.
	const NAMED_MARKS: ReadonlyArray<string> = [
		RETRY_PENDING_KEY,
		run_ship_detach.SUPERVISED_KEY,
		agent_role_profile.HANDED_PROVIDER_KEY,
		agent_session_role.KEY,
		review_pair.PAIRED_ENV,
		run_startup.ENVIRONMENT_KEY,
		run_board_theme.THEME_ENV,
		agent_headless.KEY,
		...run_headless_keys.MARK_KEYS,
		...lane_child_mark_keys.MARK_KEYS,
		...agent_role_profile.PROFILE_KEYS,
	]
	const UNLISTED = ['JOSH_BOARD_ICONS', 'JOSH_SESSION_LANG', 'JOSH_NEW_KEY', 'JOSH_MODEL']

	it.each([...NAMED_MARKS, ...UNLISTED])('blanks an inherited %s', (key) => {
		expect(unit_environment({ [key]: RETRY_PENDING_VALUE })[key]).toBe('')
	})

	it('turns every inherited switch and mark off for its reader', () => {
		const environment = unit_environment(Object.fromEntries(NAMED_MARKS.map((key) => [key, '1'])))

		expect(review_pair.is_enabled(environment)).toBe(false)
		expect(agent_headless.is_headless(environment)).toBe(false)
		expect(run_board_theme.choose([], environment)?.theme).toBeUndefined()
	})

	it('leaves no launcher headless mark in a test process', () => {
		const MARKS: ReadonlyArray<string> = [agent_headless.KEY, ...run_headless_keys.MARK_KEYS]

		expect(MARKS.filter((key) => (process.env[key] ?? '') !== '')).toStrictEqual([])
	})
})

describe('the unit environment keeps the machinery keys and pins the rest it sets', () => {
	it('keeps exactly the keys the unit-test machinery hands its workers', () => {
		expect([...INHERITED_JOSH_KEYS]).toStrictEqual([
			GIT_BINARY_KEY,
			platform_temporary.TEMP_ROOT_KEY,
			GUARD_LOG_KEY,
			test_read_trace.RECORD_DIRECTORY_KEY,
			test_read_trace.ROOT_KEY,
		])
	})

	it('leaves every allow-listed key out, so the value the machinery sets reaches the workers', () => {
		const inherited = Object.fromEntries([...INHERITED_JOSH_KEYS].map((key) => [key, '/run']))
		const environment = unit_environment(inherited)

		for (const key of INHERITED_JOSH_KEYS) expect(Object.hasOwn(environment, key)).toBe(false)
	})

	it('pins the GitHub transport over an inherited one', () => {
		const key = 'JOSH_GH_TRANSPORT'

		expect(unit_environment({ [key]: 'auto' })[key]).toBe('graphql')
	})

	it('leaves a key outside the JOSH_ namespace it does not pin alone', () => {
		expect(Object.hasOwn(unit_environment({ HOME: '/home/dev' }), 'HOME')).toBe(false)
	})
})

// joshuafolkken/kit#7509: the drain's flush pushed under the live run's startup scope, so the pre-push
// unit run added it to every captured `pnpm josh` spawn and josh-run.test.ts failed there alone.
describe('the unit environment blanks the live run startup scope', () => {
	const LIVE_SCOPE = JSON.stringify({
		run: '/repo/.git:2026-11-14T05:24:31.627Z',
		attempt: '1',
		span: 'b6d1a2f0-7c1e-4d55-9a37-1f0e2c4b8a90',
		destination: '/repo/.git/josh/startup-ledger',
	})

	afterEach(() => {
		vi.unstubAllEnvs()
	})

	it('leaves run_startup no scope to hand a spawned step', () => {
		vi.stubEnv(run_startup.ENVIRONMENT_KEY, LIVE_SCOPE)
		expect(run_startup.environment()).not.toStrictEqual({})

		const environment = unit_environment({ [run_startup.ENVIRONMENT_KEY]: LIVE_SCOPE })

		for (const [key, value] of Object.entries(environment)) vi.stubEnv(key, value)

		expect(run_startup.environment()).toStrictEqual({})
	})

	it('leaves no startup scope in a test process', () => {
		expect(process.env[run_startup.ENVIRONMENT_KEY] ?? '').toBe('')
	})
})

// joshuafolkken/kit#8214: a session exporting `JOSH_BOARD_THEME=wargames` restyled the frames the
// run:board CLI suites compare, so they failed there alone.
describe('the unit environment blanks the board theme', () => {
	it('turns an inherited board theme off', () => {
		const environment = unit_environment({ [run_board_theme.THEME_ENV]: 'wargames' })

		expect(environment[run_board_theme.THEME_ENV]).toBe('')
		expect(run_board_theme.choose([], environment)?.theme).toBeUndefined()
		// joshuafolkken/kit#8917: the alias is read as its value.
		expect(run_board_theme.choose([], { [run_board_theme.THEME_ENV]: 'wargames' })?.theme).toBe(
			'wopr',
		)
	})

	it('leaves no board theme in a test process', () => {
		expect(process.env[run_board_theme.THEME_ENV] ?? '').toBe('')
	})
})

// A `josh-theme-*` repository beside a developer's checkout joined kit's themes and failed the theme
// list, demo footer and golden suites on that machine alone.
describe('the unit environment pins theme add-on discovery', () => {
	const { ROOT_ENV } = run_board_theme_addon_find
	const INHERITED_ROOT = '/home/dev/kit'

	it('pins the root over an inherited one, to a project whose parent does not exist', () => {
		const root = unit_environment({ [ROOT_ENV]: INHERITED_ROOT })[ROOT_ENV] ?? ''

		expect(root).not.toBe(INHERITED_ROOT)
		expect(existsSync(path.dirname(root))).toBe(false)
	})

	it('finds no add-on in a test process', () => {
		expect(run_board_theme_addon_find.find(new Map()).kept).toStrictEqual([])
	})
})

// joshuafolkken/kit#8684: a snapshot drawing local time was recorded green on a +0700 machine and failed
// in CI, which runs in UTC.
describe('the unit environment pins the time zone to UTC', () => {
	it.each([PURE_PROJECT, ISOLATED_PROJECT])('pins TZ for %s', (name) => {
		expect(project(name).env['TZ']).toBe('UTC')
	})

	it('pins UTC over an inherited zone', () => {
		expect(unit_environment({ TZ: 'Asia/Bangkok' })['TZ']).toBe('UTC')
	})

	it('draws local time in UTC in a test process', () => {
		expect(process.env['TZ']).toBe('UTC')
		expect(new Date(0).getHours()).toBe(0)
	})
})

// joshuafolkken/kit#8772: a shell's `ja_JP.UTF-8` reached `Intl` in the workers, which CI never sees.
describe('the unit environment pins the locale', () => {
	const japanese = 'ja_JP.UTF-8'
	const shell = { LANG: japanese, LC_ALL: japanese, LC_TIME: japanese, LANGUAGE: 'ja' }

	it.each([PURE_PROJECT, ISOLATED_PROJECT])('pins LANG and LC_ALL for %s', (name) => {
		expect(project(name).env['LANG']).toBe(UNIT_LOCALE)
		expect(project(name).env['LC_ALL']).toBe(UNIT_LOCALE)
	})

	it('pins the locale over an inherited Japanese one', () => {
		expect(unit_environment(shell)).toMatchObject({ LANG: UNIT_LOCALE, LC_ALL: UNIT_LOCALE })
	})

	it('blanks the inherited LC_* and LANGUAGE keys', () => {
		expect(unit_environment(shell)).toMatchObject({ LC_TIME: '', LANGUAGE: '' })
	})

	// The default locale is fixed when the worker process starts, so this holds only if the pin reached
	// the worker's spawn — whatever the shell that ran Vitest exported.
	it('starts the test process in the pinned locale', () => {
		expect(process.env['LC_ALL']).toBe(UNIT_LOCALE)
		expect(new Intl.DateTimeFormat().resolvedOptions().locale).toBe('en-US')
	})
})

// joshuafolkken/kit#4301: execa and zod were the suite's two largest import costs, paid again by every
// isolated file; an optimizer without them would silently pay them again.
describe('the dependency optimizer pre-bundles the packages most test files load', () => {
	it('pre-bundles execa and zod', () => {
		const { ssr } = DEPENDENCY_OPTIMIZER.optimizer

		expect(ssr.enabled).toBe(true)
		expect(ssr.include).toEqual([...OPTIMIZED_DEPENDENCIES])
		expect(ssr.include).toEqual(expect.arrayContaining(['execa', 'zod']))
	})

	// A project carrying `deps` (the optimizer) resolves a Vite server of its own instead of sharing the
	// root's, so the optimizer belongs to the root config alone.
	it.each([PURE_PROJECT, ISOLATED_PROJECT])('leaves deps off the %s project', (name) => {
		expect(Object.hasOwn(project(name), 'deps')).toBe(false)
	})
})

// The state guard belongs to the pure project alone: isolate:false is the only run a leaked branch or
// dirty tree reaches a sibling in, and adding it to the isolated project would fail on a state-mutating
// impure test the single-project suite always tolerated.
describe('the state guard is scoped to the pure project', () => {
	it('runs the state guard on the pure project', () => {
		expect(project(PURE_PROJECT).globalSetup).toEqual([...STATE_GUARD])
	})

	it('leaves the isolated project the guards it always had', () => {
		expect(project(ISOLATED_PROJECT).globalSetup).toEqual([])
	})
})

// joshuafolkken/kit#2296: the stdout guard must run inside every worker of both projects, so a
// fixture's direct stream write never leaks into `pnpm josh test:unit`'s output. joshuafolkken/kit#2494
// puts the Telegram guard beside it, since it wraps each worker's own `fetch`, and joshuafolkken/kit#3415
// the machine guard, since it replaces each worker's own machine reading, and joshuafolkken/kit#9094
// the sound guard, since it replaces each worker's own sound player spawner. joshuafolkken/kit#7638
// names each worker's running test file for the network guard's record, and joshuafolkken/kit#4065
// adds the test-read recorder after them, since a whole-suite run records from every worker.
describe('the per-worker guards run on both projects', () => {
	it.each([PURE_PROJECT, ISOLATED_PROJECT])('sets up every worker guard on %s', (name) => {
		expect(project(name).setupFiles).toEqual([
			...STDOUT_GUARD,
			...TELEGRAM_GUARD,
			...SOUND_GUARD,
			...MACHINE_GUARD,
			...TEST_FILE_ENVIRONMENT,
			...READ_RECORDER,
		])
	})
})
