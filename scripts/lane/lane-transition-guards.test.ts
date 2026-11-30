import type { LaneInfo } from '#scripts/lane/lane-registry'
import type { HoldRead, RunHold } from '#scripts/run/hold/run-hold'
import { describe, expect, it } from 'vitest'
import { lane_transition_guards, type GuardReaders } from './lane-transition-guards'
import { lane_transition_table } from './lane-transition-table'

const ISSUE = '8777'
const OTHER = '8700'
const BRANCH = '8777-lane'
const HANDED_OFF = 'its handed-off run is starting or running'

function lane_of(is_stranded: boolean): LaneInfo {
	const lane: LaneInfo = {
		issue: ISSUE,
		branch: BRANCH,
		directory: '/lanes/8777',
		seat: undefined,
		development_port: undefined,
		preview_port: undefined,
		output: undefined,
		is_stranded,
	}

	return lane
}

function hold_of(issue: string): RunHold {
	return { issue, taken_at: new Date().toISOString(), pid: 1 }
}

interface ReaderFacts {
	lane?: LaneInfo
	has_branch?: boolean
	hold?: HoldRead
	// The issue a live handed-off child runs, or none.
	handed_off?: string
}

function readers_of(facts: ReaderFacts): GuardReaders {
	return {
		find_lane: async () => await facts.lane,
		branch_exists: async () => await (facts.has_branch ?? true),
		read_tree_hold: async () => await (facts.hold ?? { kind: 'free' }),
		handed_child_reason: async (issue) =>
			await (issue === facts.handed_off ? HANDED_OFF : undefined),
	}
}

describe('lane_transition_guards.rejection — work-tree-present on resume / restart', () => {
	it.each(['resume', 'restart'] as const)(
		'rejects %s on a lane with no record of it',
		async (event) => {
			const reason = await lane_transition_guards.rejection(event, ISSUE, readers_of({}))

			expect(reason).toBe('it has no lane')
		},
	)

	it.each(['resume', 'restart'] as const)('rejects %s on a gone work tree', async (event) => {
		const readers = readers_of({ lane: lane_of(true) })

		expect(await lane_transition_guards.rejection(event, ISSUE, readers)).toBe(
			'its work tree is gone',
		)
	})

	it.each(['resume', 'restart'] as const)('rejects %s on a gone branch', async (event) => {
		const readers = readers_of({ lane: lane_of(false), has_branch: false })

		expect(await lane_transition_guards.rejection(event, ISSUE, readers)).toBe(
			`its branch ${BRANCH} is gone`,
		)
	})

	it('allows a resume where the branch and the work tree exist', async () => {
		const readers = readers_of({ lane: lane_of(false) })

		expect(await lane_transition_guards.rejection('resume', ISSUE, readers)).toBeUndefined()
	})
})

describe('lane_transition_guards.rejection — checkout-not-held-by-another-run on merge', () => {
	it('rejects a merge on a checkout another run holds', async () => {
		const readers = readers_of({ hold: { kind: 'held', hold: hold_of(OTHER) } })

		expect(await lane_transition_guards.rejection('merge', ISSUE, readers)).toMatch(
			new RegExp(`held by .*#${OTHER}`, 'u'),
		)
	})

	it('rejects a merge on an unreadable hold record', async () => {
		const readers = readers_of({ hold: { kind: 'unreadable' } })

		expect(await lane_transition_guards.rejection('merge', ISSUE, readers)).toBe(
			'its run hold record is unreadable',
		)
	})

	it.each<[string, HoldRead]>([
		['its own run', { kind: 'held', hold: hold_of(ISSUE) }],
		['no run', { kind: 'free' }],
	])('allows a merge on a checkout held by %s', async (_label, hold) => {
		const readers = readers_of({ hold })

		expect(await lane_transition_guards.rejection('merge', ISSUE, readers)).toBeUndefined()
	})
})

// joshuafolkken/kit#9230: a live child is refused whether or not it has taken its hold yet, and its
// record alone refuses nothing once it has ended.
describe('lane_transition_guards.rejection — no-live-handed-off-child on launch', () => {
	it.each<[string, HoldRead]>([
		['before its hold', { kind: 'free' }],
		['after its hold', { kind: 'held', hold: hold_of(ISSUE) }],
	])('rejects a launch beside a live handed-off child %s', async (_label, hold) => {
		const readers = readers_of({ lane: lane_of(false), hold, handed_off: ISSUE })

		expect(await lane_transition_guards.rejection('launch', ISSUE, readers)).toBe(HANDED_OFF)
	})

	it.each<[string, ReaderFacts]>([
		[
			'once the child has ended, its hold left behind',
			{ hold: { kind: 'held', hold: hold_of(ISSUE) } },
		],
		['beside another issue’s child', { handed_off: OTHER }],
	])('allows a launch %s', async (_label, facts) => {
		const readers = readers_of({ lane: lane_of(false), ...facts })

		expect(await lane_transition_guards.rejection('launch', ISSUE, readers)).toBeUndefined()
	})

	it('names the guard, which tells a launch to wait', async () => {
		const readers = readers_of({ lane: lane_of(false), handed_off: ISSUE })

		expect(await lane_transition_guards.blocked('launch', ISSUE, readers)).toStrictEqual({
			guard: lane_transition_table.GUARD.NO_HANDED_CHILD,
			reason: HANDED_OFF,
		})
	})

	it('leaves restart alone, which stops the live child itself', async () => {
		const readers = readers_of({ lane: lane_of(false), handed_off: ISSUE })

		expect(await lane_transition_guards.rejection('restart', ISSUE, readers)).toBeUndefined()
	})
})

describe('lane_transition_guards.has_work_tree', () => {
	it('answers whether the lane is checked out on the given existing branch', () => {
		expect(lane_transition_guards.has_work_tree(lane_of(false), BRANCH)).toBe(true)
		expect(lane_transition_guards.has_work_tree(lane_of(false), `${OTHER}-other`)).toBe(false)
		expect(lane_transition_guards.has_work_tree(lane_of(true), BRANCH)).toBe(false)
		expect(lane_transition_guards.has_work_tree(undefined, BRANCH)).toBe(false)
	})
})
