import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { metrics_approval, type Readings } from './metrics-approval'
import type { Metrics } from './metrics-logic'
import { metrics_ratchet } from './metrics-ratchet'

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

function readings_of(
	file: string,
	text: string,
	base_approvals: ReadonlyMap<string, string> = new Map(),
): Readings {
	const base = { metrics: BASE, approvals: base_approvals }
	const current = { metrics: GROWN, approvals: new Map([[file, text]]) }

	return { base, current }
}

function verdict_kind(file: string, growth: Readonly<Record<string, number>>): string {
	const readings = readings_of(file, record_text(growth))

	return metrics_ratchet.compare(BASE, GROWN, metrics_approval.standing(readings)).kind
}

// GROWN is `guards` +1 and `rules.lines` +10 over BASE.
describe('metrics_approval.standing', () => {
	it.each([
		{
			name: 'a wip record above the growth',
			file: WIP_FILE,
			growth: { guards: 2, 'rules.lines': 11 },
		},
		{
			name: 'a wip record at the growth',
			file: WIP_FILE,
			growth: { guards: 1, 'rules.lines': 10 },
		},
		{
			name: 'an issue record above the growth',
			file: '7.json',
			growth: { guards: 1, 'rules.lines': 11 },
		},
	])('passes the growth under $name', ({ file, growth }) => {
		expect(verdict_kind(file, growth)).toBe('approved')
	})

	it('fails a growth past one total of a wip record', () => {
		expect(verdict_kind(WIP_FILE, { guards: 1, 'rules.lines': 9 })).toBe('regressed')
	})

	it('approves nothing from a record the merge-base already holds', () => {
		const text = record_text({ guards: 1, 'rules.lines': 10 })
		const readings = readings_of(WIP_FILE, text, new Map([[WIP_FILE, text]]))

		expect(metrics_approval.standing(readings)).toStrictEqual([])
	})

	it('approves nothing from a wip record it cannot parse', () => {
		expect(metrics_approval.standing(readings_of(WIP_FILE, '{'))).toStrictEqual([])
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
