import { createRequire } from 'node:module'
import path from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CI_KEY, playwright_config_fixture } from './playwright-config-fixture'

const CI_ON = '1'

const EXPECTED_MAX_FAILURES = 10
// A dead server must not be able to hide behind a cap so low that a real regression is truncated,
// nor so high that the cascade it exists to stop runs on for minutes.
const MIN_USEFUL_MAX_FAILURES = 5
const MAX_USEFUL_MAX_FAILURES = 20

const ENABLING_VALUES = ['1', 'true', 'yes', 'on', 'TRUE', 'Yes', 'ON', ' 1 ']
const DISABLING_VALUES = ['0', 'false', '', 'off', 'no', 'FALSE', 'Off', ' 0 ', 'maybe']

const CI_VALUES = ['true', '1', 'yes', 'on', 'woodpecker', ' TRUE ']
const NOT_CI_VALUES = ['0', 'false', 'no', 'off', '', ' FALSE ', '  ']

const DEV_COMMAND = 'node --run dev'
const PREVIEW_COMMAND = 'node --run build && node --run preview'
const DEV_PORT = 5173
const PREVIEW_PORT = 4173

async function load_max_failures(ci: string | undefined): Promise<number | undefined> {
	const { maxFailures: max_failures } = await playwright_config_fixture.import_config(ci, undefined)

	return max_failures
}

async function load_reuse_existing_server(
	ci: string | undefined,
	flag: string | undefined,
): Promise<boolean | undefined> {
	const web_server = await playwright_config_fixture.load_web_server(ci, flag)

	return web_server.reuseExistingServer
}

beforeEach(playwright_config_fixture.isolate_project)
afterEach(playwright_config_fixture.restore_project)
afterAll(playwright_config_fixture.remove_project)

// Both branches read one flag, so both are held to one table — running it twice is what proves the
// semantics are identical rather than merely similar.
// Regression guard for #775 (CI branch): env vars are strings, so the original `Boolean()` read
// turned PLAYWRIGHT_REUSE_SERVER=0 and =false into reuse, and a CI run binding to an already-running
// dev server makes app-kit's security-header E2E skip itself and still report green.
// Regression guard for #784 (local branch): it reused unconditionally on DEV_PORT — vite's default,
// hence the port every vite project takes first. Playwright then skipped its own dev server, derived
// baseURL from that port and ran the whole suite green against whatever foreign app was listening.
const REUSE_BRANCHES = [
	{ label: 'in CI', ci: CI_ON },
	{ label: 'outside CI', ci: undefined },
]

describe.each(REUSE_BRANCHES)(
	'playwright.config webServer reuseExistingServer $label',
	({ ci }) => {
		it.each(ENABLING_VALUES)('enables reuse for %j', async (value) => {
			expect(await load_reuse_existing_server(ci, value)).toBe(true)
		})

		it.each(DISABLING_VALUES)('disables reuse for %j', async (value) => {
			expect(await load_reuse_existing_server(ci, value)).toBe(false)
		})

		it('disables reuse when the flag is unset', async () => {
			expect(await load_reuse_existing_server(ci, undefined)).toBe(false)
		})
	},
)

// Regression guard for #777: the previous `Boolean(process.env['CI'])` read selected the CI branch
// for CI=0 and CI=false, so a developer opting out locally got build && preview on port 4173.
// The inverse predicate must still keep non-boolean provider values such as CI=woodpecker on CI.
describe('playwright.config CI branch selection', () => {
	it.each(CI_VALUES)('selects the CI webServer for CI=%j', async (value) => {
		const web_server = await playwright_config_fixture.load_web_server(value, undefined)

		expect(web_server.command).toBe(PREVIEW_COMMAND)
		expect(web_server.port).toBe(PREVIEW_PORT)
	})

	it.each(NOT_CI_VALUES)('selects the local webServer for CI=%j', async (value) => {
		const web_server = await playwright_config_fixture.load_web_server(value, undefined)

		expect(web_server.command).toBe(DEV_COMMAND)
		expect(web_server.port).toBe(DEV_PORT)
	})

	it('selects the local webServer when CI is unset', async () => {
		const web_server = await playwright_config_fixture.load_web_server(undefined, undefined)

		expect(web_server.command).toBe(DEV_COMMAND)
		expect(web_server.port).toBe(DEV_PORT)
	})
})

// Regression guard for #780: #777 fixed only what the config itself returns. Playwright's own
// modules read `process.env['CI']` with the bare truthiness it replaced, so a `CI=0` run stayed CI
// to them — the HTML reporter's `onExit` printed neither the failure auto-open nor the
// "To open last HTML report run:" hint, leaving the local run's report unreachable. The config now
// deletes the variable once it has judged the run local, and must still leave a real provider value
// such as CI=woodpecker intact.
describe('playwright.config CI env normalization', () => {
	it.each(NOT_CI_VALUES)('clears CI=%j so Playwright agrees the run is local', async (value) => {
		await playwright_config_fixture.import_config(value, undefined)

		expect(process.env[CI_KEY]).toBeUndefined()
	})

	it.each(CI_VALUES)('leaves CI=%j intact', async (value) => {
		await playwright_config_fixture.import_config(value, undefined)

		expect(process.env[CI_KEY]).toBe(value)
	})

	it('leaves CI unset when it was already unset', async () => {
		await playwright_config_fixture.import_config(undefined, undefined)

		expect(process.env[CI_KEY]).toBeUndefined()
	})
})

// Regression guard for #2386 / #2392: pnpm 11.27.1+ puts a terminal-less script in its own process
// group, so Playwright's teardown reached pnpm alone and the server survived holding the stdio pipes
// open. #2386 relied on pnpm relaying a SIGTERM graceful shutdown; #2392 removes pnpm from the chain
// instead, so the server shares Playwright's process group and the default SIGKILL reaches it. Both
// branches must therefore start without a package manager and carry no relay-tuned shutdown.
describe.each(REUSE_BRANCHES)('playwright.config webServer teardown $label', ({ ci }) => {
	it('starts the server without pnpm in between', async () => {
		const web_server = await playwright_config_fixture.load_web_server(ci, undefined)

		expect(web_server.command).not.toContain('pnpm')
	})

	it('relies on the default teardown instead of a graceful shutdown', async () => {
		const web_server = await playwright_config_fixture.load_web_server(ci, undefined)

		expect(web_server.gracefulShutdown).toBeUndefined()
	})
})

// Regression guard for #782: Playwright does not restart a webServer that exits mid-run, so an
// uncapped CI run turns the server's death into hundreds of identical ERR_CONNECTION_REFUSED
// failures — six minutes of runner time, and a failure list in which the real event is invisible.
describe('playwright.config CI failure cap', () => {
	it.each(CI_VALUES)('caps the failure count in CI for CI=%j', async (value) => {
		expect(await load_max_failures(value)).toBe(EXPECTED_MAX_FAILURES)
	})

	it.each(NOT_CI_VALUES)('leaves the run uncapped for CI=%j', async (value) => {
		expect(await load_max_failures(value)).toBeUndefined()
	})

	it('leaves the run uncapped when CI is unset', async () => {
		expect(await load_max_failures(undefined)).toBeUndefined()
	})

	it('keeps the cap high enough to report a real multi-test regression in full', async () => {
		const max_failures = await load_max_failures(CI_ON)

		expect(max_failures).toBeGreaterThanOrEqual(MIN_USEFUL_MAX_FAILURES)
		expect(max_failures).toBeLessThanOrEqual(MAX_USEFUL_MAX_FAILURES)
	})
})

// The config sits at the checkout root, two levels up from this file, and anchors its patterns there.
const CONFIG_ROOT = path.resolve(import.meta.dirname, '../..')
const FLUSH_TREE_E2E = path.join(
	CONFIG_ROOT,
	'.git/josh/observation-flush/tree/src/routes/security-headers.e2e.ts',
)
const PROJECT_E2E = path.join(CONFIG_ROOT, 'src/routes/security-headers.e2e.ts')

async function load_test_ignore(): Promise<ReadonlyArray<string | RegExp>> {
	const { testIgnore: test_ignore } = await playwright_config_fixture.import_config(
		undefined,
		undefined,
	)

	return [test_ignore ?? []].flat()
}

type FileMatcher = (file: string) => boolean

// Playwright's own matcher (it prefixes `**/` to a string pattern before minimatch), reached through
// `@playwright/test`'s resolution, so the assertion follows the matching Playwright actually does.
function load_playwright_matcher(): (patterns: ReadonlyArray<string | RegExp>) => FileMatcher {
	const playwright_require = createRequire(import.meta.resolve('@playwright/test'))
	const { createFileMatcher: create_file_matcher } = playwright_require('playwright/lib/util') as {
		createFileMatcher: (patterns: ReadonlyArray<string | RegExp>) => FileMatcher
	}

	return create_file_matcher
}

async function is_ignored(file: string): Promise<boolean> {
	const patterns = await load_test_ignore()

	return load_playwright_matcher()(patterns)(file)
}

// Regression guard for #7691: an interrupted observation flush retains its worktree under `.git`
// with its own `node_modules`, and the bare `testMatch` glob loaded its E2E files, requiring a
// second `@playwright/test` and failing every consumer's pre-push E2E.
describe('playwright.config testIgnore', () => {
	it('ignores E2E files inside a retained observation-flush worktree', async () => {
		expect(await is_ignored(FLUSH_TREE_E2E)).toBe(true)
	})

	it('still collects the project E2E files', async () => {
		expect(await is_ignored(PROJECT_E2E)).toBe(false)
	})

	// A run inside the flush worktree has `.git` in every path; only an anchored pattern leaves
	// that worktree's own E2E files collectable.
	it('anchors every pattern at the config directory', async () => {
		const patterns = await load_test_ignore()

		expect(patterns.length).toBeGreaterThan(0)
		for (const pattern of patterns) expect(String(pattern).startsWith(CONFIG_ROOT)).toBe(true)
	})
})
