import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { BusyRead } from '#scripts/epic/epic-busy'
import { epic_graph } from '#scripts/epic/epic-graph'
import { git_common_directory } from '#scripts/git/git-common-directory'
import {
	ALREADY_DONE_LABEL,
	IN_PROGRESS_LABEL,
	NEEDS_DECISION_LABEL,
} from '#scripts/issue/issue-labels'
import { issue_state_cli, type StateRead } from '#scripts/issue/issue-state-cli'
import { lane_plan } from '#scripts/lane/lane-plan'
import { lane_registry } from '#scripts/lane/lane-registry'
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
	vi.spyOn(lane_registry, 'lane_root_directory').mockResolvedValue(path.join(ROOT, 'no-lanes'))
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
const UNLISTED_PARKED = 9309

function labelled(number: number, label: string): PoolContext['opted_in']['issues'][number] {
	return { ...issue(number), labels: [{ name: label }] }
}

function parked_context(): PoolContext {
	const issues = [labelled(PARKED, NEEDS_DECISION_LABEL), labelled(DONE, ALREADY_DONE_LABEL)]

	return { ...CONTEXT, opted_in: { kind: 'read', issues, cutoff: 'none' } }
}

function state_of(state: string, labels: ReadonlyArray<string>): StateRead {
	return { kind: 'state', state: { state, labels, is_human_review: false } }
}

// A lane root holding a work tree (a `.git` entry) for each of `open`, and a bare leftover directory
// for each of `leftover`.
function lanes(open: ReadonlyArray<number>, leftover: ReadonlyArray<number> = []): void {
	const root = make_directory('lanes-')

	for (const number of [...open, ...leftover]) mkdirSync(path.join(root, String(number)))
	for (const number of open) writeFileSync(path.join(root, String(number), '.git'), 'gitdir: x')
	mkdirSync(path.join(root, '.seat-locks'))
	vi.spyOn(lane_registry, 'lane_root_directory').mockResolvedValue(root)
}

describe('backlog_gate_scope.gate_scope — a parked issue', () => {
	beforeEach(() => {
		lane_plan.record(
			{ issue: PARKED, paths: [PLANNED_FILE], planned_at: PLANNED_AT },
			process.cwd(),
		)
	})

	it('names a parked issue whose lane is still open, and no other', async () => {
		lanes([PARKED, DONE])

		const scope = await backlog_gate_scope.gate_scope(parked_context())

		expect(scope.parked).toStrictEqual([PARKED])
		expect([...(scope.declared.get(PARKED) ?? [])]).toStrictEqual([PLANNED_FILE])
	})

	it('names no parked issue once its lane is withdrawn', async () => {
		lanes([])

		const scope = await backlog_gate_scope.gate_scope(parked_context())

		expect(scope.parked).toStrictEqual([])
	})

	it('names no parked issue whose lane directory has no work tree left', async () => {
		lanes([], [PARKED])

		const scope = await backlog_gate_scope.gate_scope(parked_context())

		expect(scope.parked).toStrictEqual([])
	})

	it('names no parked issue when the lane root does not exist', async () => {
		vi.spyOn(lane_registry, 'lane_root_directory').mockResolvedValue(path.join(ROOT, 'absent'))

		const scope = await backlog_gate_scope.gate_scope(parked_context())

		expect(scope.parked).toStrictEqual([])
	})
})

// An open lane the opted-in listing misses, a named run without `auto-ok`, holds its paths too.
describe('backlog_gate_scope.gate_scope — a parked lane outside the listing', () => {
	it('reads the labels of an open lane the listing misses, and names it when parked', async () => {
		lanes([UNLISTED_PARKED])
		const read = vi
			.spyOn(issue_state_cli, 'read_issue')
			.mockResolvedValue(state_of('OPEN', [NEEDS_DECISION_LABEL]))

		const scope = await backlog_gate_scope.gate_scope(CONTEXT)

		expect(scope.parked).toStrictEqual([UNLISTED_PARKED])
		expect(read).toHaveBeenCalledWith(String(UNLISTED_PARKED))
	})

	it.each([
		['closed', state_of('CLOSED', [NEEDS_DECISION_LABEL])],
		['running', state_of('OPEN', [IN_PROGRESS_LABEL])],
		['unreadable', { kind: 'unreadable', reason: 'unreachable' } satisfies StateRead],
	])('names no unlisted lane whose issue reads %s', async (_name, state: StateRead) => {
		lanes([UNLISTED_PARKED])
		vi.spyOn(issue_state_cli, 'read_issue').mockResolvedValue(state)

		const scope = await backlog_gate_scope.gate_scope(CONTEXT)

		expect(scope.parked).toStrictEqual([])
	})

	it('reads no issue for a lane the listing carries', async () => {
		lanes([PARKED])
		const read = vi.spyOn(issue_state_cli, 'read_issue')

		await backlog_gate_scope.gate_scope(parked_context())

		expect(read).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#9766: a lane `run:merge` kept after its plan yielded holds its paths until relaunched.
describe('backlog_gate_scope.gate_scope — a kept yielded lane', () => {
	beforeEach(() => {
		lane_plan.record(
			{ issue: YIELDED, paths: [PLANNED_FILE], planned_at: PLANNED_AT, yielded: true },
			process.cwd(),
		)
	})

	it('names a yielded issue whose lane is still open as a holder', async () => {
		lanes([YIELDED])

		const scope = await backlog_gate_scope.gate_scope(CONTEXT)

		expect(scope.parked).toStrictEqual([YIELDED])
	})

	it('names no yielded issue once its lane is closed', async () => {
		lanes([])

		const scope = await backlog_gate_scope.gate_scope(CONTEXT)

		expect(scope.parked).toStrictEqual([])
	})
})
