import { setImmediate as turn } from 'node:timers/promises'
import type { Theme } from '#scripts/run/board/theme/run-board-theme-defs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_cue_file } from './run-board-sound-cue-file'
import type { Prepared } from './run-board-sound-prepare'
import { run_board_sound_prepare_host } from './run-board-sound-prepare-host'
import { run_board_sound_prepare_loop, type LoopPort } from './run-board-sound-prepare-loop'
import { run_board_sound_wav } from './run-board-sound-wav'

// The preparer's loop on a port of the test's: it produces only what it is asked, takes asks between
// jobs, tells each job's start and end, says it is idle, and ends only as the board closes it.

// The board's sources digest, as this code computes it.
const DIGEST = run_board_sound_wav.digest()
const SETUP = { digest: DIGEST }
const { node_host } = run_board_sound_prepare_host

interface Bench {
	port: LoopPort
	sent: Array<Record<string, unknown>>
	tell: (value: unknown) => void
}

function bench(): Bench {
	const listeners: Array<(value: unknown) => void> = []
	const sent: Array<Record<string, unknown>> = []

	return {
		sent,
		port: {
			on: (_event, listener) => {
				listeners.push(listener)
			},
			postMessage: (value) => {
				sent.push(value as Record<string, unknown>)
			},
		},
		tell: (value) => {
			for (const listener of listeners) listener(value)
		},
	}
}

function tally(theme: Theme, renders = 0): Prepared {
	return { theme, renders, cpu_ms: 0, wall_ms: 0 }
}

function events_of(sent: ReadonlyArray<Record<string, unknown>>, event: string): Array<unknown> {
	return sent.filter((message) => message['event'] === event).map((message) => message['theme'])
}

// Settles once the loop has said it is idle `times` times.
async function idle(bench_: Bench, times = 1): Promise<void> {
	if (bench_.sent.filter((message) => 'idle' in message).length >= times) return
	await turn()
	await idle(bench_, times)
}

// A job as the test records it: the theme, then the part's name and length, if it asks one.
function job_of(theme: string, { part }: { part?: readonly [string, number] | undefined }): string {
	return [theme, ...(part ?? []).map(String)].join(' ')
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_sound_prepare_loop.run — no sweep', () => {
	it('produces no theme it was not asked for: idle at once, until closed', async () => {
		const { port, sent, tell } = bench()
		const produced: Array<Theme> = []
		const running = run_board_sound_prepare_loop.run(port, SETUP, node_host, (theme) => {
			produced.push(theme)

			return tally(theme)
		})

		await idle({ port, sent, tell })
		tell({ close: true })
		await running

		expect([produced, events_of(sent, 'done')]).toStrictEqual([[], []])
	})
})

describe('run_board_sound_prepare_loop.run — the board’s cues', () => {
	it('makes the board’s cues as it starts, before its first job', async () => {
		const { port, sent, tell } = bench()
		const made = vi.spyOn(run_board_sound_cue_file, 'made').mockReturnValue()
		const running = run_board_sound_prepare_loop.run(port, SETUP, node_host, (theme) => {
			expect(made).toHaveBeenCalledOnce()

			return tally(theme)
		})

		await idle({ port, sent, tell })
		tell({ id: 'skynet', theme: 'skynet' })
		await idle({ port, sent, tell }, 2)
		tell({ close: true })
		await running

		expect([made.mock.calls.length, events_of(sent, 'done')]).toStrictEqual([1, ['skynet']])
	})
})

describe('run_board_sound_prepare_loop.run — jobs', () => {
	it('reports a failed job and goes on to the next', async () => {
		const { port, sent, tell } = bench()
		const running = run_board_sound_prepare_loop.run(port, SETUP, node_host, (theme) => {
			if (theme === 'skynet') throw new Error('store not writable')

			return tally(theme)
		})

		await idle({ port, sent, tell })
		tell({ id: 'skynet', theme: 'skynet' })
		tell({ id: 'wopr', theme: 'wopr' })
		await idle({ port, sent, tell }, 2)
		tell({ close: true })
		await running

		expect([events_of(sent, 'fail'), events_of(sent, 'done')]).toStrictEqual([['skynet'], ['wopr']])
	})
})

// A thread whose code computes another sources digest than the board gave it — a source file changed
// on disk since the board started — never takes the board's: it produces nothing and says so.
describe('run_board_sound_prepare_loop.run — another digest than the board’s', () => {
	it.each([['a digest of other sources'], [undefined]])(
		'produces nothing and reports the mismatch for %j',
		async (digest) => {
			const { port, sent } = bench()
			const produced: Array<Theme> = []

			await run_board_sound_prepare_loop.run(port, { digest }, node_host, (theme) => {
				produced.push(theme)

				return tally(theme)
			})

			expect([produced, sent]).toStrictEqual([[], [{ mismatch: true }]])
		},
	)

	it('reads the board’s digest from the thread’s start data', () => {
		expect(run_board_sound_prepare_loop.setup_of({ digest: DIGEST })).toStrictEqual({
			digest: DIGEST,
		})
	})
})

describe('run_board_sound_prepare_loop.run — the board asks', () => {
	it('works an ask that arrives while it idles, then idles again', async () => {
		const { port, sent, tell } = bench()
		const produced: Array<string> = []
		const running = run_board_sound_prepare_loop.run(port, SETUP, node_host, (theme, ask) => {
			produced.push(job_of(theme, ask))

			return tally(theme)
		})

		await idle({ port, sent, tell })
		tell({ id: 'rk800:opening:3000', theme: 'rk800', part: ['opening', 3000] })
		await idle({ port, sent, tell }, 2)
		tell({ close: true })
		await running

		expect(produced).toStrictEqual(['rk800 opening 3000'])
		expect(events_of(sent, 'start')).toHaveLength(1)
	})

	it('takes no ask for a theme it does not know', async () => {
		const { port, sent, tell } = bench()
		const running = run_board_sound_prepare_loop.run(port, SETUP, node_host, (theme) =>
			tally(theme),
		)

		await idle({ port, sent, tell })
		sent.length = 0
		tell({ theme: 'not-a-theme' })
		await turn()
		tell({ close: true })
		await running

		expect(events_of(sent, 'start')).toStrictEqual([])
	})
})
