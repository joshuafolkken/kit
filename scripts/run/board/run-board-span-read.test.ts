import { run_carry, type CarryRead } from '#scripts/run/carry/run-carry'
import type { EndedRun } from '#scripts/run/carry/run-carry-ended'
import { run_stranded_detect } from '#scripts/run/stranded/run-stranded-detect'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_read_fixture } from './run-board-read-fixture'
import { run_board_single } from './run-board-single'
import type { BoardSpan } from './run-board-span'
import { run_board_span_read } from './run-board-span-read'

// joshuafolkken/kit#7522: the span read `run:board` draws its run by, split out of `run-board-read.ts`.

const { CARRY, ENDED_AT, REPOSITORY, arrange } = run_board_read_fixture
const STARTED_AT = '2026-10-08T09:00:00.000Z'
const NONE: CarryRead = { kind: 'none' }
const TRANSCRIPT = '/home/.claude/projects/kit/session.jsonl'
const STOPPED: EndedRun = {
	invocation: 'backlogrun #3431 --only',
	started_at: STARTED_AT,
	ended_at: ENDED_AT,
	stopped: 'decision',
	session: 'abc',
}
const SINGLE: BoardSpan = {
	invocation: 'fullrun #7522',
	started_ms: Date.parse(STARTED_AT),
	ended_ms: undefined,
}
const NO_SPAN = {
	span: undefined,
	resume: undefined,
	transcript: undefined,
	roots: {},
	carry: undefined,
	is_stranded: false,
	is_session_active: false,
}

afterEach(() => vi.restoreAllMocks())

describe('run_board_span_read.span_here — no run', () => {
	it('reads no span where there is no repository', async () => {
		await expect(run_board_span_read.span_here(undefined, undefined)).resolves.toStrictEqual(
			NO_SPAN,
		)
	})

	it('reads no span where no run has started or ended', async () => {
		arrange(NONE, undefined)

		await expect(run_board_span_read.span_here(REPOSITORY, undefined)).resolves.toStrictEqual(
			NO_SPAN,
		)
	})
})

describe('run_board_span_read.span_here — a single run', () => {
	it('draws the single run this checkout holds and names no process', async () => {
		arrange(NONE, STOPPED)
		vi.spyOn(run_board_single, 'spans_here').mockResolvedValue([SINGLE])

		await expect(run_board_span_read.span_here(REPOSITORY, undefined)).resolves.toStrictEqual({
			...NO_SPAN,
			span: SINGLE,
			singles: [],
		})
	})

	// joshuafolkken/kit#7524: a root checkout's single run beside a carried run keeps the carried run's
	// frame and is drawn as a row of its own.
	it('keeps the carried run drawn and reads the held single run beside it', async () => {
		arrange({ kind: 'carried', carry: CARRY }, undefined)
		const spans_here = vi.spyOn(run_board_single, 'spans_here').mockResolvedValue([SINGLE])
		const table = vi.fn(async () => [])
		const here = await run_board_span_read.span_here(REPOSITORY, table)

		expect(here).toMatchObject({ carry: CARRY, singles: [SINGLE] })
		expect(here.span).not.toStrictEqual(SINGLE)
		expect(spans_here).toHaveBeenCalledWith(true, table)
	})

	it('draws the held single run where the carry record is unreadable', async () => {
		arrange({ kind: 'unreadable' }, undefined)
		vi.spyOn(run_board_single, 'spans_here').mockResolvedValue([SINGLE])

		await expect(run_board_span_read.span_here(REPOSITORY, undefined)).resolves.toStrictEqual({
			...NO_SPAN,
			span: SINGLE,
			singles: [],
		})
	})
})

// joshuafolkken/kit#8993: every checkout's single run is read, not only the root checkout's.
describe('run_board_span_read.span_here — several single runs', () => {
	const OTHER: BoardSpan = { ...SINGLE, invocation: 'halfrun #8993' }

	it('draws the first single run and reads the rest beside it', async () => {
		arrange(NONE, undefined)
		vi.spyOn(run_board_single, 'spans_here').mockResolvedValue([SINGLE, OTHER])

		await expect(run_board_span_read.span_here(REPOSITORY, undefined)).resolves.toStrictEqual({
			...NO_SPAN,
			span: SINGLE,
			singles: [OTHER],
		})
	})

	it('reads every single run beside a carried run', async () => {
		arrange({ kind: 'carried', carry: CARRY }, undefined)
		vi.spyOn(run_board_single, 'spans_here').mockResolvedValue([SINGLE, OTHER])

		await expect(run_board_span_read.span_here(REPOSITORY, undefined)).resolves.toMatchObject({
			carry: CARRY,
			singles: [SINGLE, OTHER],
		})
	})
})

// joshuafolkken/kit#7710: a stopped single run's hold stays, so it must not hide the backlogrun that
// ended after its stop.
describe('run_board_span_read.span_here — a stopped single run', () => {
	it('draws the backlogrun that ended after a stopped single run', async () => {
		arrange(NONE, STOPPED)
		const stopped = { ...SINGLE, ended_ms: Date.parse(STARTED_AT) }

		vi.spyOn(run_board_single, 'spans_here').mockResolvedValue([stopped])

		await expect(run_board_span_read.span_here(REPOSITORY, undefined)).resolves.toMatchObject({
			span: { invocation: STOPPED.invocation, ended_ms: Date.parse(ENDED_AT) },
			resume: 'abc',
		})
	})

	it('draws a stopped single run over the backlogrun that ended before its stop', async () => {
		arrange(NONE, STOPPED)
		const stopped = { ...SINGLE, ended_ms: Date.parse(ENDED_AT) + 1 }

		vi.spyOn(run_board_single, 'spans_here').mockResolvedValue([stopped])

		await expect(run_board_span_read.span_here(REPOSITORY, undefined)).resolves.toStrictEqual({
			...NO_SPAN,
			span: stopped,
			singles: [],
		})
	})
})

describe('run_board_span_read.span_here — the run’s record', () => {
	it('reads the stopped run with the session it resumes from', async () => {
		arrange(NONE, STOPPED)

		await expect(run_board_span_read.span_here(REPOSITORY, undefined)).resolves.toMatchObject({
			span: { started_ms: Date.parse(STARTED_AT), ended_ms: Date.parse(ENDED_AT) },
			resume: 'abc',
			carry: undefined,
		})
	})

	it('reads the carried run’s record and its parent’s transcript', async () => {
		const carry = { ...CARRY, owner_transcript: TRANSCRIPT }

		arrange({ kind: 'carried', carry }, undefined)

		await expect(run_board_span_read.span_here(REPOSITORY, undefined)).resolves.toMatchObject({
			carry,
			transcript: TRANSCRIPT,
			resume: undefined,
		})
		expect(run_carry.read_carry).toHaveBeenCalledWith(run_carry.carry_path(REPOSITORY))
	})

	it('reads whether the run is stranded from the repository’s records', async () => {
		arrange(NONE, STOPPED)
		const is_stranded_at = vi.spyOn(run_stranded_detect, 'is_stranded_at').mockReturnValue(true)

		await expect(run_board_span_read.span_here(REPOSITORY, undefined)).resolves.toMatchObject({
			is_stranded: true,
		})
		expect(is_stranded_at).toHaveBeenCalledWith(REPOSITORY, expect.any(Object))
	})
})
