import { setImmediate as turn } from 'node:timers/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { KeyReading } from './run-board-keys'
import { run_board_live_sound } from './run-board-live-sound'
import { run_board_sound_prepare_book } from './sound/run-board-sound-prepare-book'
import type { TypingSound } from './sound/run-board-sound-typing'

// The start after a new build, where the preparer makes the theme's sounds (design F, F1): the loading
// box stays — the start has no write, so it writes no other box — while the start waits for the
// preparer, its thread free, until it answers (`run-board-live-sound.wait.test.ts`); a board with no
// preparer offered waits for the same answer, failed at once, and renders nothing on its thread.

const { ready } = run_board_live_sound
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

// A sleep that never ends: the start asks for none.
async function never(): Promise<void> {
	await new Promise<void>(() => undefined)
}

afterEach(() => {
	run_board_sound_prepare_book.reset()
})

describe('run_board_live_sound.ready — a start whose sounds the preparer makes', () => {
	it.each([
		['a preparer is offered', true],
		['no preparer is offered', false],
	])('starts as soon as the showing is answered where %s', async (_name, is_offered) => {
		if (is_offered) {
			run_board_sound_prepare_book.offer(() => ({ post: () => undefined, close: () => undefined }))
		}

		const start = waiting_start()
		const started = ready({ typing_sound: start.trill, sleep: never }, SOUND_OFF, undefined)

		await turn()
		expect(start.warm_theme).not.toHaveBeenCalled()
		start.answer()
		await started

		expect(start.warm_theme).toHaveBeenCalledOnce()
	})
})
