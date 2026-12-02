import { describe, expect, it } from 'vitest'
import { run_board_fixture } from './run-board-fixture'
import { run_board_live } from './run-board-live'
import { run_board_paint } from './run-board-paint'
import { run_board_preparing } from './run-board-preparing'
import { run_board_screen } from './run-board-screen'
import { run_board_sound_quiet } from './run-board-sound-quiet-fixture'

// joshuafolkken/kit#9216: from the moment the board takes the screen until its first frame — its
// worker's start and first read — the screen says the board is being read, in the box the sound's mark
// is drawn in; the first frame's whole write clears it.

const { STOPPED, harness } = run_board_fixture
const SCREEN = run_board_screen.screen_of('live')
const SIZE = { rows: 24, columns: 80 }
const CLEAR = '\u{1B}[2J'

run_board_sound_quiet.each()

// A screen drawing 24-bit color, where the board runs its theme run.
function color_depth(): number {
	return run_board_paint.RGB_COLOR_DEPTH
}

describe('run_board_live.watch before the first frame', () => {
	it('says the board is being read on the entered screen, then clears it with the first frame', async () => {
		const { ports, frames } = harness(undefined, [])

		await expect(run_board_live.watch({ ...ports, size: () => SIZE }, undefined)).rejects.toBe(
			STOPPED,
		)

		expect(frames.slice(0, 2)).toStrictEqual([
			SCREEN.enter,
			run_board_preparing.text_of(SIZE, run_board_preparing.LOADING),
		])
		expect(frames[2]).toContain(CLEAR)
	})

	// A served page writes the box before its board starts (`run-board-web-main.ts` → `start`), through
	// the look the board's theme run draws in, so the board's own write of it changes nothing.
	it('writes the box in the look a served page writes it before the board starts', async () => {
		const { ports, frames } = harness(undefined, [])
		const early: Array<string> = []
		const board = { ...ports, size: () => SIZE, color_depth }
		const page = {
			write: (bytes: string) => {
				early.push(bytes)
			},
			size: () => SIZE,
		}

		run_board_live.entered(run_board_live.run_themed(page, 'flux'), SCREEN)
		await expect(run_board_live.watch(board, 'flux')).rejects.toBe(STOPPED)

		expect(frames.slice(0, 2)).toStrictEqual(early)
		expect(early[1]).not.toBe(run_board_preparing.text_of(SIZE, run_board_preparing.LOADING))
	})

	it('writes no box on a screen of unknown size', async () => {
		const { ports, frames } = harness(undefined, [])

		await expect(run_board_live.watch(ports, undefined)).rejects.toBe(STOPPED)

		expect(frames.some((frame) => frame.includes(run_board_preparing.LOADING))).toBe(false)
	})
})
