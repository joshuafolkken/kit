import { RUN_MANUAL_LABEL } from '#scripts/issue/issue-labels'
import { describe, expect, it } from 'vitest'
import type { Classification } from './epic-classify'
import type { EpicChild } from './epic-graph'
import { epic_report } from './epic-report'

const KIT = 'joshuafolkken/kit'
const APP_KIT = 'joshuafolkken/app-kit'
const KIT_PATH = '/Users/example/Development/kit'
const CYCLE_MESSAGE = 'Circular dependency: #1, #2'

function child(number: number, repo = KIT): EpicChild {
	return { number, repo, state: 'OPEN', labels: [], blocked_by: [] }
}

function classification(partial: Partial<Classification>): Classification {
	return { runnable: [], time: [], human: [], ...partial }
}

describe('epic_report.bundle_by_repo', () => {
	// A single-candidate answer would close off cross-repository parallelism in the design itself,
	// making the command slower than the person opening several editors it replaces.
	it('returns every runnable child, not one', () => {
		const bundles = epic_report.bundle_by_repo([child(1), child(2), child(3, APP_KIT)])
		const counted = bundles.flatMap((bundle) => bundle.children).length

		expect(counted).toBe(3)
	})

	it('bundles the children by repository', () => {
		const bundles = epic_report.bundle_by_repo([child(1), child(3, APP_KIT), child(2)])

		expect(bundles.map((bundle) => bundle.repo)).toEqual([APP_KIT, KIT])
	})

	// The repositories are sorted by name so a run is reproducible; the **children are not sorted at
	// all** since joshuafolkken/kit#1583 — they keep the order the epic's task list gave them, which is
	// the only way an epic can say which of its runnable children goes first.
	it('leaves the children in the order they arrived, which is the epic’s', () => {
		const bundles = epic_report.bundle_by_repo([child(2), child(1)])

		expect(bundles[0]?.children.map((entry) => entry.number)).toEqual([2, 1])
	})
})

// joshuafolkken/kit#864: a runner needs to know which checkout to work in. The path comes from
// joshuafolkken/kit#869's map; a repository absent from it is reported without one rather than
// cloned.
describe('epic_report.bundle_by_repo — the dispatch target', () => {
	it('carries the local checkout for a repository the map knows', () => {
		const paths = new Map([[KIT, KIT_PATH]])
		const [bundle] = epic_report.bundle_by_repo([child(1)], paths)

		expect(bundle?.path).toBe(KIT_PATH)
	})

	it('leaves the path unset for a repository the map does not know', () => {
		const [bundle] = epic_report.bundle_by_repo([child(1)])

		expect(bundle?.path).toBeUndefined()
	})

	it('says so rather than omitting the repository when there is no checkout', () => {
		const [bundle] = epic_report.bundle_by_repo([child(1)])

		expect(bundle === undefined ? '' : epic_report.format_bundle_heading(bundle)).toContain(
			'no local checkout',
		)
	})
})

describe('epic_report.decide_verdict', () => {
	it('runs when something is runnable', () => {
		const result = classification({ runnable: [child(1)], time: [child(2)] })

		expect(epic_report.decide_verdict(result, 0)).toBe('run')
	})

	// The failure the categories exist to prevent: stopping while something is still resolving on
	// its own abandons an epic that was going to finish.
	it('waits when nothing is runnable but something resolves on its own', () => {
		const waiting = classification({ time: [child(1)] })

		expect(epic_report.decide_verdict(waiting, 0)).toBe('wait')
	})

	it('waits even when a person is also needed elsewhere', () => {
		const result = classification({ time: [child(1)], human: [child(2)] })

		expect(epic_report.decide_verdict(result, 0)).toBe('wait')
	})

	it('stops when only people can move anything', () => {
		const parked = classification({ human: [child(1)] })

		expect(epic_report.decide_verdict(parked, 0)).toBe('stop')
	})

	it('reports completion when no open child is left', () => {
		expect(epic_report.decide_verdict(classification({}), 0)).toBe('complete')
	})

	it('reports an unusable graph before anything else', () => {
		const runnable = classification({ runnable: [child(1)] })

		expect(epic_report.decide_verdict(runnable, 1)).toBe('error')
	})
})

describe('epic_report.candidates_for_repo', () => {
	// The whole bundle rather than its head: the confirmation walk offers the next candidate when the
	// first is withheld (joshuafolkken/kit#1121).
	// joshuafolkken/kit#1583. The order is the epic's own: the bundle comes back in the order the task
	// list names the children. The fixture is deliberately reversed against the numbers, so this pins
	// that the number sort is gone rather than agreeing with the body by coincidence.
	it('returns every candidate in the order the epic lists them, not by number', () => {
		const result = epic_report.build_result(classification({ runnable: [child(2), child(1)] }), [])

		expect(epic_report.candidates_for_repo(result, KIT).map((entry) => entry.number)).toEqual([
			2, 1,
		])
	})

	// **Priority is not dependency**, and the half of that guarantee which belongs here is narrow: the
	// candidates are built from `runnable` alone, so nothing this module does can let a stuck child
	// reach them. That a stuck child lands outside `runnable` in the first place is
	// `epic-classify.ts`'s, and `epic-classify.test.ts` is where the pair is asserted together
	// (joshuafolkken/kit#1583).
	it('builds candidates from the runnable children alone', () => {
		const result = epic_report.build_result(
			classification({ runnable: [child(2)], human: [child(1)], time: [child(3)] }),
			[],
		)

		expect(epic_report.candidates_for_repo(result, KIT).map((entry) => entry.number)).toEqual([2])
	})

	it('returns an empty bundle for a repository nothing is runnable in', () => {
		const result = epic_report.build_result(classification({ runnable: [child(1)] }), [])

		expect(epic_report.candidates_for_repo(result, APP_KIT)).toEqual([])
	})
})

describe('epic_report.format_result', () => {
	it('names each repository and its candidates', () => {
		const result = epic_report.build_result(
			classification({ runnable: [child(1), child(3, APP_KIT)] }),
			[],
		)
		const text = epic_report.format_result(result, KIT)

		expect(text).toContain(KIT)
		expect(text).toContain(APP_KIT)
	})

	it('accounts for the children nobody can run yet', () => {
		const result = epic_report.build_result(
			classification({ time: [child(2)], human: [child(3)] }),
			[],
		)
		const text = epic_report.format_result(result, KIT)

		expect(text).toContain('#2')
		expect(text).toContain('#3')
	})

	it('offers no candidate at all when the graph is unusable', () => {
		const result = epic_report.build_result(classification({ runnable: [child(1)] }), [
			{ kind: 'cycle', message: CYCLE_MESSAGE },
		])

		expect(result.candidates).toEqual([])
	})

	it('prints the anomaly instead of a candidate list when the graph is unusable', () => {
		const result = epic_report.build_result(classification({ runnable: [child(1)] }), [
			{ kind: 'cycle', message: CYCLE_MESSAGE },
		])

		expect(epic_report.format_result(result, KIT)).toContain(CYCLE_MESSAGE)
	})
})

// joshuafolkken/kit#9234: the report `backlog:next` prints says why a label kept a child out.
describe('epic_report.format_result — a child a label keeps from the pickup', () => {
	it('gives the reason and the command, and leaves another row bare', () => {
		const manual = { ...child(1), labels: ['auto-ok', RUN_MANUAL_LABEL] }
		const result = epic_report.build_result(classification({ human: [manual, child(2)] }), [])
		const lines = epic_report.format_result(result, KIT).split('\n')

		expect(lines).toContain('    #1 — run:manual — a person starts it: fullrun #1')
		expect(lines).toContain('    #2')
	})

	it('names the repository of a child in another one, so its number starts nothing here', () => {
		const foreign = { ...child(5, APP_KIT), labels: [RUN_MANUAL_LABEL] }
		const result = epic_report.build_result(classification({ human: [foreign] }), [])

		expect(epic_report.format_result(result, KIT)).toContain(`it: fullrun ${APP_KIT}#5`)
	})
})

describe('epic_report.format_result — cross-repository children', () => {
	// A cross-repository child is written `owner/repo#N`, not a bare `#N` a downstream linkify would
	// resolve against the current repository and point at a different issue there (#2329). A local
	// child stays bare.
	it('qualifies a cross-repository candidate and leaves a local one bare', () => {
		const result = epic_report.build_result(
			classification({ runnable: [child(1), child(3, APP_KIT)] }),
			[],
		)
		const text = epic_report.format_result(result, KIT)

		expect(text).toContain(`${APP_KIT}#3`)
		expect(text).toContain('    #1')
	})
})
