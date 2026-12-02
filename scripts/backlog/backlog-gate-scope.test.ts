import type { BusyRead } from '#scripts/epic/epic-busy'
import { epic_graph } from '#scripts/epic/epic-graph'
import { git_common_directory } from '#scripts/git/git-common-directory'
import { ALREADY_DONE_LABEL, NEEDS_DECISION_LABEL } from '#scripts/issue/issue-labels'
import { lane_plan } from '#scripts/lane/lane-plan'
import { lane_registry, type LaneInfo } from '#scripts/lane/lane-registry'
import { lane_state } from '#scripts/lane/lane-state'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { backlog_gate_scope, type PoolContext } from './backlog-gate-scope'

// joshuafolkken/kit#4864: a candidate waits on the files a running lane plans to edit as it waits on its
// body's. joshuafolkken/kit#5107: an issue that yielded its lane is named, so the offer puts it first.

const make_directory = temporary_directory('suite')
const ROOT = make_directory('backlog-gate-scope-')
const REPO = 'joshuafolkken/kit'
const RUNNING = 4858
const YIELDED = 5083
const BODY_FILE = 'scripts/backlog/backlog-rank.ts'
const PLANNED_FILE = 'scripts/lane/lane-overrun.ts'
const PLANNED_AT = '2026-10-25T03:10:00.000Z'
const UNLISTED = 7121

const BUSY: BusyRead = {
	kind: 'busy',
	issues: [{ number: UNLISTED, title: 'running', createdAt: PLANNED_AT, blockedBy: undefined }],
}

function issue(number: number): PoolContext['opted_in']['issues'][number] {
	return {
		number,
		title: 'Lane',
		labels: [],
		createdAt: '2026-10-25T00:00Z',
		body: `Touches \`${BODY_FILE}\`.`,
	}
}

const CONTEXT: PoolContext = {
	opted_in: { kind: 'read', issues: [issue(RUNNING), issue(YIELDED)], cutoff: 'none' },
	tracking: { kind: 'read', index: new Map(), cutoff: 'none' },
	repo: REPO,
	exclude: [],
	implement_rate: undefined,
}

beforeEach(() => {
	vi.spyOn(git_common_directory, 'repository').mockReturnValue(ROOT)
	vi.spyOn(lane_state, 'read_states').mockResolvedValue(new Map())
	lane_plan.record({ issue: RUNNING, paths: [PLANNED_FILE], planned_at: PLANNED_AT }, process.cwd())
})

describe('backlog_gate_scope.gate_scope', () => {
	it("reads a running lane's recorded plan in place of the paths its body declares", async () => {
		const scope = await backlog_gate_scope.gate_scope(CONTEXT)

		expect([...(scope.declared.get(RUNNING) ?? [])]).toStrictEqual([PLANNED_FILE])
	})

	it('names the issue whose lane yielded on a kept plan, and no other', async () => {
		lane_plan.record(
			{ issue: YIELDED, paths: [PLANNED_FILE], planned_at: PLANNED_AT, yielded: true },
			process.cwd(),
		)

		const scope = await backlog_gate_scope.gate_scope(CONTEXT)

		expect([...(scope.yielded ?? [])]).toStrictEqual([
			epic_graph.key_of({ number: YIELDED, repo: REPO }),
		])
	})

	// joshuafolkken/kit#7185: a running lane the opted-in listing misses declares its recorded plan.
	it('declares the recorded plan of a running lane outside the listing', async () => {
		lane_plan.record(
			{ issue: UNLISTED, paths: [PLANNED_FILE], planned_at: PLANNED_AT },
			process.cwd(),
		)

		const scope = await backlog_gate_scope.gate_scope(CONTEXT, BUSY)

		expect([...(scope.declared.get(UNLISTED) ?? [])]).toStrictEqual([PLANNED_FILE])
	})

	it('leaves a running lane outside the listing undeclared without the busy read', async () => {
		lane_plan.record(
			{ issue: UNLISTED, paths: [PLANNED_FILE], planned_at: PLANNED_AT },
			process.cwd(),
		)

		const scope = await backlog_gate_scope.gate_scope(CONTEXT)

		expect(scope.declared.has(UNLISTED)).toBe(false)
	})
})

// joshuafolkken/kit#9307: a parked issue holds its paths while its lane is open.
const PARKED = 9307
const DONE = 9308

function labelled(number: number, label: string): PoolContext['opted_in']['issues'][number] {
	return { ...issue(number), labels: [{ name: label }] }
}

function parked_context(): PoolContext {
	const issues = [labelled(PARKED, NEEDS_DECISION_LABEL), labelled(DONE, ALREADY_DONE_LABEL)]

	return { ...CONTEXT, opted_in: { kind: 'read', issues, cutoff: 'none' } }
}

function lane(number: number): LaneInfo {
	return {
		issue: String(number),
		branch: `${String(number)}-lane`,
		directory: `/lanes/${String(number)}`,
		seat: undefined,
		development_port: undefined,
		preview_port: undefined,
		output: undefined,
		is_stranded: false,
	}
}

describe('backlog_gate_scope.gate_scope — a parked issue', () => {
	beforeEach(() => {
		lane_plan.record(
			{ issue: PARKED, paths: [PLANNED_FILE], planned_at: PLANNED_AT },
			process.cwd(),
		)
	})

	it('names a parked issue whose lane is still open, and no other', async () => {
		vi.spyOn(lane_registry, 'list_lanes').mockResolvedValue([lane(PARKED), lane(DONE)])

		const scope = await backlog_gate_scope.gate_scope(parked_context())

		expect(scope.parked).toStrictEqual([PARKED])
		expect([...(scope.declared.get(PARKED) ?? [])]).toStrictEqual([PLANNED_FILE])
	})

	it('names no parked issue once its lane is withdrawn', async () => {
		vi.spyOn(lane_registry, 'list_lanes').mockResolvedValue([])

		const scope = await backlog_gate_scope.gate_scope(parked_context())

		expect(scope.parked).toStrictEqual([])
	})

	it('reads no lane while nothing listed is parked', async () => {
		const list_lanes = vi.spyOn(lane_registry, 'list_lanes')

		const scope = await backlog_gate_scope.gate_scope(CONTEXT)

		expect(scope.parked).toStrictEqual([])
		expect(list_lanes).not.toHaveBeenCalled()
	})
})
