import type { RusageReading } from '#scripts/run/board/run-board-usage-rusage'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lane_process_load } from './lane-process-load'

// joshuafolkken/kit#3874: load 93 with 1.6 lanes working, and nothing on record to say what made it —
// a load sample now carries the heaviest process kinds, read off `ps`'s command lines.

const execa = vi.hoisted(() => vi.fn(async (): Promise<{ stdout: string }> => ({ stdout: '' })))

vi.mock('execa', () => ({ execa }))

const KB_PER_MB = 1024
const BYTES_PER_MB = KB_PER_MB * KB_PER_MB
const VITEST_PID = 101
const WORKER_PID = 102
const ESLINT_PID = 103
const LISTING = [
	`${String(VITEST_PID)} ${String(512 * KB_PER_MB)} 150.0 node /repo/node_modules/.pnpm/vitest/vitest.mjs run`,
	`${String(WORKER_PID)} ${String(256 * KB_PER_MB)} 60.4 node /repo/node_modules/.pnpm/vitest/dist/workers/forks.js`,
	`${String(ESLINT_PID)} ${String(1024 * KB_PER_MB)} 90.0 node /repo/node_modules/eslint/bin/eslint.js .`,
	`104 ${String(64 * KB_PER_MB)} 2.0 node /repo/node_modules/tsx/dist/cli.mjs scripts/josh/josh.ts gate`,
	`105 ${String(2048 * KB_PER_MB)} 1.0 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome`,
	`106 ${String(16 * KB_PER_MB)} 0.5 /usr/bin/login`,
	`107 ${String(32 * KB_PER_MB)} 0.0 /Users/me/.local/bin/claude --output-format stream-json`,
	'not a ps line',
].join('\n')
// The footprints a `proc_pid_rusage` reader answers, by pid: the eslint daemon's compressed pages lift its
// footprint far past its resident size, and an unreadable process (another user's) answers nothing.
const FOOTPRINT_MB = new Map([
	[VITEST_PID, 600],
	[WORKER_PID, 300.4],
	[ESLINT_PID, 1619],
])

function fake_footprint(pid: number): RusageReading | undefined {
	const footprint_mb = FOOTPRINT_MB.get(pid)

	return footprint_mb === undefined
		? undefined
		: { cpu_ms: 0, footprint_bytes: footprint_mb * BYTES_PER_MB }
}

beforeEach(() => {
	execa.mockReset()
})

afterEach(() => {
	vi.unstubAllEnvs()
})

const KIND_CASES: Array<[string, string]> = [
	['node /repo/node_modules/.bin/vitest related a.ts', 'vitest'],
	['pnpm exec vitest run', 'vitest'],
	['node /repo/node_modules/oxlint/bin/oxlint eslint/base.js', 'oxlint'],
	['/repo/node_modules/@oxlint-tsgolint/darwin-arm64/tsgolint headless', 'oxlint'],
	['node /repo/node_modules/typescript/bin/tsc --noEmit', 'tsc'],
	['node /repo/node_modules/svelte-check/bin/svelte-check', 'tsc'],
	['node /repo/node_modules/cspell/bin.mjs lint .', 'cspell'],
	['node /repo/node_modules/prettier/bin/prettier.cjs --check .', 'prettier'],
	['node /repo/node_modules/@playwright/test/cli.js test', 'playwright'],
	['/cache/ms-playwright/chromium-1200/chrome-mac/Chromium --headless', 'playwright'],
	['/cache/chromium_headless_shell-1200/headless_shell --type=renderer', 'chromium'],
	['/Users/me/.local/bin/claude -p', 'claude'],
	['node --import tsx scripts/josh/josh.ts ship', 'josh ship'],
	['node --disable-warning=ExperimentalWarning tools/josh/josh-ready.ts gate', 'josh gate'],
	[
		'node --disable-warning=ExperimentalWarning tools/josh/josh-ready.ts test:related --maxWorkers=2',
		'josh test:related',
	],
	['node /repo/node_modules/@joshuafolkken/kit/dist/josh.js run:board', 'josh run:board'],
	['/repo/node_modules/.bin/pnpm josh backlog:drive --owner me', 'josh backlog:drive'],
	['node /repo/node_modules/tsx/dist/cli.mjs watch', 'josh'],
	['pnpm install', 'josh'],
	['/Applications/Visual Studio Code.app/Contents/MacOS/Code Helper', 'vscode'],
	[
		'/Applications/Visual Studio Code.app/Contents/Frameworks/Code Helper (Plugin).app/Contents/MacOS/Code Helper (Plugin) /extensions/node_modules/typescript/lib/tsserver.js',
		'vscode',
	],
	['Code Helper (Plugin) /extensions/vscode-eslint/server/out/eslintServer.js', 'vscode'],
	[
		'node /Users/me/.vscode/extensions/vendor.vscode-eslint-3.0.34/server/out/eslintServer.js',
		'vscode',
	],
	['node /Users/me/.npm-global/lib/node_modules/@anthropic-ai/claude-code/cli.js', 'claude'],
	['/bin/zsh -c source /Users/me/.claude/shell-snapshots/snapshot.sh && git status', 'other'],
	['/bin/bash /Users/me/.claude/hooks/notify.sh', 'other'],
	[
		'/repo/node_modules/.pnpm/@esbuild+darwin-arm64@0.25.0/node_modules/@esbuild/darwin-arm64/bin/esbuild --service=0.25.0',
		'other',
	],
	['node /opt/homebrew/bin/pnpm josh gate', 'josh gate'],
	['node server.js', 'node'],
	['/usr/sbin/mDNSResponder', 'other'],
]

describe('lane_process_load.kind_of', () => {
	it.each(KIND_CASES)('reads %s as %s', (command_line, kind) => {
		expect(lane_process_load.kind_of(command_line)).toBe(kind)
	})
})

describe('lane_process_load.summarize', () => {
	it('sums each kind and keeps the heaviest first, by CPU then memory', () => {
		expect(lane_process_load.summarize(LISTING)).toStrictEqual([
			{ kind: 'vitest', cpu_percent: 210, rss_mb: 768, count: 2 },
			{ kind: 'eslint', cpu_percent: 90, rss_mb: 1024, count: 1 },
			{ kind: 'josh gate', cpu_percent: 2, rss_mb: 64, count: 1 },
			{ kind: 'chrome', cpu_percent: 1, rss_mb: 2048, count: 1 },
			{ kind: 'other', cpu_percent: 1, rss_mb: 16, count: 1 },
		])
	})

	it('keeps no more than the top kinds', () => {
		expect(lane_process_load.summarize(LISTING)).toHaveLength(lane_process_load.TOP_KINDS)
	})

	it('reads an empty listing as no kinds', () => {
		expect(lane_process_load.summarize('')).toStrictEqual([])
	})
})

// joshuafolkken/kit#8170: josh's subcommands are ranked as one kind, so they never push another kind out.
const JOSH_SUBCOMMANDS = [
	'gate',
	'ship',
	'run:board',
	'backlog:drive',
	'lint:related',
	'issue:read',
]
const JOSH_LISTING = [
	...JOSH_SUBCOMMANDS.map(
		(command, index) =>
			`${String(200 + index)} ${String(KB_PER_MB)} ${String(50 - index)}.0 node tools/josh/josh-ready.ts ${command}`,
	),
	`300 ${String(KB_PER_MB)} 3.0 pnpm install`,
	`301 ${String(KB_PER_MB)} 4.0 node /repo/node_modules/vitest/vitest.mjs run`,
	`302 ${String(KB_PER_MB)} 2.0 /Users/me/.local/bin/claude -p`,
].join('\n')

describe('lane_process_load.summarize josh breakdown', () => {
	it('keeps the kinds behind josh in the sample', () => {
		const kinds = lane_process_load.summarize(JOSH_LISTING).map((total) => total.kind)

		expect(kinds).toStrictEqual([
			...JOSH_SUBCOMMANDS.slice(0, lane_process_load.TOP_KINDS).map((command) => `josh ${command}`),
			'josh',
			'vitest',
			'claude',
		])
	})

	it('folds the subcommands past the top and the bare josh lines into one josh row', () => {
		const josh = lane_process_load.summarize(JOSH_LISTING).find((total) => total.kind === 'josh')

		expect(josh).toStrictEqual({ kind: 'josh', cpu_percent: 48, rss_mb: 2, count: 2 })
	})

	it('keeps the josh rows summing to josh as a whole', () => {
		const rows = lane_process_load
			.summarize(JOSH_LISTING)
			.filter((total) => total.kind.startsWith('josh'))

		expect(rows.reduce((sum, total) => sum + total.count, 0)).toBe(JOSH_SUBCOMMANDS.length + 1)
	})
})

// joshuafolkken/kit#7244: the footprint `top`'s MEM shows, compressed pages included, read by pid.
describe('lane_process_load.summarize footprint', () => {
	it('sums each kind over the processes whose footprint was read', () => {
		expect(lane_process_load.summarize(LISTING, fake_footprint).slice(0, 2)).toStrictEqual([
			{ kind: 'vitest', cpu_percent: 210, rss_mb: 768, footprint_mb: 900, count: 2 },
			{ kind: 'eslint', cpu_percent: 90, rss_mb: 1024, footprint_mb: 1619, count: 1 },
		])
	})

	it('leaves the footprint out of a kind none of whose processes could be read', () => {
		expect(lane_process_load.summarize(LISTING, fake_footprint)[2]).toStrictEqual({
			kind: 'josh gate',
			cpu_percent: 2,
			rss_mb: 64,
			count: 1,
		})
	})

	it('looks each process up by the pid ps printed', () => {
		const footprint = vi.fn(fake_footprint)

		lane_process_load.summarize(LISTING, footprint)

		expect(footprint).toHaveBeenCalledWith(ESLINT_PID)
	})
})

// joshuafolkken/kit#5658: the IDE and browser a person keeps open, summed by command-line name.
describe('lane_process_load.resident_mb', () => {
	const VSCODE = `201 ${String(1024 * KB_PER_MB)} 3.0 /Applications/Visual Studio Code.app/Contents/Frameworks/Code Helper (Renderer).app`
	const TESTING = `202 ${String(512 * KB_PER_MB)} 9.0 /cache/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`

	it('sums every process a resident app runs', () => {
		expect(
			lane_process_load.resident_mb(`${LISTING}\n${VSCODE}`, lane_process_load.RESIDENT_APPS),
		).toBe(3072)
	})

	it("leaves Playwright's testing browser out of the person's own", () => {
		expect(
			lane_process_load.resident_mb(`${LISTING}\n${TESTING}`, lane_process_load.RESIDENT_APPS),
		).toBe(2048)
	})

	it('sums only the names it is given', () => {
		expect(lane_process_load.resident_mb(`${LISTING}\n${VSCODE}`, ['Visual Studio Code'])).toBe(
			1024,
		)
	})

	it('answers nothing with no names to match', () => {
		expect(lane_process_load.resident_mb(LISTING, [])).toBeUndefined()
	})
})

// joshuafolkken/kit#5690: `JOSH_LANE_RESIDENT_APPS` names the resident apps.
describe('lane_process_load.resident_apps', () => {
	it('keeps the default names when the variable is unset', () => {
		vi.stubEnv('JOSH_LANE_RESIDENT_APPS', undefined)

		expect(lane_process_load.resident_apps()).toStrictEqual(lane_process_load.RESIDENT_APPS)
	})

	it('names no app when the variable is empty', () => {
		expect(lane_process_load.resident_apps('')).toStrictEqual([])
	})

	it('reads several comma-separated names, trimmed', () => {
		expect(lane_process_load.resident_apps('Firefox.app, Zed.app,')).toStrictEqual([
			'Firefox.app',
			'Zed.app',
		])
	})

	it('reads the variable from the environment', () => {
		vi.stubEnv('JOSH_LANE_RESIDENT_APPS', 'Zed.app')

		expect(lane_process_load.resident_apps()).toStrictEqual(['Zed.app'])
	})
})

describe('lane_process_load.read', () => {
	it('summarizes the live listing', async () => {
		vi.stubEnv('JOSH_LANE_RESIDENT_APPS', undefined)
		execa.mockResolvedValue({ stdout: LISTING })

		const reading = await lane_process_load.read()

		expect(reading?.processes).toHaveLength(lane_process_load.TOP_KINDS)
		expect(reading?.resident_mb).toBe(2048)
		expect(execa).toHaveBeenCalledWith(
			'ps',
			expect.any(Array),
			expect.objectContaining({ env: { LC_ALL: 'C' } }),
		)
	})

	it('sums the apps the environment names', async () => {
		vi.stubEnv('JOSH_LANE_RESIDENT_APPS', 'eslint.js')
		execa.mockResolvedValue({ stdout: LISTING })

		const reading = await lane_process_load.read()

		expect(reading?.resident_mb).toBe(1024)
	})

	it('answers nothing when ps does not answer', async () => {
		execa.mockRejectedValue(new Error('ps: not found'))

		await expect(lane_process_load.read()).resolves.toBeUndefined()
	})
})

describe('lane_process_load.read footprint', () => {
	it('asks ps for the pid and carries the footprint it reads', async () => {
		execa.mockResolvedValue({ stdout: LISTING })

		const reading = await lane_process_load.read([], fake_footprint)

		expect(reading?.processes[0]?.footprint_mb).toBe(900)
		expect(execa).toHaveBeenCalledWith(
			'ps',
			['-A', '-o', 'pid=,rss=,%cpu=,args='],
			expect.anything(),
		)
	})
})
