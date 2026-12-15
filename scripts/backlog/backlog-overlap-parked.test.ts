import type { BusyRead } from '#scripts/epic/epic-busy'
import type { EpicChild } from '#scripts/epic/epic-graph'
import type { SoloSelection } from '#scripts/epic/epic-solo'
import { RUN_LANE_LABEL } from '#scripts/issue/issue-labels'
import { session_cite } from '#scripts/issue/session-cite'
import { describe, expect, it } from 'vitest'
import { backlog_fixture } from './backlog-fixture'
import { backlog_overlap } from './backlog-overlap'

// joshuafolkken/kit#9307: a parked issue whose lane still holds its work keeps its declared paths,
// so a candidate on them waits until it resumes or is withdrawn.

const { REPO } = backlog_fixture
const PARKED = 9307
const RUNNING = 9310
const OVERLAPPING = 9311
const SEPARATE = 9312
const SHARED = 'scripts/backlog/backlog-overlap.ts'
const ELSEWHERE = 'scripts/lane/lane-plan.ts'
const IDLE: BusyRead = { kind: 'idle' }

function child(number: number): EpicChild {
	return { number, repo: REPO, state: 'OPEN', labels: [RUN_LANE_LABEL], blocked_by: [] }
}

function busy(number: number): BusyRead {
	const issue = {
		number,
		title: 'running',
		createdAt: '2026-12-02T00:00:00Z',
		blockedBy: undefined,
	}

	return { kind: 'busy', issues: [issue] }
}

function numbers(children: ReadonlyArray<EpicChild>): Array<number> {
	return children.map((entry) => entry.number)
}

function separate(parked: ReadonlyArray<number> | undefined, read: BusyRead = IDLE): SoloSelection {
	const declared = backlog_overlap.declared_of([
		{ number: PARKED, body: `Touches \`${SHARED}\`.` },
		{ number: RUNNING, body: `Touches \`${SHARED}\`.` },
		{ number: OVERLAPPING, body: `Edits \`${SHARED}\`.` },
		{ number: SEPARATE, body: `Edits \`${ELSEWHERE}\`.` },
	])
	const offered = [child(OVERLAPPING), child(SEPARATE)]

	return backlog_overlap.separate({ offered, withheld: [] }, declared, { read, repo: REPO, parked })
}

describe('backlog_overlap.separate — a parked holder', () => {
	it('withholds the candidate on its paths and names it parked', () => {
		const selection = separate([PARKED])

		expect(numbers(selection.offered)).toStrictEqual([SEPARATE])
		expect(numbers(selection.withheld)).toStrictEqual([OVERLAPPING])
		expect(selection.notice).toBe(
			`${session_cite.issue(OVERLAPPING)} waits: its \`${SHARED}\` overlaps \`${SHARED}\`, which ${session_cite.issue(PARKED)} declares — parked with its work still in its lane, until it resumes or is withdrawn.`,
		)
	})

	it.each<[string, ReadonlyArray<number> | undefined]>([
		['none is parked', []],
		['the parked issue is withdrawn, closed or resumed', undefined],
	])('offers both candidates when %s', (_label, parked) => {
		const selection = separate(parked)

		expect(numbers(selection.offered)).toStrictEqual([OVERLAPPING, SEPARATE])
		expect(selection.notice).toBeUndefined()
	})

	it('names the running holder of a path a parked issue also declares', () => {
		const selection = separate([PARKED], busy(RUNNING))

		expect(selection.notice).toContain(`which ${session_cite.issue(RUNNING)} declares.`)
		expect(selection.notice).not.toContain('parked')
	})
})

// joshuafolkken/kit#9766: a kept yielded issue is a parked holder and a candidate at once.
describe('backlog_overlap.separate — a candidate that is itself a parked holder', () => {
	it('offers it rather than withholding it on its own paths', () => {
		const selection = separate([OVERLAPPING])

		expect(numbers(selection.offered)).toStrictEqual([OVERLAPPING, SEPARATE])
		expect(selection.notice).toBeUndefined()
	})

	it('still withholds it behind another parked issue declaring its paths', () => {
		const selection = separate([PARKED, OVERLAPPING])

		expect(numbers(selection.withheld)).toStrictEqual([OVERLAPPING])
		expect(selection.notice).toContain(`which ${session_cite.issue(PARKED)} declares — parked`)
	})

	it('still withholds it behind another issue running on its paths', () => {
		const selection = separate([OVERLAPPING], busy(RUNNING))

		expect(numbers(selection.withheld)).toStrictEqual([OVERLAPPING])
		expect(selection.notice).toContain(`which ${session_cite.issue(RUNNING)} declares.`)
	})
})
