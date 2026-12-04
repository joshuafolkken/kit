import { setImmediate as turn } from 'node:timers/promises'
import { describe, expect, it } from 'vitest'
import type { Prepared } from './run-board-sound-prepare'
import { run_board_sound_prepare_loop, type LoopPort } from './run-board-sound-prepare-loop'
import { run_board_sound_wav } from './run-board-sound-wav'
import { run_board_theme_defs, type Theme } from './run-board-theme-defs'

// The preparer's loop on a port of the test's: it sweeps every theme once, the shown ones first, takes
// asks between jobs, tells each job's start and end, says it is idle, and ends only as the board
// closes it.

const { THEMES } = run_board_theme_defs
// The board's sources digest, as this code computes it.
const DIGEST = run_board_sound_wav.digest()
// A start with no theme first.
const SETUP = { first: [], digest: DIGEST }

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

function by_name(left: string, right: string): number {
	return left.localeCompare(right)
}

// A job as the test records it: the theme, then the part's name and length, if it asks one.
function job_of(theme: string, { part }: { part?: readonly [string, number] | undefined }): string {
	return [theme, ...(part ?? []).map(String)].join(' ')
}

describe('run_board_sound_prepare_loop.run — the sweep', () => {
	it('produces every theme once, the first ones first, then idles until closed', async () => {
		const { port, sent, tell } = bench()
		const produced: Array<Theme> = []
		const first: Array<Theme> = ['rk800', 'wopr']
		const running = run_board_sound_prepare_loop.run(port, { ...SETUP, first }, (theme) => {
			produced.push(theme)

			return tally(theme)
		})

		await idle({ port, sent, tell })
		tell({ close: true })
		await running

		expect(produced.slice(0, 2)).toStrictEqual(['rk800', 'wopr'])
		expect(produced.toSorted(by_name)).toStrictEqual([...THEMES].toSorted(by_name))
		expect(events_of(sent, 'done')).toHaveLength(THEMES.length)
	})

	it('reports a failed job and goes on to the next', async () => {
		const { port, sent, tell } = bench()
		const running = run_board_sound_prepare_loop.run(port, SETUP, (theme) => {
			if (theme === 'magi') throw new Error('store not writable')

			return tally(theme)
		})

		await idle({ port, sent, tell })
		tell({ close: true })
		await running

		expect(events_of(sent, 'fail')).toStrictEqual(['magi'])
		expect(events_of(sent, 'done')).toHaveLength(THEMES.length - 1)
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

			await run_board_sound_prepare_loop.run(port, { first: ['rk800'], digest }, (theme) => {
				produced.push(theme)

				return tally(theme)
			})

			expect([produced, sent]).toStrictEqual([[], [{ mismatch: true }]])
		},
	)

	it('reads the board’s digest from the thread’s start data', () => {
		expect(
			run_board_sound_prepare_loop.setup_of({ first: ['rk800'], digest: DIGEST }),
		).toStrictEqual({
			first: ['rk800'],
			digest: DIGEST,
		})
	})
})

describe('run_board_sound_prepare_loop.run — the board asks', () => {
	it('works an ask that arrives while it idles, then idles again', async () => {
		const { port, sent, tell } = bench()
		const produced: Array<string> = []
		const running = run_board_sound_prepare_loop.run(port, SETUP, (theme, ask) => {
			produced.push(job_of(theme, ask))

			return tally(theme)
		})

		await idle({ port, sent, tell })
		tell({ id: 'rk800:opening:3000', theme: 'rk800', part: ['opening', 3000] })
		await idle({ port, sent, tell }, 2)
		tell({ close: true })
		await running

		expect(produced.at(-1)).toBe('rk800 opening 3000')
		expect(events_of(sent, 'start')).toHaveLength(THEMES.length + 1)
	})

	it('takes no ask for a theme it does not know', async () => {
		const { port, sent, tell } = bench()
		const running = run_board_sound_prepare_loop.run(port, SETUP, (theme) => tally(theme))

		await idle({ port, sent, tell })
		sent.length = 0
		tell({ theme: 'not-a-theme' })
		await turn()
		tell({ close: true })
		await running

		expect(events_of(sent, 'start')).toStrictEqual([])
	})
})
