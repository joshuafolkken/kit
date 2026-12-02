import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { git_fixture_workspace } from '#scripts/git/git-fixture-workspace'
import type { HarnessResult } from '#tools/test/josh-harness'
import { josh_harness_fixture } from '#tools/test/josh-harness-fixture'
import { josh_in_process } from '#tools/test/josh-in-process'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { metrics_base } from './metrics-base'
import { metrics_command } from './metrics-command'
import { metrics_ratchet } from './metrics-ratchet'

// The real `josh metrics` and git on a finished wip branch with no issue, and on the numbered branch
// that takes it in (joshuafolkken/kit#9251).

const { SCENARIO_TIMEOUT_MS, SETUP_TIMEOUT_MS } = josh_harness_fixture
const TOTALS_ONLY: ReadonlyArray<string> = ['--totals-only']
const RERECORD: ReadonlyArray<string> = [...TOTALS_ONLY, '--rerecord']
const ACCEPT: ReadonlyArray<string> = ['--accept', '--reason', 'Fixture code']
const HARNESS_BRANCH = 'worktree-agent-1'
const ISSUE_BRANCH = '7-lane'
const WIP_REF = 'refs/heads/wip/board'
const OTHER_WIP_REF = 'refs/heads/wip/other'
const UPDATE_REF = 'update-ref'
const WIP_FILE = 'wip-board.json'
const CODE_LINES = 'scripts.code_lines'
const GROWN_FILE = 'scripts/grown.ts'
const NODE_MODULES = 'node_modules'
const FEWER_LINES = 2
const RECORDED_LINES = 5
const MORE_LINES = 8
const AT_OR_BELOW = [
	{ name: 'recorded', lines: RECORDED_LINES },
	{ name: 'smaller', lines: FEWER_LINES },
]

const environment = josh_harness_fixture.open_environments(['kit'])
const start = { branch: '', commit: '' }

function root(): string {
	return environment('kit').root
}

async function git(arguments_: ReadonlyArray<string>): Promise<string> {
	return await git_fixture_workspace.git(root(), arguments_)
}

async function metrics(argv: ReadonlyArray<string>): Promise<HarnessResult> {
	return await josh_in_process.run_in_process(root(), metrics_command.run_metrics, argv)
}

function grow_code(lines: number): void {
	const file = path.join(root(), GROWN_FILE)
	const text = Array.from({ length: lines }, (_, index) => `export const GROWN_${index} = 1\n`)

	mkdirSync(path.dirname(file), { recursive: true })
	writeFileSync(file, text.join(''))
}

function approval_texts(): ReadonlyMap<string, string> {
	return metrics_base.approval_texts(root())
}

// The code-line growth the wip record names.
function recorded_lines(): number | undefined {
	const text = approval_texts().get(WIP_FILE) ?? ''

	return metrics_ratchet.parse_approval(text)?.growth[CODE_LINES]
}

async function expect_grown(argv: ReadonlyArray<string> = TOTALS_ONLY): Promise<void> {
	const result = await metrics(argv)

	expect(result.stderr).toContain(CODE_LINES)
	expect(result.exit_code).toBe(1)
}

// What `josh git:checkpoint board` leaves: a commit on the harness branch, and `wip/board` at it.
async function checkpoint(): Promise<void> {
	await git(['add', '-A'])
	await git(['commit', '-m', 'checkpoint'])
	await git([UPDATE_REF, WIP_REF, 'HEAD'])
}

async function start_wip(): Promise<void> {
	await git(['switch', '-c', HARNESS_BRANCH])
	grow_code(RECORDED_LINES)
	await checkpoint()
}

async function take_in(): Promise<void> {
	await start_wip()
	await metrics(ACCEPT)
	await checkpoint()
	await git(['switch', '-c', ISSUE_BRANCH])
}

beforeAll(async () => {
	start.branch = await git(['branch', '--show-current'])
	start.commit = await git(['rev-parse', 'HEAD'])
}, SETUP_TIMEOUT_MS)

beforeEach(() => {
	vi.stubEnv(metrics_base.BASE_VARIABLE, '')
})

afterEach(async () => {
	vi.unstubAllEnvs()
	await git(['switch', '--force', start.branch])
	await git(['reset', '--hard', start.commit])
	await git(['clean', '-fdx', '--exclude', NODE_MODULES])

	await git(['branch', '-D', HARNESS_BRANCH])
	await git([UPDATE_REF, '-d', `refs/heads/${ISSUE_BRANCH}`])
	await git([UPDATE_REF, '-d', WIP_REF])
	await git([UPDATE_REF, '-d', OTHER_WIP_REF])
}, SETUP_TIMEOUT_MS)

describe('josh metrics on a finished wip branch with no issue', () => {
	it(
		'fails a growth with no record',
		async () => {
			await start_wip()

			await expect_grown()
		},
		SCENARIO_TIMEOUT_MS,
	)

	it(
		'records the growth under the wip name alone, and the check then passes',
		async () => {
			await start_wip()

			expect(await metrics(ACCEPT)).toMatchObject({ exit_code: 0 })
			expect([...approval_texts().keys()]).toStrictEqual([WIP_FILE])
			expect(await metrics(TOTALS_ONLY)).toMatchObject({ exit_code: 0 })
		},
		SCENARIO_TIMEOUT_MS,
	)
})

describe('josh metrics --accept on a finished wip branch, refused or repeated', () => {
	it(
		'refuses two wip names at HEAD and writes nothing',
		async () => {
			await start_wip()
			await git([UPDATE_REF, OTHER_WIP_REF, 'HEAD'])

			const result = await metrics(ACCEPT)

			expect(result.stderr).toContain('no single wip/<name> points at HEAD')
			expect(result.exit_code).toBe(1)
			expect([...approval_texts().keys()]).toStrictEqual([])
		},
		SCENARIO_TIMEOUT_MS,
	)
})

describe('josh metrics on a finished wip branch with a record, a ceiling', () => {
	it(
		'passes a smaller growth under the record, and an accept does not lower it',
		async () => {
			await start_wip()
			await metrics(ACCEPT)
			grow_code(FEWER_LINES)

			expect(await metrics(TOTALS_ONLY)).toMatchObject({ exit_code: 0 })
			expect(await metrics(ACCEPT)).toMatchObject({ exit_code: 0 })
			expect(recorded_lines()).toBe(RECORDED_LINES)
		},
		SCENARIO_TIMEOUT_MS,
	)

	it(
		'fails a larger growth until an accept raises the record',
		async () => {
			await start_wip()
			await metrics(ACCEPT)
			grow_code(MORE_LINES)

			await expect_grown()
			expect(await metrics(ACCEPT)).toMatchObject({ exit_code: 0 })
			expect(recorded_lines()).toBe(MORE_LINES)
			expect(await metrics(TOTALS_ONLY)).toMatchObject({ exit_code: 0 })
		},
		SCENARIO_TIMEOUT_MS,
	)
})

describe('josh metrics on the numbered branch that took a wip record in', () => {
	it.each(AT_OR_BELOW)(
		'passes the $name growth',
		async ({ lines }) => {
			await take_in()
			grow_code(lines)

			expect(await metrics(TOTALS_ONLY)).toMatchObject({ exit_code: 0 })
			expect([...approval_texts().keys()]).toStrictEqual([WIP_FILE])
		},
		SCENARIO_TIMEOUT_MS,
	)

	it(
		'fails a larger growth, and --rerecord leaves the record as it is',
		async () => {
			await take_in()
			const before = approval_texts()

			grow_code(MORE_LINES)

			await expect_grown()
			await expect_grown(RERECORD)
			expect(approval_texts()).toStrictEqual(before)
		},
		SCENARIO_TIMEOUT_MS,
	)

	it(
		'fails the same growth once the record is removed',
		async () => {
			await take_in()
			rmSync(path.join(root(), '.josh/metrics-accepted', WIP_FILE))

			await expect_grown()
		},
		SCENARIO_TIMEOUT_MS,
	)
})
