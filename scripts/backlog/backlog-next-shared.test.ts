import { josh_command, type JoshResult } from '#scripts/josh/josh-run'
import { shared_cache_fixture } from '#scripts/josh/shared-cache-fixture'
import { run_event_stream, type RunEvent } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_headless } from '#scripts/run/headless/run-headless'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backlog_next_shared } from './backlog-next-shared'
import { backlog_offer_cli } from './backlog-offer-cli'
import { backlog_ready } from './backlog-ready'

// joshuafolkken/kit#4550: the drive's assignment and the arrival probe each asked `backlog:next` every
// minute, and each read the whole pool from GitHub for the same answer.

const ARGV = ['backlog:next', '--exclude', '1630']
const RUN: JoshResult = { code: 0, out: '4550\n4551', err: 'explanation' }
const TARGET = '/stream/target'
const AT = '2026-10-22T00:00:00.000Z'
const MINUTE_MS = 60_000

function event(pos: number): RunEvent {
	return { pos, kind: 'launch', text: `launched ${String(pos)}`, at: AT }
}

beforeEach(() => {
	vi.spyOn(run_event_stream_emit, 'stream_target').mockResolvedValue(TARGET)
	vi.spyOn(run_event_stream, 'read_last').mockReturnValue(event(1))
	vi.spyOn(josh_command, 'josh_run').mockResolvedValue(RUN)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)

	return shared_cache_fixture.isolate_shared_cache(backlog_next_shared.NEXT_CACHE)
})

afterEach(() => {
	vi.useRealTimers()
	vi.restoreAllMocks()
})

describe('backlog_next_shared.read', () => {
	it('answers a second ask within the minute without running backlog:next again', async () => {
		expect(await backlog_next_shared.read(ARGV)).toEqual(RUN)
		expect(await backlog_next_shared.read(ARGV)).toEqual(RUN)
		expect(josh_command.josh_run).toHaveBeenCalledOnce()
	})

	it('replays the kept explanation when the reader forwards standard error', async () => {
		await backlog_next_shared.read(ARGV)
		await backlog_next_shared.read(ARGV, true)

		expect(console.error).toHaveBeenCalledExactlyOnceWith(RUN.err)
	})
})

async function cache_wait(not_before_ms: number): Promise<JoshResult> {
	const wait = { code: 0, out: 'wait', err: `Next start time: ${String(not_before_ms)}` }

	vi.useFakeTimers({ now: Date.parse(AT) })
	vi.mocked(josh_command.josh_run).mockResolvedValueOnce(wait).mockResolvedValue(RUN)
	await backlog_next_shared.read(ARGV)

	return wait
}

describe('backlog_next_shared.read at a deadline', () => {
	it('refreshes a dated wait at the TTL to discover work changed outside the local stream', async () => {
		const not_before_ms = Date.parse(AT) + MINUTE_MS * 10
		const wait = await cache_wait(not_before_ms)

		vi.setSystemTime(Date.parse(AT) + MINUTE_MS - 1)
		expect(await backlog_next_shared.read(ARGV)).toEqual(wait)
		expect(josh_command.josh_run).toHaveBeenCalledOnce()
		vi.setSystemTime(Date.parse(AT) + MINUTE_MS)
		expect(await backlog_next_shared.read(ARGV)).toEqual(RUN)
		expect(josh_command.josh_run).toHaveBeenCalledTimes(2)
	})

	it('invalidates a dated wait before the normal cache TTL expires', async () => {
		const not_before_ms = Date.parse(AT) + 1

		await cache_wait(not_before_ms)
		vi.setSystemTime(not_before_ms)
		await backlog_next_shared.read(ARGV)

		expect(josh_command.josh_run).toHaveBeenCalledTimes(2)
	})
})

describe('backlog_next_shared.read once its answer is stale', () => {
	it('reads again once a new event lands on the stream', async () => {
		await backlog_next_shared.read(ARGV)
		vi.mocked(run_event_stream.read_last).mockReturnValue(event(2))
		await backlog_next_shared.read(ARGV)

		expect(josh_command.josh_run).toHaveBeenCalledTimes(2)
	})

	it('reads again once the minute has passed', async () => {
		vi.useFakeTimers({ now: Date.parse(AT) })
		await backlog_next_shared.read(ARGV)
		vi.setSystemTime(Date.parse(AT) + MINUTE_MS)
		await backlog_next_shared.read(ARGV)

		expect(josh_command.josh_run).toHaveBeenCalledTimes(2)
	})
})

describe('backlog_next_shared.read on an answer it does not keep', () => {
	it.each([
		['a failure', { code: 1, out: '' }],
		['a retry', { code: 0, out: 'retry' }],
	])('keeps no answer for %s', async (_name, result: JoshResult) => {
		vi.mocked(josh_command.josh_run).mockResolvedValue(result)
		await backlog_next_shared.read(ARGV)
		await backlog_next_shared.read(ARGV)

		expect(josh_command.josh_run).toHaveBeenCalledTimes(2)
	})
})

describe('backlog_next_shared.read across a backlogrun', () => {
	// joshuafolkken/kit#4483: with a free slot the usual state, the drive's offer and the arrival probe
	// both asked within the same minute.
	// Each side builds its own argv, so the test fails if the two ever stop agreeing on the key.
	it('runs backlog:next once for the drive and the arrival probe in one minute', async () => {
		vi.spyOn(run_headless, 'current_carry').mockResolvedValue(undefined)
		const drive = await backlog_next_shared.read(backlog_offer_cli.next_argv({}), true)
		const probe = await backlog_ready.read_backlog_next(MINUTE_MS)

		expect(probe).toEqual(drive)
		expect(josh_command.josh_run).toHaveBeenCalledOnce()
	})
})
