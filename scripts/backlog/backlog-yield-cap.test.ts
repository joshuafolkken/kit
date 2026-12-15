import { RUN_STALLED_LABEL } from '#scripts/issue/issue-labels'
import { issue_outcome } from '#scripts/issue/issue-outcome'
import { session_language } from '#scripts/josh/session-language'
import { MS_PER_MINUTE } from '#scripts/lib/timeouts'
import { run_event_stream, type RunEvent } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_park_release } from '#scripts/run/park/run-park-release'
import { run_stalled } from '#scripts/run/park/run-stalled'
import { run_stalled_park } from '#scripts/run/park/run-stalled-park'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { backlog_drive } from './backlog-drive'
import { backlog_yield_cap } from './backlog-yield-cap'

const {
	PORTS,
	RETRY_NEXT,
	TRIP_CAUSE,
	WINDOW_MS,
	YIELD_CAP,
	body_of,
	capped,
	is_tripped,
	times_of,
} = backlog_yield_cap
const ISSUE = '6799'
const NOW = new Date('2026-11-08T16:30:00.000Z')

function ago(milliseconds: number): string {
	return new Date(NOW.getTime() - milliseconds).toISOString()
}

function note(text: string, at: string): RunEvent {
	return { pos: 0, kind: run_event_stream.EVENT_KIND.NOTE, text, at }
}

describe('backlog_yield_cap.is_tripped', () => {
	it('trips on YIELD_CAP yields within the window', () => {
		const times = Array.from({ length: YIELD_CAP }, (_, index) => ago(index * MS_PER_MINUTE))

		expect(is_tripped(times, NOW)).toBe(true)
	})

	it('does not trip one yield short of the cap', () => {
		const times = Array.from({ length: YIELD_CAP - 1 }, () => ago(0))

		expect(is_tripped(times, NOW)).toBe(false)
	})

	it('counts a yield on the window edge and drops one past it', () => {
		const inside = Array.from({ length: YIELD_CAP - 1 }, () => ago(0))

		expect(is_tripped([...inside, ago(WINDOW_MS)], NOW)).toBe(true)
		expect(is_tripped([...inside, ago(WINDOW_MS + 1)], NOW)).toBe(false)
	})
})

describe('backlog_yield_cap.times_of', () => {
	it("keeps only the issue's own yield notes", () => {
		const at = ago(0)
		const events = [
			note(`#${ISSUE} yielded its lane: held by #6798 · at: entry`, at),
			note('#6800 yielded its lane: held by #6798 · at: entry', at),
			note(`#${ISSUE} parked by backlog:drive`, at),
		]

		expect(times_of(events, ISSUE)).toStrictEqual([at])
	})

	// joshuafolkken/kit#8665: the yields that tripped the cap a retry lifted do not trip it again.
	it('counts only the yields after the issue was retried', () => {
		const before = Array.from({ length: YIELD_CAP }, (_, index) => ago(index * MS_PER_MINUTE))
		const yielded = `#${ISSUE} yielded its lane: held by #6798 · at: entry`
		const events = [
			...before.map((at) => note(yielded, at)),
			{ pos: 1, kind: run_event_stream.EVENT_KIND.ADD, text: `retry #${ISSUE}`, at: ago(0) },
			{ ...note(yielded, ago(0)), pos: 2 },
		]

		expect(times_of(events, ISSUE)).toStrictEqual([ago(0)])
		expect(is_tripped(times_of(events, ISSUE), NOW)).toBe(false)
	})
})

// joshuafolkken/kit#9773: a yield whose lane `run:merge` kept waits on its holder, not a loop.
describe('backlog_yield_cap.times_of — kept lanes (ac-f0fab4d4)', () => {
	const yielded = `#${ISSUE} yielded its lane: held by #6798 · at: entry`
	const kept = `#${ISSUE} kept its yielded lane: its branch has commits on no remote`

	it('does not count a yield run:merge kept, however often', () => {
		const events = Array.from({ length: YIELD_CAP }, () => [
			note(yielded, ago(0)),
			note(kept, ago(0)),
		])

		expect(times_of(events.flat(), ISSUE)).toStrictEqual([])
	})

	it('still counts a yield whose lane closed beside a kept one', () => {
		const events = [note(yielded, ago(1)), note(kept, ago(1)), note(yielded, ago(0))]

		expect(times_of(events, ISSUE)).toStrictEqual([ago(0)])
	})
})

describe('backlog_yield_cap.is_holder_merged (ac-43b76ae4)', () => {
	const yielded = note(`#${ISSUE} yielded its lane: held by #6798 · at: entry`, ago(2))
	const parked: RunEvent = {
		...note(`#${ISSUE} parked`, ago(1)),
		kind: run_event_stream.EVENT_KIND.PARK,
	}

	function merged(at: string, issue = '6798'): RunEvent {
		return { ...note(`#${issue} merged`, at), kind: run_event_stream.EVENT_KIND.MERGE }
	}

	it('reads the holder merged after the park', () => {
		const events = [yielded, parked, merged(ago(0))]

		expect(backlog_yield_cap.is_holder_merged(events, parked)).toBe(true)
	})

	it.each([
		['merged before the park', [yielded, merged(ago(3)), parked]],
		['another issue merged', [yielded, parked, merged(ago(0), '6800')]],
		['no yield names a holder', [parked, merged(ago(0))]],
	])('reads no merge where %s', (_case, events) => {
		expect(backlog_yield_cap.is_holder_merged(events, parked)).toBe(false)
	})

	it('reads no merge for a park that names no issue', () => {
		const unnamed = { ...parked, text: 'parked' }
		const events = [yielded, unnamed, merged(ago(0))]

		expect(backlog_yield_cap.is_holder_merged(events, unnamed)).toBe(false)
	})
})

describe('backlog_yield_cap.capped', () => {
	it('leaves a child collected as merged alone, whatever its recent yields', async () => {
		const parks: Array<string> = []
		const ports = {
			yields: async () => Array.from({ length: YIELD_CAP }, () => ago(0)),
			park: async (issue: string) => {
				parks.push(issue)
			},
			now: () => NOW,
		}
		const before = backlog_drive.initial_state([], NOW.toISOString())
		const after = await capped(ISSUE, 'merged', before, ports)

		expect(parks).toStrictEqual([])
		expect(after).toBe(before)
	})
})

describe('backlog_yield_cap.PORTS', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it("reads the issue's yield times off the run's event stream", async () => {
		const at = ago(0)

		vi.spyOn(run_event_stream_emit, 'current_events').mockResolvedValue([
			note(`#${ISSUE} yielded its lane: held by #6798 · at: entry`, at),
		])

		await expect(PORTS.yields(ISSUE)).resolves.toStrictEqual([at])
	})

	// joshuafolkken/kit#7076: a mechanical stop the drive's auto-retry re-offers, not a person's park.
	it('parks run:stalled with the trip cause, then releases the lane', async () => {
		const apply = vi.spyOn(run_stalled_park, 'apply').mockResolvedValue(true)
		const release = vi.spyOn(run_park_release, 'release').mockResolvedValue(0)

		await PORTS.park(ISSUE, 'body')

		expect(apply).toHaveBeenCalledWith(ISSUE, 'body', TRIP_CAUSE)
		expect(release).toHaveBeenCalledWith(ISSUE)
	})

	it('releases nothing when the run:stalled label did not land', async () => {
		vi.spyOn(run_stalled_park, 'apply').mockResolvedValue(false)
		const release = vi.spyOn(run_park_release, 'release').mockResolvedValue(0)

		await PORTS.park(ISSUE, 'body')

		expect(release).not.toHaveBeenCalled()
	})
})

describe('backlog_yield_cap.body_of', () => {
	const RE_OFFER = 're-offers it itself'

	afterEach(() => {
		vi.unstubAllEnvs()
	})

	it('names the label, the trip and the automatic re-offer in English under en, asking no person', () => {
		vi.stubEnv(session_language.ENV_KEY, 'en')
		const body = body_of(ISSUE)

		expect(body).toContain(`Parked with \`${RUN_STALLED_LABEL}\``)
		expect(body).toContain(RE_OFFER)
		expect(body).not.toContain('で止めました')
	})

	it.each(['ja', ''])(
		'writes the prose in Japanese for the session language %j (ac-bc8ebf54)',
		(lang) => {
			vi.stubEnv(session_language.ENV_KEY, lang)
			const body = body_of(ISSUE)

			expect(body).toContain(`\`${RUN_STALLED_LABEL}\` で止めました`)
			expect(body).toContain('自分で再提示します')
			expect(body).toContain(`\`${run_stalled.resume_of(ISSUE, true)}\``)
			expect(body).not.toContain(RE_OFFER)
			expect(body).not.toContain('then use')
		},
	)

	it.each(['en', 'ja'])(
		'marks the park with the drive re-offer as its next action under %j (ac-0973b473, ac-f1c836ea)',
		(lang) => {
			vi.stubEnv(session_language.ENV_KEY, lang)

			expect(issue_outcome.next_of(body_of(ISSUE))).toBe(RETRY_NEXT)
		},
	)
})
