import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { metrics_approval } from './metrics-approval'
import type { Metrics } from './metrics-logic'

const HARNESS_BRANCH = 'worktree-agent-1'
const BOARD_REF = 'refs/heads/wip/board'

function stage(branch: string, references: string): void {
	vi.spyOn(git_command, 'branch').mockResolvedValue(branch)
	vi.spyOn(git_spawn, 'read').mockResolvedValue(references)
}

beforeEach(() => {
	vi.spyOn(git_command, 'get_default_branch').mockResolvedValue('main')
})

afterEach(() => {
	vi.restoreAllMocks()
})

const BASE: Metrics = {
	scripts: { files: 10, code_lines: 1000, comment_lines: 400, comment_ratio: 0.4 },
	rules: { files: 3, lines: 200 },
	guards: 5,
	ai_cost: { resident_bytes: 9000, on_demand_bytes: 300_000 },
	prose: { long_paragraphs: 800, excess_bold: 2100 },
}
const GROWN: Metrics = { ...BASE, guards: 6, rules: { files: 3, lines: 210 } }
const WIP_FILE = 'wip-x.json'

function record_text(growth: Readonly<Record<string, number>>): string {
	return JSON.stringify({ reason: 'Fixture', date: '2026-12-01', growth })
}

function standing_growths(
	file: string,
	text: string,
	metrics: Metrics = GROWN,
): ReadonlyArray<unknown> {
	const base = { metrics: BASE, approvals: new Map<string, string>() }
	const current = { metrics, approvals: new Map([[file, text]]) }

	return metrics_approval.standing({ base, current }).map((approval) => approval.growth)
}

describe('metrics_approval.standing', () => {
	const exact = { guards: 1, 'rules.lines': 10 }
	const one_differs = { guards: 1, 'rules.lines': 11 }

	it.each([
		{ name: 'keeps a wip record when both growths match', file: WIP_FILE, growth: exact },
		{ name: 'keeps an issue record as a ceiling', file: '7.json', growth: one_differs },
	])('$name', ({ file, growth }) => {
		expect(standing_growths(file, record_text(growth))).toStrictEqual([growth])
	})

	it('drops a wip record when only one of its two growths matches', () => {
		expect(standing_growths(WIP_FILE, record_text(one_differs))).toStrictEqual([])
	})

	it('drops a wip record when nothing grew', () => {
		expect(standing_growths(WIP_FILE, record_text(exact), BASE)).toStrictEqual([])
	})

	it('approves nothing from a wip record it cannot parse', () => {
		expect(standing_growths(WIP_FILE, '{')).toStrictEqual([])
	})
})

describe('metrics_approval.owner', () => {
	it.each([
		{ name: 'the issue of a numbered branch', branch: '7-lane', references: BOARD_REF, owner: '7' },
		{ name: 'a checked-out wip branch', branch: 'wip/x', references: BOARD_REF, owner: 'wip-x' },
		{
			name: 'a checked-out wip branch whose name starts with a number',
			branch: 'wip/9251-x',
			references: '',
			owner: 'wip-9251-x',
		},
		{
			name: 'the one wip ref at HEAD',
			branch: HARNESS_BRANCH,
			references: BOARD_REF,
			owner: 'wip-board',
		},
	])('names $name', async ({ branch, references, owner }) => {
		stage(branch, references)

		await expect(metrics_approval.owner()).resolves.toBe(owner)
	})

	it.each([
		{ name: 'no wip ref is at HEAD', branch: HARNESS_BRANCH, references: '' },
		{
			name: 'several wip refs are at HEAD',
			branch: HARNESS_BRANCH,
			references: `${BOARD_REF}\nrefs/heads/wip/other`,
		},
		{ name: 'the default branch is checked out', branch: 'main', references: BOARD_REF },
	])('names nothing when $name', async ({ branch, references }) => {
		stage(branch, references)

		await expect(metrics_approval.owner()).resolves.toBeUndefined()
	})
})
