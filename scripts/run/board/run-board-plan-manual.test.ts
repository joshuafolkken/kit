import type { OptedIn } from '#scripts/backlog/backlog-gate-scope'
import type { Plan } from '#scripts/backlog/backlog-plan-read'
import { backlog_waves } from '#scripts/backlog/backlog-waves'
import type { EpicChild } from '#scripts/epic/epic-graph'
import { git_gh_conditional } from '#scripts/gh/git-gh-conditional'
import { TRANSPORT_ENV_VAR } from '#scripts/gh/git-gh-transport'
import type { OpenIssueData } from '#scripts/git/git-schemas'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_plan, type PlanPorts } from './run-board-plan'

// A `run:manual` Issue is a board row whatever its `auto-ok`: the pool lists by `auto-ok`, so the open
// listing's `run:manual` rows join it. The classification is stubbed to one wave per set.

const REPO = 'joshuafolkken/kit'
const NO_AUTO_OK = 9804
const WITH_LANE = 5085
const OTHER = 3412
const MANUAL = [{ name: 'run:manual' }]

function row(number: number, labels: Array<{ name: string }> = []): OpenIssueData {
	return { number, title: `issue ${String(number)}`, createdAt: '2026-10-08T00:00:00Z', labels }
}

function child(number: number): EpicChild {
	return { number, repo: REPO, state: 'OPEN', labels: [], blocked_by: [] }
}

function plan_of(opted_in: OptedIn, exclude: ReadonlyArray<number>): Plan {
	return {
		result: {
			verdict: 'wait',
			candidates: [],
			waiting: opted_in.issues.map((issue) => child(issue.number)),
			blocked_on_people: [],
			anomalies: [],
		},
		repo: REPO,
		exclude,
		tracked: new Map(),
		scope: { standalone: new Set(), declared: new Map() },
	}
}

function ports(listing: ReadonlyArray<OpenIssueData>, pool: ReadonlyArray<number>): PlanPorts {
	return {
		fetch_open: vi.fn(async () => ({ rows: [...listing], is_capped: false })),
		fetch_opted_in: vi.fn(async () => ({
			kind: 'read' as const,
			issues: pool.map((number) => row(number)),
			cutoff: 'none' as const,
		})),
		fetch_relations: vi.fn(async () => undefined),
		classify: vi.fn(async (opted_in: OptedIn, exclude: ReadonlyArray<number>) =>
			plan_of(opted_in, exclude),
		),
	}
}

async function drawn(
	listing: ReadonlyArray<OpenIssueData>,
	pool: ReadonlyArray<number>,
): Promise<Array<number>> {
	const plan = await run_board_plan.read_plan({ issues: [], only: false }, ports(listing, pool))

	return (plan?.waves.waves ?? []).flat().map((entry) => entry.number)
}

beforeEach(() => {
	vi.spyOn(backlog_waves, 'build').mockImplementation((result) => ({
		waves: [result.waiting],
		unreached: [],
	}))
	vi.stubEnv(TRANSPORT_ENV_VAR, 'rest')
	vi.spyOn(git_gh_conditional, 'read_conditional').mockResolvedValue({ kind: 'unreadable' })
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_plan.read_plan — run:manual rows', () => {
	it('draws a run:manual issue that carries neither auto-ok nor run:lane', async () => {
		const listing = [row(NO_AUTO_OK, MANUAL), row(OTHER)]

		expect(await drawn(listing, [OTHER])).toStrictEqual([OTHER, NO_AUTO_OK])
	})

	it('draws an auto-ok run:lane run:manual issue once, as before', async () => {
		const listing = [row(WITH_LANE, [...MANUAL, { name: 'run:lane' }])]

		expect(await drawn(listing, [WITH_LANE])).toStrictEqual([WITH_LANE])
	})

	it('gives an added run:manual issue the blockers the relations read', async () => {
		const blocked_by = { nodes: [{ number: OTHER, state: 'OPEN' }] }
		const relations = {
			rows: [{ ...row(NO_AUTO_OK, MANUAL), blockedBy: blocked_by }],
			is_capped: false,
		}
		const read = ports([row(NO_AUTO_OK, MANUAL)], [])

		read.fetch_relations = vi.fn(async () => relations)
		await run_board_plan.read_plan({ issues: [], only: false }, read)

		const seen = vi.mocked(read.classify).mock.calls[0]?.[0].issues[0]

		expect(seen?.blockedBy).toStrictEqual(blocked_by)
	})

	it('leaves an open issue without run:manual out of the pool', async () => {
		expect(await drawn([row(NO_AUTO_OK), row(OTHER)], [OTHER])).toStrictEqual([OTHER])
	})
})
