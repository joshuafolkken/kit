import { launch_timing } from '#scripts/lane/launch-timing'
import {
	run_board_draw_ask,
	type DrawAsk,
	type DrawReply,
} from '#scripts/run/board/run-board-draw-ask'
import { run_board_fixture } from '#scripts/run/board/run-board-fixture'
import { run_board_gather, type GatherState } from '#scripts/run/board/run-board-gather'
import type { GatherPost } from '#scripts/run/board/run-board-gather-listen'
import { run_board_gather_thread } from '#scripts/run/board/run-board-gather-thread'
import type { BoardGather } from '#scripts/run/board/run-board-state'
import type { CueName } from '#scripts/run/board/sound/run-board-sound-cues'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_tick } from './run-board-tick'
import { run_board_tick_shown } from './run-board-tick-shown'
import { run_board_tick_worker, type DrawerHandle, type DrawerIo } from './run-board-tick-worker'

// joshuafolkken/kit#9216: the worker draws each base the board asks for over the rounds it posts
// itself — an ask a newer one replaced answered skipped, a draw that throws answered failed, its draw
// times carried on the answer — and a worker started again draws the round it was seeded with at once,
// its cue left out.

const { FIRST_ROUND, LOCAL, START } = run_board_fixture
const { FRESH_GATHER, read_of } = run_board_gather
const { LEAD_MS, setting_of, view_of } = run_board_draw_ask
const READ: GatherState = { ...FRESH_GATHER, local: LOCAL, read_ms: START }
const LATER_MS = 10_000
const CLOCK_STEP = 2
const FEW_ROUNDS = 3
const DRAWN = { answer: 1, written: { look: 'own' } }

// What the worker hands over for READ on a fresh board: its frame assembled.
function posted(): GatherPost {
	const data = { ...FIRST_ROUND.data, ...read_of(READ) }

	return run_board_gather_thread.post_of(FIRST_ROUND.board, READ, data, START).post
}

const SETTING = setting_of({ ...run_board_fixture.harness(LOCAL, []).ports, hits: undefined })

function ask_of(ask: number, at_ms = START): DrawAsk {
	return { ask, at_ms, setting: SETTING, view: view_of(run_board_tick.FRESH_STATE) }
}

interface Drawing {
	drawer: DrawerHandle
	replies: Array<DrawReply>
	next: () => Promise<DrawReply>
}

interface DrawingOptions {
	seed?: unknown
	io?: Partial<DrawerIo>
}

// A drawer whose answers are collected as they cross a thread; `next` waits for the first.
function drawing({ seed, io = {} }: DrawingOptions = {}): Drawing {
	const replies: Array<DrawReply> = []
	const woken: { wake?: () => void } = {}
	const drawer = run_board_tick_worker.drawer_of(
		{
			post: (reply) => {
				replies.push(structuredClone(reply))
				woken.wake?.()
			},
			link: (text) => text,
			now: () => START,
			clock: () => 0,
			...io,
		},
		seed,
	)

	async function next(): Promise<DrawReply> {
		if (replies.length === 0) {
			await new Promise<void>((resolve) => {
				woken.wake = resolve
			})
		}

		return replies[0] ?? { answer: 0, failed: 'no reply' }
	}

	return { drawer, replies, next }
}

const STOPPED = 'clock stopped'

// A clock that throws, so the draw timed on it throws.
function stopped(): number {
	throw new Error(STOPPED)
}

// A drawer fed READ's round and asked for one base at once.
function asked(options: DrawingOptions = {}): Drawing {
	const fed = drawing(options)

	fed.drawer.feed(posted())
	fed.drawer.ask(ask_of(1))

	return fed
}

describe('run_board_tick_worker.drawer_of — draws', () => {
	it('draws the base over the round the worker posted', async () => {
		const reply = await asked().next()

		expect(reply).toMatchObject(DRAWN)
		expect('written' in reply && reply.written?.text).toContain('lanes')
	})

	it('answers a draw that throws as failed', async () => {
		expect(await asked({ io: { clock: stopped } }).next()).toStrictEqual({
			answer: 1,
			failed: STOPPED,
		})
	})

	it("carries the draw's tick and view times on its answer", async () => {
		const at = { ms: 0 }

		function clock(): number {
			at.ms += CLOCK_STEP

			return at.ms
		}

		expect(await asked({ io: { clock } }).next()).toMatchObject({
			draws: { tick: [CLOCK_STEP], view: [CLOCK_STEP] },
		})
	})
})

// A drawer seeded with a round deciding a cue, asked for one base, with the ports its draw was handed:
// the round's cue sounds only through a `cue` port, and the board sounds it, not the worker.
async function seeded_draw(): Promise<{ reply: DrawReply; ports: unknown }> {
	const post = posted()
	const name: CueName = 'launch'
	const display = post.display === undefined ? undefined : { ...post.display, cue: name }
	const latest: BoardGather = { ...post.read, data: post.data, display }
	const { drawer, next } = drawing({ seed: { data: post.data, carried: undefined, latest } })
	const tick = vi.spyOn(run_board_tick_shown, 'tick')

	drawer.ask(ask_of(1))
	const reply = await next()

	return { reply, ports: tick.mock.calls[0]?.[1] }
}

describe('run_board_tick_worker.drawer_of — the round each draw reads', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('draws the round a worker started again was seeded with at once, sounding no cue', async () => {
		const { reply, ports } = await seeded_draw()

		expect(reply).toMatchObject({ ...DRAWN, fed: 0 })
		expect(ports).toBeDefined()
		expect(ports).not.toHaveProperty('cue')
	})

	it('stamps each answer with the rounds fed before its draw read its round', async () => {
		const { drawer, next } = drawing()

		drawer.feed(posted())
		drawer.feed(posted())
		drawer.ask(ask_of(1))

		expect(await next()).toMatchObject({ ...DRAWN, fed: 2 })
	})

	// The owner's decision on #9216 (2026-12-02): `run:board --serve` asks no draw, so a round held for
	// the first ask would pile up for as long as it serves.
	it('takes each round in as it is fed, holding none for a draw never asked', () => {
		const mark = vi.spyOn(launch_timing, 'mark')
		const { drawer } = drawing()

		for (let fed = 0; fed < FEW_ROUNDS; fed += 1) drawer.feed(posted())

		expect(mark).toHaveBeenCalledTimes(FEW_ROUNDS)
	})
})

describe('run_board_tick_worker.drawer_of — asks waiting for their moment', () => {
	afterEach(() => {
		vi.useRealTimers()
	})

	it('answers an ask a newer one replaced before its draw as skipped', () => {
		const { drawer, replies } = drawing()

		drawer.feed(posted())
		drawer.ask(ask_of(1, START + LATER_MS))
		drawer.ask(ask_of(2, START + LATER_MS))

		expect(replies).toStrictEqual([{ answer: 1, skipped: true }])
	})

	it('draws an ask ahead LEAD_MS before its second, not sooner', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		const { drawer, replies, next } = drawing()

		drawer.feed(posted())
		drawer.ask(ask_of(1, START + LEAD_MS + LATER_MS))
		await vi.advanceTimersByTimeAsync(LATER_MS - 1)

		expect(replies).toStrictEqual([])
		await vi.advanceTimersByTimeAsync(1)

		expect(await next()).toMatchObject(DRAWN)
	})
})
