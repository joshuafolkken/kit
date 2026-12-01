import { describe, expect, it } from 'vitest'
import { lane_reap, type ReapProbes } from './lane-reap'

// joshuafolkken/kit#2421: a lane child that hung after its merge lived on for a day, and the pgrep
// liveness check answered `alive` for its issue number forever. What is pinned here is which processes
// the reaper signals — the matched child, everything under it, and never the caller's own ancestry.

const ISSUE = '2398'
const DIRECTORY = '/w/.kit-lanes/2398'
const LANE = { issue: ISSUE, directory: DIRECTORY }
const CHILD = 48_848
const LOOP_SHELL = 48_900
const LOOP_SUBSHELL = 48_901
const STRANGER = 70_000
const OWN_PARENT = 60_000
const INIT = 1

interface FakeTable {
	matching: Array<number>
	children: Record<number, Array<number>>
	parents: Record<number, number>
	immune?: Array<number>
}

function probes_over(table: FakeTable, signalled: Array<number>): ReapProbes {
	return {
		matching: () => [...table.matching],
		recorded: () => [],
		children_of: (pid) => table.children[pid] ?? [],
		parent_of: (pid) => table.parents[pid],
		terminate: (pid) => {
			if (table.immune?.includes(pid) === true) return false
			signalled.push(pid)

			return true
		},
	}
}

function own_ancestry(): Record<number, number> {
	return { [process.pid]: OWN_PARENT, [OWN_PARENT]: INIT }
}

describe('lane_reap.reap_child', () => {
	it('terminates the matched child and the whole tree under it', () => {
		const signalled: Array<number> = []
		const probes = probes_over(
			{
				matching: [CHILD],
				children: { [CHILD]: [LOOP_SHELL], [LOOP_SHELL]: [LOOP_SUBSHELL] },
				parents: own_ancestry(),
			},
			signalled,
		)

		expect(lane_reap.reap_child(LANE, probes)).toStrictEqual([CHILD, LOOP_SHELL, LOOP_SUBSHELL])
		expect(signalled).toStrictEqual([CHILD, LOOP_SHELL, LOOP_SUBSHELL])
	})

	it('answers the empty list when the child already ended by itself', () => {
		const signalled: Array<number> = []
		const probes = probes_over({ matching: [], children: {}, parents: own_ancestry() }, signalled)

		expect(lane_reap.reap_child(LANE, probes)).toStrictEqual([])
		expect(signalled).toStrictEqual([])
	})
})

describe('lane_reap.reap_child — what it spares', () => {
	// A `lane:close` issued from inside the lane it closes must not end the session running it.
	it('never signals the caller or its ancestors, even when they match', () => {
		const signalled: Array<number> = []
		const probes = probes_over(
			{
				matching: [OWN_PARENT, CHILD],
				children: { [OWN_PARENT]: [process.pid], [CHILD]: [] },
				parents: own_ancestry(),
			},
			signalled,
		)

		expect(lane_reap.reap_child(LANE, probes)).toStrictEqual([CHILD])
		expect(signalled).not.toContain(process.pid)
		expect(signalled).not.toContain(OWN_PARENT)
	})

	it('reports only the processes a signal actually reached', () => {
		const signalled: Array<number> = []
		const probes = probes_over(
			{
				matching: [CHILD, STRANGER],
				children: {},
				parents: own_ancestry(),
				immune: [STRANGER],
			},
			signalled,
		)

		expect(lane_reap.reap_child(LANE, probes)).toStrictEqual([CHILD])
	})
})

// joshuafolkken/kit#4300: the lane's `eslint_d` is found by its working directory
// (`lane-residents.ts`), so the reap matches no daemon title.
describe('lane_reap.reap_child — no daemon title', () => {
	it('matches only the child, never an eslint_d title', () => {
		const patterns: Array<string> = []
		const probes: ReapProbes = {
			...probes_over({ matching: [], children: {}, parents: own_ancestry() }, []),
			matching: (pattern) => {
				patterns.push(pattern)

				return []
			},
		}

		lane_reap.reap_child(LANE, probes)

		expect(patterns.some((pattern) => pattern.includes('eslint_d'))).toBe(false)
	})
})

// joshuafolkken/kit#3772: `lane:restart` asks before it claims the marker, so the probe must signal
// nothing and must not count the caller's own ancestry as the child.
describe('lane_reap.is_child_running', () => {
	it('answers true for a matched child without signalling it', () => {
		const signalled: Array<number> = []
		const probes = probes_over(
			{ matching: [CHILD], children: {}, parents: own_ancestry() },
			signalled,
		)

		expect(lane_reap.is_child_running(ISSUE, probes)).toBe(true)
		expect(signalled).toStrictEqual([])
	})

	it('answers false when only the caller itself matches', () => {
		const probes = probes_over(
			{ matching: [process.pid], children: {}, parents: own_ancestry() },
			[],
		)

		expect(lane_reap.is_child_running(ISSUE, probes)).toBe(false)
	})
})

// joshuafolkken/kit#8845: `run:review` names the lane child it runs under as its gate's owner.
describe('lane_reap.own_child', () => {
	it('answers the matched process among the caller’s ancestors, never another lane’s child', () => {
		const probes = probes_over(
			{ matching: [CHILD, OWN_PARENT], children: {}, parents: own_ancestry() },
			[],
		)

		expect(lane_reap.own_child(ISSUE, probes)).toBe(OWN_PARENT)
	})

	it('answers undefined where no ancestor is the lane child', () => {
		const probes = probes_over({ matching: [CHILD], children: {}, parents: own_ancestry() }, [])

		expect(lane_reap.own_child(ISSUE, probes)).toBeUndefined()
	})
})

// joshuafolkken/kit#8845: an orphaned gate ends every process under it, never itself.
describe('lane_reap.descendants_of', () => {
	it('answers the whole tree under the pid and leaves the pid out', () => {
		const probes = probes_over(
			{
				matching: [],
				children: { [CHILD]: [LOOP_SHELL], [LOOP_SHELL]: [LOOP_SUBSHELL] },
				parents: own_ancestry(),
			},
			[],
		)

		expect(lane_reap.descendants_of(CHILD, probes)).toStrictEqual([LOOP_SHELL, LOOP_SUBSHELL])
	})

	it('answers the empty list for a pid with no children', () => {
		const probes = probes_over({ matching: [], children: {}, parents: own_ancestry() }, [])

		expect(lane_reap.descendants_of(CHILD, probes)).toStrictEqual([])
	})
})

// joshuafolkken/kit#2472: the Stop hook matches a carry record's owner against this chain.
describe('lane_reap.own_ancestry', () => {
	it('holds this process and every process above it', () => {
		const probes = probes_over({ matching: [], children: {}, parents: own_ancestry() }, [])

		expect([...lane_reap.own_ancestry(probes)]).toStrictEqual([process.pid, OWN_PARENT, INIT])
	})
})

describe('lane_reap.parse_pids', () => {
	it('reads one pid per line and drops blanks, init and non-numbers', () => {
		expect(
			lane_reap.parse_pids(`${String(CHILD)}\n\n 1\nfoo\n${String(LOOP_SHELL)}\n`),
		).toStrictEqual([CHILD, LOOP_SHELL])
	})
})
