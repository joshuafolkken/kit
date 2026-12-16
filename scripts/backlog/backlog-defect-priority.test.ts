import {
	auto_ok_fixture,
	CREATED_EARLIER,
	EPIC_NUMBER,
	SUCCESS_EXIT_CODE,
} from '#scripts/auto-ok/auto-ok-fixture'
import type { EpicChild } from '#scripts/epic/epic-graph'
import type { EpicNextResult } from '#scripts/epic/epic-report'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { behavior_change_lint } from '#scripts/issue/behavior-change-lint'
import { defect_rate, type DefectRate } from '#scripts/issue/defect-rate'
import { BUGFIX_LABEL, INTERRUPT_ROUTE_LABEL } from '#scripts/issue/issue-labels'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { backlog_defect_priority } from './backlog-defect-priority'
import { backlog_fixture, type BacklogInput, type ChildInput } from './backlog-fixture'
import { backlog_next } from './backlog-next'
import { backlog_plan_cli } from './backlog-plan-cli'

// joshuafolkken/kit#7912: a defect leads by a ranking key of `issue-rank.ts`, so this module only
// defers new mechanisms while the rate is above the baseline, and leaves the order alone otherwise.

const { console_streams, issue, opted_in_epic } = auto_ok_fixture

const MECHANISM = 901
const CODE_ONLY = 902
const DEFECT = 903
const INTERRUPTED_MECHANISM = 904
const UNDECLARED = 905
// joshuafolkken/kit#3560: a defect known only by the `bugfix` label a maintainer applied.
const BUGFIX_ONLY = 906

const CHILDREN: ReadonlyArray<ChildInput> = [
	{ number: MECHANISM, body: behavior_change_lint.declaration_line() },
	{ number: CODE_ONLY, body: '- 種別: コードのみ' },
	{ number: DEFECT, body: defect_rate.defect_declaration_line() },
	{
		number: INTERRUPTED_MECHANISM,
		body: behavior_change_lint.declaration_line(),
		labels: [INTERRUPT_ROUTE_LABEL],
	},
	{ number: UNDECLARED },
	{ number: BUGFIX_ONLY, labels: [BUGFIX_LABEL] },
]

const GRAPH_ORDER = [MECHANISM, CODE_ONLY, DEFECT, INTERRUPTED_MECHANISM, UNDECLARED, BUGFIX_ONLY]
// joshuafolkken/kit#2928: `route:interrupt` is a ranking key above the defect-rate order, so the
// interrupted issue heads the offer whatever the rate; the rest keep the order this file pins.
const RANKED_GRAPH_ORDER = [
	INTERRUPTED_MECHANISM,
	DEFECT,
	BUGFIX_ONLY,
	MECHANISM,
	CODE_ONLY,
	UNDECLARED,
]

const ABOVE_BASELINE: DefectRate = {
	...backlog_fixture.AT_BASELINE,
	defects: backlog_fixture.AT_BASELINE.defects + 1,
}

const streams = console_streams()
const { stdout, stderr } = streams

const ABOVE_NOTE = 'above its baseline'

// A row built without a read, the one shape `EpicChild.body` is optional for.
const ROW: EpicChild = { number: 0, repo: 'owner/repo', state: 'OPEN', labels: [], blocked_by: [] }
const EMPTY_RESULT: EpicNextResult = {
	verdict: 'run',
	candidates: [],
	waiting: [],
	blocked_on_people: [],
	anomalies: [],
}

function stub(rate: Pick<BacklogInput, 'defect_rate' | 'is_rate_unreadable'>): void {
	backlog_fixture.stub_backlog({
		opted_in: [opted_in_epic()],
		epics: [{ number: EPIC_NUMBER, children: GRAPH_ORDER }],
		children: CHILDREN,
		...rate,
	})
}

function offered(): string {
	return stdout()
}

// A mechanism row built without a body, ahead of a defect that carries one.
const UNREAD_MECHANISM_THEN_DEFECT: ReadonlyArray<EpicChild> = [
	{ ...ROW, number: MECHANISM },
	{ ...ROW, number: DEFECT, body: defect_rate.defect_declaration_line() },
]

const report = vi.fn<(line: string) => void>()

// The numbers `prioritize` offers for one bundle of this repository's children.
async function prioritized(children: ReadonlyArray<EpicChild>): Promise<Array<number>> {
	const result = { ...EMPTY_RESULT, candidates: [{ repo: ROW.repo, children: [...children] }] }
	const ordered = await backlog_defect_priority.prioritize(result, ROW.repo, report)

	return ordered.candidates[0]?.children.map((child) => child.number) ?? []
}

function joined(numbers: ReadonlyArray<number>): string {
	return numbers.map(String).join('\n')
}

beforeEach(() => {
	vi.restoreAllMocks()
	vi.spyOn(console, 'info').mockImplementation(streams.info)
	vi.spyOn(console, 'error').mockImplementation(streams.error)
	vi.spyOn(console, 'warn').mockImplementation(streams.error)
	streams.reset()
	report.mockClear()
})

describe('backlog:next while the defect rate is above its baseline', () => {
	it('offers defects first and defers new mechanisms (ac-97b89544)', async () => {
		stub({ defect_rate: ABOVE_BASELINE })

		expect(await backlog_next.run([])).toBe(SUCCESS_EXIT_CODE)
		expect(offered()).toBe(
			joined([INTERRUPTED_MECHANISM, DEFECT, BUGFIX_ONLY, CODE_ONLY, UNDECLARED, MECHANISM]),
		)
		expect(stderr()).toContain(ABOVE_NOTE)
	})

	// joshuafolkken/kit#4550: the listing already carries each child's body, so none is read again.
	it('reads no body the listing already carried', async () => {
		stub({ defect_rate: ABOVE_BASELINE })

		await backlog_next.run([])

		expect(git_gh_command.issue_get_body).not.toHaveBeenCalled()
	})

	it('reads a body only for a row built without one', async () => {
		stub({ defect_rate: ABOVE_BASELINE })
		const ordered = await prioritized(UNREAD_MECHANISM_THEN_DEFECT)

		expect(git_gh_command.issue_get_body).toHaveBeenCalledExactlyOnceWith(
			String(MECHANISM),
			ROW.repo,
		)
		expect(ordered).toEqual([DEFECT, MECHANISM])
	})
})

describe('backlog_defect_priority.prioritize (ac-1462bc0e)', () => {
	it('moves only new mechanisms above the baseline, keeping a non-defect ahead of a defect', async () => {
		stub({ defect_rate: ABOVE_BASELINE })

		const ordered = await prioritized([
			{ ...ROW, number: MECHANISM, body: behavior_change_lint.declaration_line() },
			{ ...ROW, number: CODE_ONLY, body: '' },
			{ ...ROW, number: DEFECT, body: defect_rate.defect_declaration_line() },
		])

		expect(ordered).toEqual([CODE_ONLY, DEFECT, MECHANISM])
	})

	it('leaves the order alone at the baseline and reads no body', async () => {
		stub({ defect_rate: backlog_fixture.AT_BASELINE })

		expect(await prioritized(UNREAD_MECHANISM_THEN_DEFECT)).toEqual([MECHANISM, DEFECT])
		expect(git_gh_command.issue_get_body).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#9007: `run:board` draws its own screen, so the notices go to the caller's port.
describe('backlog_defect_priority.prioritize — the report port', () => {
	it.each([
		{ name: 'above the baseline', rate: { defect_rate: ABOVE_BASELINE }, note: ABOVE_NOTE },
		{
			name: 'unmeasured',
			rate: { is_rate_unreadable: true },
			note: backlog_defect_priority.UNMEASURED_MESSAGE,
		},
	])('passes the $name notice to report, not to standard error', async ({ rate, note }) => {
		stub(rate)

		await prioritized(UNREAD_MECHANISM_THEN_DEFECT)

		expect(report).toHaveBeenCalledWith(expect.stringContaining(note))
		expect(stderr()).toBe('')
	})
})

describe('backlog:next defect-rate note', () => {
	it('says new mechanisms are offered last only among ranking ties', async () => {
		stub({ defect_rate: ABOVE_BASELINE })

		await backlog_next.run([])

		expect(stderr()).toContain('among issues the ranking keys tie, new mechanisms are offered last')
	})
})

// The plan renders the same answer, so it cannot promise an order the run does not take.
describe('backlog:plan while the defect rate is above its baseline', () => {
	it('lists the ready children in the order backlog:next offers them', async () => {
		stub({ defect_rate: ABOVE_BASELINE })
		vi.spyOn(git_gh_command, 'issue_list_recent').mockResolvedValue({
			json: JSON.stringify(GRAPH_ORDER.map((number) => issue(number, CREATED_EARLIER))),
			is_capped: false,
		})

		expect(await backlog_plan_cli.run([])).toBe(SUCCESS_EXIT_CODE)

		const plan = stdout()

		expect(plan.indexOf(`[#${String(DEFECT)}]`)).toBeLessThan(
			plan.indexOf(`[#${String(MECHANISM)}]`),
		)
	})
})

describe('backlog:next at or below the baseline', () => {
	it.each([
		{ name: 'equals', rate: backlog_fixture.AT_BASELINE },
		{
			name: 'is below',
			rate: { ...backlog_fixture.AT_BASELINE, defects: backlog_fixture.AT_BASELINE.defects - 1 },
		},
		{ name: 'has no denominator for', rate: { ...backlog_fixture.AT_BASELINE, enhancements: 0 } },
	])(
		'offers defects first without deferring mechanisms when the rate $name the baseline (ac-bb03cbe3) (ac-6d52c6b5)',
		async ({ rate }) => {
			stub({ defect_rate: rate })

			expect(await backlog_next.run([])).toBe(SUCCESS_EXIT_CODE)
			expect(offered()).toBe(joined(RANKED_GRAPH_ORDER))
			expect(stderr()).not.toContain(ABOVE_NOTE)
		},
	)

	it('offers defects first without deferring mechanisms when the rate cannot be read', async () => {
		stub({ is_rate_unreadable: true })

		expect(await backlog_next.run([])).toBe(SUCCESS_EXIT_CODE)
		expect(offered()).toBe(joined(RANKED_GRAPH_ORDER))
		expect(stderr()).toContain(backlog_defect_priority.UNMEASURED_MESSAGE)
		expect(stderr()).toContain('new mechanisms are not deferred')
	})

	it.each([ABOVE_BASELINE, { ...ABOVE_BASELINE, defects: 0 }])(
		'treats a capped population as unmeasured regardless of its partial rate',
		async (rate) => {
			stub({ defect_rate: { ...rate, is_capped: true } })

			expect(await backlog_next.run([])).toBe(SUCCESS_EXIT_CODE)
			expect(offered()).toBe(joined(RANKED_GRAPH_ORDER))
			expect(stderr()).toContain(backlog_defect_priority.UNMEASURED_MESSAGE)
			expect(stderr()).not.toContain(ABOVE_NOTE)
		},
	)
})
