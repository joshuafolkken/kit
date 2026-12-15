import { session_language } from '#scripts/josh/session-language'
import type { RunEvent } from '#scripts/run/event/run-event-stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ParkedStop } from './run-ship-relaunch-cap'

const events_mock = vi.hoisted(() => vi.fn())
const emit_mock = vi.hoisted(() => vi.fn())
const add_label_mock = vi.hoisted(() => vi.fn())
const comment_mock = vi.hoisted(() => vi.fn())
const warn_mock = vi.hoisted(() => vi.fn())

vi.mock('#scripts/run/event/run-event-stream-emit', () => ({
	run_event_stream_emit: { all_events: events_mock, emit: emit_mock },
}))
vi.mock('#scripts/gh/git-gh-issue-write', () => ({
	git_gh_issue_write: { issue_add_label: add_label_mock, issue_try_comment: comment_mock },
}))
vi.mock('#scripts/notify/telegram-notify', () => ({ telegram_notify: { warn: warn_mock } }))

const { run_ship_relaunch_cap } = await import('./run-ship-relaunch-cap')

// joshuafolkken/kit#3999: a stopped ship relaunches its lane child only so many times since the issue's
// dispatch; past that the issue is parked and a person told.

const ISSUE = '3999'
const OTHER = '4001'
const BLOCKED = 'BLOCKED: Checks missing'
const RUN_STALLED = 'run:stalled'
const CAP_EXCEEDED = 'stop cap was exceeded'
const TIMEOUT_CAUSE = 'merge-wait timeout'
const CAP_CAUSE = 'ship-stop cap'
const JAPANESE_LEAD = '監督役が park しました'
const { MAX_SHIP_STOP_RELAUNCHES, STOP_KIND } = run_ship_relaunch_cap
const { MECHANICAL, REVIEW } = STOP_KIND

function event(kind: string, text: string): RunEvent {
	return { pos: 1, at: '2026-10-17T00:00:00.000Z', kind, text }
}

function dispatched(issue: string): RunEvent {
	return event('child-launch', `#${issue} dispatched`)
}

function stops(issue: string, count: number, reason = 'gate', cause = 'check'): Array<RunEvent> {
	return Array.from({ length: count }, () =>
		event('ship-stop', `#${issue} ${reason} failed (${cause}) — pnpm josh ship --log ${issue}`),
	)
}

const SIGNATURE = 'abc123 CodeQL, Unit Tests'

// A followup ship stop carrying `signature`, or one with none.
function signed(signature?: string, issue = ISSUE): RunEvent {
	const text = `#${issue} followup failed (check) — pnpm josh ship --log ${issue}`

	return signature === undefined
		? event('ship-stop', text)
		: { ...event('ship-stop', text), signature }
}

function parked(reason: string, cause: string, blocked?: string): ParkedStop {
	return { reason, stop: { stage: reason, cause }, blocked }
}

// joshuafolkken/kit#6864: the park event keeps its text and records the ship stop beside it.
function expect_park_event(cause: string, stop: ParkedStop['stop']): void {
	expect(emit_mock).toHaveBeenCalledWith('park', `#${ISSUE} parked (run:stalled: ${cause})`, {
		stop,
	})
}

beforeEach(() => {
	vi.stubEnv(session_language.ENV_KEY, 'en')
	events_mock.mockReset().mockResolvedValue([])
	emit_mock.mockReset()
	add_label_mock.mockReset().mockResolvedValue(true)
	comment_mock.mockReset().mockResolvedValue(true)
	warn_mock.mockReset().mockResolvedValue(true)
})

afterEach(() => {
	vi.unstubAllEnvs()
})

describe('run_ship_relaunch_cap.stops_since_dispatch', () => {
	it("counts only the issue's own ship stops", () => {
		const events = [...stops(ISSUE, 2), ...stops(OTHER, 3)]

		expect(run_ship_relaunch_cap.stops_since_dispatch(events, ISSUE, MECHANICAL)).toBe(2)
	})

	it('starts a new count at the latest dispatch of the issue', () => {
		const events = [...stops(ISSUE, 3), dispatched(ISSUE), ...stops(ISSUE, 1)]

		expect(run_ship_relaunch_cap.stops_since_dispatch(events, ISSUE, MECHANICAL)).toBe(1)
	})

	it("is not reset by another issue's dispatch", () => {
		const events = [...stops(ISSUE, 2), dispatched(OTHER), ...stops(ISSUE, 1)]

		expect(run_ship_relaunch_cap.stops_since_dispatch(events, ISSUE, MECHANICAL)).toBe(3)
	})

	it('counts review and mechanical stops apart', () => {
		const events = [...stops(ISSUE, 3, 'review'), ...stops(ISSUE, 1, 'round-2'), ...stops(ISSUE, 2)]

		expect(run_ship_relaunch_cap.stops_since_dispatch(events, ISSUE, REVIEW)).toBe(4)
		expect(run_ship_relaunch_cap.stops_since_dispatch(events, ISSUE, MECHANICAL)).toBe(2)
	})
})

// joshuafolkken/kit#4707: review stops and mechanical stops each have their own cap.
describe('run_ship_relaunch_cap.kind_of', () => {
	it.each([
		['review', REVIEW],
		['round-2', REVIEW],
		['gate', MECHANICAL],
		['followup', MECHANICAL],
		['conflict', MECHANICAL],
		[undefined, MECHANICAL],
	])('reads %s as a %s stop', (reason, kind) => {
		expect(run_ship_relaunch_cap.kind_of(reason)).toBe(kind)
	})
})

describe('run_ship_relaunch_cap.is_over', () => {
	it('relaunches up to the cap', async () => {
		events_mock.mockResolvedValue([dispatched(ISSUE), ...stops(ISSUE, MAX_SHIP_STOP_RELAUNCHES)])

		expect(await run_ship_relaunch_cap.is_over(ISSUE, 'gate')).toBe(false)
	})

	it('is over once the stops since the dispatch pass the cap', async () => {
		const over = MAX_SHIP_STOP_RELAUNCHES + 1

		events_mock.mockResolvedValue([dispatched(ISSUE), ...stops(ISSUE, over)])

		expect(await run_ship_relaunch_cap.is_over(ISSUE, 'gate')).toBe(true)
	})

	it('relaunches a followup stop after the review stops spent their own cap', async () => {
		const review_stops = stops(ISSUE, MAX_SHIP_STOP_RELAUNCHES, 'review')

		events_mock.mockResolvedValue([
			dispatched(ISSUE),
			...review_stops,
			...stops(ISSUE, 1, 'followup'),
		])

		expect(await run_ship_relaunch_cap.is_over(ISSUE, 'followup')).toBe(false)
	})

	it('is over once the review stops pass their cap, mechanical stops aside', async () => {
		const review_stops = stops(ISSUE, MAX_SHIP_STOP_RELAUNCHES, 'review')

		events_mock.mockResolvedValue([
			dispatched(ISSUE),
			...stops(ISSUE, 2),
			...review_stops,
			...stops(ISSUE, 1, 'round-2'),
		])

		expect(await run_ship_relaunch_cap.is_over(ISSUE, 'round-2')).toBe(true)
	})
})

describe('run_ship_relaunch_cap.park', () => {
	it('labels, comments, records the park and warns', async () => {
		expect(await run_ship_relaunch_cap.park(ISSUE, parked('round-2', 'finding'))).toBe(true)

		expect(add_label_mock).toHaveBeenCalledWith(ISSUE, RUN_STALLED)
		expect(String(comment_mock.mock.calls[0]?.[1])).toContain(`pnpm josh ship --log ${ISSUE}`)
		expect(String(comment_mock.mock.calls[0]?.[1])).toContain('the review stop cap was exceeded')
		expect_park_event(CAP_CAUSE, { stage: 'round-2', cause: 'finding' })
		expect(warn_mock).toHaveBeenCalledWith(
			expect.objectContaining({ body: expect.stringContaining('round-2') as unknown }),
		)
		expect(warn_mock).toHaveBeenCalledWith(
			expect.objectContaining({ body: expect.stringContaining('review stops passed') as unknown }),
		)
	})

	// joshuafolkken/kit#5780: a park on a timed-out merge wait names the missing context, which
	// `run:board` reads off the park event.
	it('records and comments the block a timed-out merge wait named as the cause', async () => {
		expect(await run_ship_relaunch_cap.park(ISSUE, parked('followup', 'check', BLOCKED))).toBe(true)

		expect(String(comment_mock.mock.calls[0]?.[1])).toContain(BLOCKED)
		expect_park_event(BLOCKED, { stage: 'followup', cause: 'check' })
	})

	it('reports no park and tells nobody when the label was refused', async () => {
		add_label_mock.mockResolvedValue(false)

		expect(await run_ship_relaunch_cap.park(ISSUE, parked('gate', 'check'))).toBe(false)
		expect(emit_mock).not.toHaveBeenCalled()
		expect(warn_mock).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#5775: a timed-out merge wait parks at once, so its comment names no cap.
describe('run_ship_relaunch_cap.park_timed_out', () => {
	it('parks a timed-out merge wait, naming the timeout rather than the cap', async () => {
		expect(await run_ship_relaunch_cap.park_timed_out(ISSUE, parked('followup', 'timeout'))).toBe(
			true,
		)

		const comment = String(comment_mock.mock.calls[0]?.[1])

		expect(comment).toContain('the merge wait at `followup` timed out')
		expect(comment).not.toContain(CAP_EXCEEDED)
		expect_park_event(TIMEOUT_CAUSE, { stage: 'followup', cause: 'timeout' })
		expect(warn_mock).toHaveBeenCalledWith(
			expect.objectContaining({ issue_title: `Merge wait timed out #${ISSUE}` }),
		)
	})

	it('names the block the wait logged as the cause', async () => {
		await run_ship_relaunch_cap.park_timed_out(ISSUE, parked('followup', 'timeout', BLOCKED))

		expect(String(comment_mock.mock.calls[0]?.[1])).toContain(`Cause: \`${BLOCKED}\``)
		expect_park_event(BLOCKED, { stage: 'followup', cause: 'timeout' })
	})

	it('tells nobody when its park label was refused', async () => {
		add_label_mock.mockResolvedValue(false)

		expect(await run_ship_relaunch_cap.park_timed_out(ISSUE, parked('followup', 'timeout'))).toBe(
			false,
		)
		expect(emit_mock).not.toHaveBeenCalled()
		expect(warn_mock).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#6848: a CI outage that outlasted every followup rerun spent the stop cap before it
// parked, and the park named no CI cause.
describe('run_ship_relaunch_cap — CI-infrastructure reruns spent', () => {
	it('leaves its stops out of the count', () => {
		const events = [
			dispatched(ISSUE),
			...stops(ISSUE, 6, 'followup', 'ci-infra'),
			...stops(ISSUE, 1),
		]

		expect(run_ship_relaunch_cap.stops_since_dispatch(events, ISSUE, MECHANICAL)).toBe(1)
	})

	it('parks it run:stalled on the CI infrastructure, naming no cap or timeout', async () => {
		const stop = { stage: 'followup', cause: 'ci-infra' }

		expect(await run_ship_relaunch_cap.park_at_once(ISSUE, parked('followup', 'ci-infra'))).toBe(
			true,
		)

		const comment = String(comment_mock.mock.calls[0]?.[1])

		expect(add_label_mock).toHaveBeenCalledWith(ISSUE, RUN_STALLED)
		expect(add_label_mock).not.toHaveBeenCalledWith(ISSUE, 'needs-decision')
		expect(comment).toContain('CI infrastructure failures outlasted every rerun at `followup`')
		expect(comment).not.toContain(CAP_EXCEEDED)
		expect(comment).not.toContain('timed out')
		expect_park_event('CI infrastructure failure', stop)
	})

	it('parks a timed-out merge wait as one', async () => {
		await run_ship_relaunch_cap.park_at_once(ISSUE, parked('followup', 'timeout'))

		expect_park_event(TIMEOUT_CAUSE, { stage: 'followup', cause: 'timeout' })
	})
})

// joshuafolkken/kit#9360: a head GitHub ran nothing for parks at once and spends no relaunch.
describe('run_ship_relaunch_cap — no pull_request run', () => {
	it('leaves its stops out of the count and parks them on their own cause', async () => {
		const events = [dispatched(ISSUE), ...stops(ISSUE, 6, 'followup', 'no-runs')]

		expect(run_ship_relaunch_cap.stops_since_dispatch(events, ISSUE, MECHANICAL)).toBe(0)
		expect(await run_ship_relaunch_cap.park_at_once(ISSUE, parked('followup', 'no-runs'))).toBe(
			true,
		)
		expect(String(comment_mock.mock.calls[0]?.[1])).toContain(
			'GitHub started no `pull_request` run',
		)
		expect_park_event('no pull_request run', { stage: 'followup', cause: 'no-runs' })
	})
})

// joshuafolkken/kit#9738: a followup red on the same checks at the same head as the stop before it
// parks at once, since the relaunch between them re-ran nothing in CI.
describe('run_ship_relaunch_cap.is_repeat_of', () => {
	it('is true for two equal signatures since dispatch', () => {
		const events = [dispatched(ISSUE), signed(SIGNATURE), signed(SIGNATURE)]

		expect(run_ship_relaunch_cap.is_repeat_of(events, ISSUE)).toBe(true)
	})

	it.each(['def456 CodeQL, Unit Tests', 'abc123 CodeQL'])(
		'is false when the head or the checks differ: %s',
		(previous) => {
			const events = [dispatched(ISSUE), signed(previous), signed(SIGNATURE)]

			expect(run_ship_relaunch_cap.is_repeat_of(events, ISSUE)).toBe(false)
		},
	)

	it('is false on the first stop, across a dispatch, or with no signature', () => {
		const repeat_of = run_ship_relaunch_cap.is_repeat_of
		const across = [signed(SIGNATURE), dispatched(ISSUE), signed(SIGNATURE)]

		expect(repeat_of([dispatched(ISSUE), signed(SIGNATURE)], ISSUE)).toBe(false)
		expect(repeat_of(across, ISSUE)).toBe(false)
		expect(repeat_of([dispatched(ISSUE), signed(), signed()], ISSUE)).toBe(false)
	})

	it("reads only the issue's own stops", () => {
		const events = [
			dispatched(ISSUE),
			signed(SIGNATURE),
			signed(SIGNATURE, OTHER),
			signed(SIGNATURE),
		]

		expect(run_ship_relaunch_cap.is_repeat_of(events, ISSUE)).toBe(true)
	})
})

describe('run_ship_relaunch_cap.park_at_once — same red checks at the same head', () => {
	it('parks a same-checks stop on its own cause', async () => {
		const stop = { stage: 'followup', cause: 'same-checks' }

		expect(await run_ship_relaunch_cap.park_at_once(ISSUE, parked(stop.stage, stop.cause))).toBe(
			true,
		)
		expect(String(comment_mock.mock.calls[0]?.[1])).toContain(
			'on the same failed checks at the same head',
		)
		expect_park_event('same red checks at the same head', stop)
	})
})

// joshuafolkken/kit#9308: a stop no lane child receives parks at once, naming the stage and its cause.
describe('run_ship_relaunch_cap.park_unattended', () => {
	it('parks it run:stalled and warns that the detached ship stopped', async () => {
		const stop = { stage: 'followup', cause: 'check' }

		expect(await run_ship_relaunch_cap.park_unattended(ISSUE, parked('followup', 'check'))).toBe(
			true,
		)

		const comment = String(comment_mock.mock.calls[0]?.[1])

		expect(add_label_mock).toHaveBeenCalledWith(ISSUE, RUN_STALLED)
		expect(comment).toContain('the detached ship stopped at `followup` (cause: `check`)')
		expect(comment).toContain(`pnpm josh ship --log ${ISSUE}`)
		expect_park_event('unattended ship stop', stop)
		expect(warn_mock).toHaveBeenCalledWith(
			expect.objectContaining({ issue_title: `Detached ship stopped #${ISSUE}` }),
		)
	})

	it('keeps its class ahead of a timed-out merge wait’s block on the park event', async () => {
		await run_ship_relaunch_cap.park_unattended(ISSUE, parked('followup', 'timeout', BLOCKED))

		expect_park_event(`unattended ship stop: ${BLOCKED}`, { stage: 'followup', cause: 'timeout' })
		expect(String(comment_mock.mock.calls[0]?.[1])).toContain(`Cause: \`${BLOCKED}\``)
	})
})

// joshuafolkken/kit#7709: the prose follows the session language; what `run:board` reads does not.
describe('run_ship_relaunch_cap — session language', () => {
	it.each([
		['ja', JAPANESE_LEAD],
		['', JAPANESE_LEAD],
		['en', 'Parked by the `josh ship` supervisor'],
	])('comments in the %j session language, keeping the cause', async (lang, prose) => {
		vi.stubEnv(session_language.ENV_KEY, lang)
		await run_ship_relaunch_cap.park_timed_out(ISSUE, parked('followup', 'timeout', BLOCKED))

		const comment = String(comment_mock.mock.calls[0]?.[1])

		expect(comment).toContain(prose)
		expect(comment).toContain(`Cause: \`${BLOCKED}\``)
		expect(comment).toContain(`pnpm josh ship --log ${ISSUE}`)
		expect_park_event(BLOCKED, { stage: 'followup', cause: 'timeout' })
		expect(warn_mock).toHaveBeenCalledWith(
			expect.objectContaining({ issue_title: `Merge wait timed out #${ISSUE}` }),
		)
	})

	it.each(['ja', 'en'])('records the cap park cause unchanged under %j', async (lang) => {
		vi.stubEnv(session_language.ENV_KEY, lang)
		await run_ship_relaunch_cap.park(ISSUE, parked('gate', 'check'))

		expect_park_event(CAP_CAUSE, { stage: 'gate', cause: 'check' })
	})
})
