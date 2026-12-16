import type { OpenIssueData } from '#scripts/git/git-schemas'
import { issue_human_stops } from '#scripts/issue/issue-human-stops'
import type { IdleHeading } from '#scripts/issue/issue-human-stops-labelled'
import { session_language } from '#scripts/josh/session-language'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { backlog_drive } from './backlog-drive'
import { backlog_drive_fixture } from './backlog-drive-fixture'
import { backlog_drive_idle, type IdlePorts, type ShortfallPorts } from './backlog-drive-idle'
import { backlog_drive_idle_words } from './backlog-drive-idle-words'

// joshuafolkken/kit#4015: the one notification an idle backlogrun sends — a watch with no child running.

// A test about the sent body's language stubs it itself. No suite-wide stub: the dated declaration's
// prefix is fixed at import in the import-time language, so a language switched after import no
// longer reads the fixture's dated body.
afterEach(() => {
	vi.unstubAllEnvs()
	vi.restoreAllMocks()
})

const { FIRST_CHILD, harness, offer, state } = backlog_drive_fixture
const DATE = '2026-10-20T09:30Z'
const NOW_MS = Date.parse('2026-10-18T00:00Z')
const PARKED = 4101
const DATED = 4102
const READY = 4103
const STALLED = 4104
const UNTRUSTED = 4105
const OVER_CAP = 4106
const IDLE_TEXT = 'idle body'
const SHORTFALL_TEXT = 'shortfall body'
const FREE_LANES = 3
const STALLED_LABEL = 'run:stalled'
const HOUR_MS = 3_600_000
const OWED_HOURS = 30
const OWED_MS = OWED_HOURS * HOUR_MS

// The pool as `auto_ok_cli.fetch_opted_in` answers it: each row's author trust already assembled.
function issue(number: number, extra: Partial<OpenIssueData> = {}): OpenIssueData {
	return {
		number,
		title: `Issue ${String(number)}`,
		createdAt: DATE,
		author_trusted: true,
		...extra,
	}
}

const POOL: ReadonlyArray<OpenIssueData> = [
	issue(PARKED, { labels: [{ name: 'auto-ok' }, { name: 'needs-decision' }] }),
	issue(DATED, { body: `## 背景\n\n- 実施可能日: ${DATE}\n\n## 現象\n` }),
	issue(READY, { labels: [{ name: 'auto-ok' }] }),
]

function idle_ports(overrides: Partial<IdlePorts>): IdlePorts {
	return {
		read_issues: async () => POOL,
		read_release_age: async () => undefined,
		emit: async (compose) => await compose(),
		send: async () => true,
		now_ms: () => NOW_MS,
		...overrides,
	}
}

describe('backlog_drive — the idle port', () => {
	it('notices a watch with nothing in flight', async () => {
		const { ports, idles } = harness({ offers: [{ ...offer('watch'), answer: 'parked' }] })

		await backlog_drive.run_pass(state(), true, ports)

		expect(idles).toHaveLength(1)
	})

	it('stays quiet while a child is still running, or on any other verdict', async () => {
		const running = harness({ offers: [offer('watch')] })
		const waiting = harness({ offers: [offer('wait')] })

		await backlog_drive.run_pass(state([FIRST_CHILD]), true, running.ports)
		await backlog_drive.run_pass(state(), true, waiting.ports)

		expect([...running.idles, ...waiting.idles]).toStrictEqual([])
	})

	it('stays quiet on a transient retry, which leaves the backlog unknown rather than empty', async () => {
		const { ports, idles } = harness({ offers: [{ ...offer('watch'), answer: 'blocked' }] })

		await backlog_drive.run_pass(state(), true, ports)

		expect(idles).toStrictEqual([])
	})
})

// joshuafolkken/kit#8332: a watch with a child still running is the shortfall, never the idle notice.
describe('backlog_drive — the shortfall port', () => {
	it('notices a watch with a child in flight, apart from the idle notice', async () => {
		const shortfall = vi.fn(async () => undefined)
		const { ports, idles } = harness({ offers: [{ ...offer('watch'), answer: 'exhausted' }] })

		await backlog_drive.run_pass(state([FIRST_CHILD]), true, { ...ports, shortfall })

		expect(shortfall).toHaveBeenCalledOnce()
		expect(idles).toStrictEqual([])
	})

	it('stays quiet with nothing in flight, on a retry, a drain or an unreadable listing, or on any other verdict', async () => {
		const shortfall = vi.fn(async () => undefined)
		const offers = [
			{ ...offer('watch'), answer: 'parked' },
			{ ...offer('watch'), answer: 'blocked' },
			{ ...offer('watch'), answer: 'candidates' },
			{ ...offer('watch'), answer: 'unreadable' },
			offer('wait'),
		]

		await Promise.all(
			offers.map(async (read, index) => {
				const { ports } = harness({ offers: [read] })
				const children = index === 0 ? [] : [FIRST_CHILD]

				await backlog_drive.run_pass(state(children), true, { ...ports, shortfall })
			}),
		)

		expect(shortfall).not.toHaveBeenCalled()
	})
})

function shortfall_ports(overrides: Partial<ShortfallPorts>): ShortfallPorts {
	return {
		free_lanes: async () => FREE_LANES,
		emit: async (compose) => await compose(),
		send: async () => true,
		...overrides,
	}
}

describe('backlog_drive_idle.shortfall', () => {
	it('sends once, naming the free lanes and the running children', async () => {
		vi.stubEnv(session_language.ENV_KEY, 'en')
		const send = vi.fn(async (_body: string) => true)

		await backlog_drive_idle.shortfall(state([FIRST_CHILD]), shortfall_ports({ send }))

		expect(send.mock.calls).toStrictEqual([[backlog_drive_idle.describe_shortfall(1, FREE_LANES)]])
	})

	it('does not repeat while the episode is already marked', async () => {
		const send = vi.fn(async () => true)

		await backlog_drive_idle.shortfall(
			state([FIRST_CHILD]),
			shortfall_ports({ emit: async () => undefined, send }),
		)

		expect(send).not.toHaveBeenCalled()
	})

	it('leaves the marker unwritten while every lane is taken', async () => {
		const emit = vi.fn(async () => SHORTFALL_TEXT)

		await backlog_drive_idle.shortfall(
			state([FIRST_CHILD]),
			shortfall_ports({ free_lanes: async () => 0, emit }),
		)

		expect(emit).not.toHaveBeenCalled()
	})

	it('drops an unreadable lane count unsent, so the watch carries on', async () => {
		const emit = vi.fn(async () => SHORTFALL_TEXT)
		const failing = shortfall_ports({
			free_lanes: async () => {
				throw new Error(SHORTFALL_TEXT)
			},
			emit,
		})

		await expect(backlog_drive_idle.shortfall(state(), failing)).resolves.toBeUndefined()
		expect(emit).not.toHaveBeenCalled()
	})
})

describe('backlog_drive_idle.describe', () => {
	it('lists the parked and the dated issues with the merged count', () => {
		const body = backlog_drive_idle.describe({ merged: 3, issues: POOL, now_ms: NOW_MS })

		expect(body).toContain('Merged this run: 3')
		expect(body).toContain(`#${String(PARKED)} Issue ${String(PARKED)}`)
		expect(body).toContain(`#${String(DATED)} Issue ${String(DATED)} — not before ${DATE}`)
		expect(body).not.toContain(`#${String(READY)}`)
	})

	it('says so when nothing is parked or dated, or the pool is unreadable', () => {
		const empty = backlog_drive_idle.describe({ merged: 0, issues: [], now_ms: NOW_MS })
		const unreadable = backlog_drive_idle.describe({ merged: 0, issues: undefined, now_ms: NOW_MS })

		expect(empty).toContain('Nothing parked or dated is left.')
		expect(unreadable).toContain('Remaining issues: unreadable')
	})

	// joshuafolkken/kit#4102: a mechanical park asks for a fix, not a decision, so it has its own heading.
	it('lists a run:stalled issue under its own heading, apart from the decisions', () => {
		const stalled = issue(STALLED, { labels: [{ name: STALLED_LABEL }] })
		const body = backlog_drive_idle.describe({
			merged: 0,
			issues: [...POOL, stalled],
			now_ms: NOW_MS,
		})

		expect(body).toContain(
			`Waiting on a decision (needs-decision):\n- #${String(PARKED)} Issue ${String(PARKED)}\n`,
		)
		expect(body).toContain(
			`Stalled mechanically (run:stalled):\n- #${String(STALLED)} Issue ${String(STALLED)}\n`,
		)
	})
})

// joshuafolkken/kit#4633: `backlog:next` holds an issue whose author lacks write access for a person,
// so the notice that asks for a person's hand names it.
describe('backlog_drive_idle.describe — an author without write access', () => {
	it('lists an issue whose author lacks write access as waiting on a person', () => {
		const untrusted = issue(UNTRUSTED, { author_trusted: false })
		const body = backlog_drive_idle.describe({
			merged: 0,
			issues: [...POOL, untrusted],
			now_ms: NOW_MS,
		})

		expect(body).toContain(
			`(author without write access):\n- #${String(UNTRUSTED)} Issue ${String(UNTRUSTED)}`,
		)
		expect(body).not.toContain(`- #${String(READY)}`)
	})
})

// joshuafolkken/kit#7080: every stop the registry lists for the notice gets its heading here.
describe('backlog_drive_idle.describe — the registry of a person stops', () => {
	it.each(issue_human_stops.idle_stops().filter((stop) => stop.label !== undefined))(
		'lists an issue carrying $key under its heading',
		(stop) => {
			const waiting = issue(PARKED, { labels: [{ name: stop.label ?? '' }] })
			const body = backlog_drive_idle.describe({ merged: 0, issues: [waiting], now_ms: NOW_MS })

			expect(body).toContain(
				`${stop.idle_heading?.en ?? ''}\n- #${String(PARKED)} Issue ${String(PARKED)}`,
			)
		},
	)

	it('lists already-done and needs-human-merge as waiting on a person', () => {
		const done = issue(PARKED, { labels: [{ name: 'already-done' }] })
		const merge = issue(STALLED, { labels: [{ name: 'needs-human-merge' }] })
		const body = backlog_drive_idle.describe({ merged: 0, issues: [done, merge], now_ms: NOW_MS })

		expect(body).toContain(`(already-done):\n- #${String(PARKED)}`)
		expect(body).toContain(`(needs-human-merge):\n- #${String(STALLED)}`)
	})
})

// joshuafolkken/kit#7074: `backlog:next` offers an issue over the size cap with a note rather than
// holding it, so the notice no longer names it as waiting on a person.
describe('backlog_drive_idle.describe — an estimate over the size cap', () => {
	it('names no issue over the cap as waiting on a person', () => {
		const body = `## 背景\n\n- 規模見積もり: 約 25 ファイル / 300 行（テスト除く）\n`
		const over = issue(OVER_CAP, { body })
		const text = backlog_drive_idle.describe({ merged: 0, issues: [...POOL, over], now_ms: NOW_MS })

		expect(text).not.toContain('size cap')
		expect(text).not.toContain(`- #${String(OVER_CAP)}`)
	})
})

describe('backlog_drive_idle.notify', () => {
	it('sends the body the marker appended', async () => {
		const send = vi.fn(async (_body: string) => true)

		await backlog_drive_idle.notify(state(), idle_ports({ send }))

		expect(send).toHaveBeenCalledOnce()
		expect(send.mock.calls[0]?.[0]).toContain(`#${String(PARKED)}`)
	})

	it('neither reads the pool nor sends while the episode is already marked', async () => {
		const send = vi.fn(async () => true)
		const read_issues = vi.fn(async () => POOL)

		await backlog_drive_idle.notify(
			state(),
			idle_ports({ emit: async () => undefined, send, read_issues }),
		)

		expect(read_issues).not.toHaveBeenCalled()
		expect(send).not.toHaveBeenCalled()
	})

	it('drops a failed read rather than raising it into the watch', async () => {
		const failing = idle_ports({
			emit: async () => {
				throw new Error(IDLE_TEXT)
			},
		})

		await expect(backlog_drive_idle.notify(state(), failing)).resolves.toBeUndefined()
	})
})

const JA_WORDS = backlog_drive_idle_words.JAPANESE_IDLE_WORDS
const EN_WORDS = backlog_drive_idle_words.ENGLISH_IDLE_WORDS

// A marker that appends every composed text to `streamed`, as the stream would.
function recording_emit(streamed: Array<string>): ShortfallPorts['emit'] {
	return async function emit(compose: () => Promise<string>): Promise<string> {
		const text = await compose()

		streamed.push(text)

		return text
	}
}

// The stream keeps the English text; only the sent body follows `JOSH_SESSION_LANG`.
async function streamed_and_sent(): Promise<{ streamed: Array<string>; sent: Array<string> }> {
	const streamed: Array<string> = []
	const sent: Array<string> = []

	const emit = recording_emit(streamed)

	vi.spyOn(run_event_stream_emit, 'emit_once_since_with').mockImplementation(
		async (_kind, _reset, compose) => await emit(compose),
	)
	await backlog_drive_idle.notify(
		state(),
		idle_ports({
			emit: backlog_drive_idle.emit_idle,
			send: async (body) => {
				sent.push(body)

				return true
			},
		}),
	)

	return { streamed, sent }
}

describe('backlog_drive_idle.notify — the session language', () => {
	it('streams the English body and sends the Japanese one under ja', async () => {
		vi.stubEnv(session_language.ENV_KEY, 'ja')

		const { streamed, sent } = await streamed_and_sent()

		expect(streamed).toHaveLength(1)
		expect(streamed[0]).toContain(EN_WORDS.idle_head)
		expect(sent).toHaveLength(1)
		expect(sent[0]).toContain(JA_WORDS.idle_head)
		expect(sent[0]).toContain(JA_WORDS.merged(0))
		expect(sent[0]).toContain(`#${String(PARKED)} Issue ${String(PARKED)}`)
		expect(sent[0]).not.toContain(EN_WORDS.idle_head)
	})

	it('sends the streamed English body unchanged under en', async () => {
		vi.stubEnv(session_language.ENV_KEY, 'en')

		const { streamed, sent } = await streamed_and_sent()

		expect(sent).toStrictEqual(streamed)
	})

	it('sends nothing when the episode is already marked', async () => {
		vi.spyOn(run_event_stream_emit, 'emit_once_since_with').mockResolvedValue(undefined)

		const send = vi.fn(async () => true)

		await backlog_drive_idle.notify(
			state(),
			idle_ports({ emit: backlog_drive_idle.emit_idle, send }),
		)

		expect(send).not.toHaveBeenCalled()
	})
})

describe('backlog_drive_idle.describe — the Japanese words', () => {
	it('renders every sentence in Japanese, keeping the issue rows and label names', () => {
		const stalled = issue(STALLED, { labels: [{ name: STALLED_LABEL }] })
		const reading = { merged: 2, issues: [...POOL, stalled], now_ms: NOW_MS }
		const body = backlog_drive_idle.describe(reading, JA_WORDS)

		expect(body).toContain(JA_WORDS.idle_head)
		expect(body).toContain(JA_WORDS.merged(2))
		expect(body).toContain(`${JA_WORDS.stalled_heading}\n- #${String(STALLED)}`)
		expect(body).toContain(`${JA_WORDS.dated_heading}\n- #${String(DATED)}`)
	})

	it('says so in Japanese when nothing is left, the pool is unreadable or a release is owed', () => {
		const empty = backlog_drive_idle.describe({ merged: 0, issues: [], now_ms: NOW_MS }, JA_WORDS)
		const unreadable = backlog_drive_idle.describe(
			{ merged: 0, issues: undefined, now_ms: NOW_MS, release_age_ms: OWED_MS },
			JA_WORDS,
		)

		expect(empty).toContain(JA_WORDS.nothing_left)
		expect(unreadable).toContain(JA_WORDS.unreadable)
		expect(unreadable).toContain('リリース待ち: 未リリースの最も古いマージは 30h 前。')
	})
})

// The labelled stops with their heading row, each one listed under its own label.
function labelled_headings(): Array<{ key: string; label: string; heading: IdleHeading }> {
	const rows: Array<{ key: string; label: string; heading: IdleHeading }> = []

	for (const { key, label, idle_heading } of issue_human_stops.idle_stops()) {
		if (label !== undefined && idle_heading !== undefined) {
			rows.push({ key, label, heading: idle_heading })
		}
	}

	return rows
}

const LABELLED_HEADINGS = labelled_headings()

describe('backlog_drive_idle.describe — the Japanese headings and dated wait', () => {
	it.each(LABELLED_HEADINGS)(
		'heads an issue carrying $key with the Japanese column',
		({ label, heading }) => {
			const waiting = issue(PARKED, { labels: [{ name: label }] })
			const reading = { merged: 0, issues: [waiting], now_ms: NOW_MS }
			const body = backlog_drive_idle.describe(reading, JA_WORDS)

			expect(body).toContain(`${heading.ja}\n- #${String(PARKED)}`)
			expect(body).not.toContain(heading.en)
		},
	)

	it('heads the untrusted author and the decision in Japanese', () => {
		const untrusted = issue(UNTRUSTED, { author_trusted: false })
		const reading = { merged: 0, issues: [...POOL, untrusted], now_ms: NOW_MS }
		const body = backlog_drive_idle.describe(reading, JA_WORDS)

		expect(body).toContain(`判断待ち（needs-decision）:\n- #${String(PARKED)}`)
		expect(body).toContain(
			`本文を保証する人待ち（書き込み権限のない作成者）:\n- #${String(UNTRUSTED)}`,
		)
	})

	it('words the dated wait in Japanese and keeps the date as declared', () => {
		const reading = { merged: 0, issues: POOL, now_ms: NOW_MS }

		expect(backlog_drive_idle.describe(reading, JA_WORDS)).toContain(
			`#${String(DATED)} Issue ${String(DATED)} — ${DATE} 以降`,
		)
		expect(backlog_drive_idle.describe(reading, EN_WORDS)).toContain(
			`#${String(DATED)} Issue ${String(DATED)} — not before ${DATE}`,
		)
	})
})

describe('backlog_drive_idle.describe_shortfall — the lead', () => {
	it('leads with the board phrase in English and its translation in Japanese', () => {
		expect(backlog_drive_idle.describe_shortfall(1, FREE_LANES)).toBe(
			`no issue ready to start: ${String(FREE_LANES)} lane(s) free, 1 running.`,
		)
		expect(backlog_drive_idle.describe_shortfall(1, FREE_LANES, JA_WORDS)).toBe(
			`着手できる Issue がない: 空きレーン ${String(FREE_LANES)}、実行中 1。`,
		)
	})
})

describe('backlog_drive_idle.shortfall — the session language', () => {
	it('streams the English shortfall and sends the Japanese one under ja', async () => {
		vi.stubEnv(session_language.ENV_KEY, 'ja')

		const streamed: Array<string> = []
		const send = vi.fn(async (_body: string) => true)

		await backlog_drive_idle.shortfall(
			state([FIRST_CHILD]),
			shortfall_ports({ emit: recording_emit(streamed), send }),
		)

		expect(streamed).toStrictEqual([backlog_drive_idle.describe_shortfall(1, FREE_LANES)])
		expect(send.mock.calls).toStrictEqual([
			[backlog_drive_idle.describe_shortfall(1, FREE_LANES, JA_WORDS)],
		])
		expect(send.mock.calls[0]?.[0]).toContain(`空きレーン ${String(FREE_LANES)}、実行中 1。`)
	})
})

const DAY_MS = 86_400_000
const RELEASE_OWED = 'Release owed'

async function sent_with(read_release_age: IdlePorts['read_release_age']): Promise<string> {
	const sent: Array<string> = []

	await backlog_drive_idle.notify(
		state(),
		idle_ports({
			read_release_age,
			send: async (body) => {
				sent.push(body)

				return true
			},
		}),
	)

	return sent.join('\n')
}

async function owed_age(): Promise<number> {
	return OWED_HOURS * HOUR_MS
}

async function day_age(): Promise<number> {
	return DAY_MS
}

async function unreadable_age(): Promise<number> {
	throw new Error('fetch failed')
}

describe('backlog_drive_idle.notify — the oldest unreleased merge', () => {
	it('adds one line once the oldest unreleased merge is past the limit', async () => {
		vi.stubEnv(session_language.ENV_KEY, 'en')

		expect(await sent_with(owed_age)).toContain(
			`${RELEASE_OWED}: oldest unreleased merge ${String(OWED_HOURS)}h ago.`,
		)
	})

	it('adds no line at or under the limit', async () => {
		expect(await sent_with(day_age)).not.toContain(RELEASE_OWED)
	})

	it('still sends the notice when the release history cannot be read', async () => {
		const body = await sent_with(unreadable_age)

		expect(body).toContain(`#${String(PARKED)}`)
		expect(body).not.toContain(RELEASE_OWED)
	})
})
