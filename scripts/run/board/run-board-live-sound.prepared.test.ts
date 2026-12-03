import { setImmediate as turn } from 'node:timers/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { KeyReading } from './run-board-keys'
import { run_board_live_sound } from './run-board-live-sound'
import { run_board_preparing } from './run-board-preparing'
import { run_board_sound_prepare_book } from './run-board-sound-prepare-book'
import type { TypingSound } from './run-board-sound-typing'

// The start after a new build, where a preparer renders the theme's sounds (design F, F1): the loading
// box stays — no preparing box is written — while the start waits for the preparer, its thread free,
// and no longer than `READY_WAIT_MS`; past that the board starts.

const { READY_WAIT_MS, ready } = run_board_live_sound
const SOUND_OFF: KeyReading = { folded: undefined, sound: () => false }

interface Start {
	trill: TypingSound
	warm_theme: ReturnType<typeof vi.fn>
	answer: () => void
}

// A trill whose showing waits on the preparer until `answer`.
function waiting_start(): Start {
	const answered: Array<() => void> = []
	const warm_theme = vi.fn()

	return {
		warm_theme,
		answer: () => {
			for (const resolve of answered) resolve()
		},
		trill: {
			set: () => undefined,
			stop: () => undefined,
			preparing: () => true,
			warm_theme,
			until_ready: async () => {
				await new Promise<void>((resolve) => {
					answered.push(resolve)
				})
			},
		},
	}
}

// A start's board: its trill, its sleep, and a screen that records what is written.
interface StartBoard {
	writes: Array<string>
	board: Parameters<typeof ready>[0]
}

function board_of(trill: TypingSound, sleep: (ms: number) => Promise<void>): StartBoard {
	const writes: Array<string> = []

	return {
		writes,
		board: {
			typing_sound: trill,
			sleep,
			write: (text: string) => {
				writes.push(text)
			},
			size: () => ({ rows: 40, columns: 120 }),
		},
	}
}

afterEach(() => {
	run_board_sound_prepare_book.reset()
})

describe('run_board_live_sound.ready — a start whose sounds a preparer renders', () => {
	it('waits no longer than the cap, under the loading box, then starts', async () => {
		run_board_sound_prepare_book.offer(() => ({ post: () => undefined, close: () => undefined }))
		const start = waiting_start()
		const sleep = vi.fn(async () => {
			await turn()
		})
		const { board, writes } = board_of(start.trill, sleep)

		await ready(board, SOUND_OFF, undefined)

		expect(sleep).toHaveBeenCalledWith(READY_WAIT_MS)
		expect(start.warm_theme).toHaveBeenCalledTimes(1)
		expect(writes.join('')).not.toContain(run_board_preparing.WORDS)
	})

	it('starts as soon as the preparer answers, inside the cap', async () => {
		run_board_sound_prepare_book.offer(() => ({ post: () => undefined, close: () => undefined }))
		const start = waiting_start()
		const never = vi.fn(async () => {
			await new Promise<void>(() => undefined)
		})
		const { board } = board_of(start.trill, never)
		const started = ready(board, SOUND_OFF, undefined)

		start.answer()
		await started

		expect(start.warm_theme).toHaveBeenCalledTimes(1)
	})

	it('writes the preparing box and renders on its thread where no preparer is offered', async () => {
		const start = waiting_start()
		const { board, writes } = board_of(start.trill, async () => {
			await turn()
		})

		await ready(board, SOUND_OFF, undefined)

		expect(writes.join('')).toContain(run_board_preparing.WORDS)
	})
})
