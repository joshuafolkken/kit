import { describe, expect, it } from 'vitest'
import { run_board_control_characters } from './run-board-control-characters'
import { run_board_fixture } from './run-board-fixture'
import { run_board_live } from './run-board-live'
import { run_board_paint } from './run-board-paint'
import { run_board_preparing } from './run-board-preparing'
import { run_board_screen } from './run-board-screen'
import { run_board_sound_quiet } from './sound/run-board-sound-quiet-fixture'
import type { Theme } from './theme/run-board-theme-defs'

const { CSI } = run_board_control_characters

// joshuafolkken/kit#9216: from the moment the board takes the screen until its first frame — its
// worker's start and first read — the screen says the board is being read, in the box the sound's mark
// is drawn in; the first frame's whole write clears it.

const { STOPPED, harness } = run_board_fixture
const SCREEN = run_board_screen.screen_of('live')
const SIZE = { rows: 24, columns: 80 }
const CLEAR = `${CSI}2J`

const WHITE = `${CSI}97m`
const BOX = run_board_preparing.text_of(SIZE, run_board_preparing.LOADING)

run_board_sound_quiet.each()

// What the board writes before its first frame, launched in `theme` on a screen of `depth` colors.
async function written_before(
	theme: Theme | undefined,
	depth = run_board_paint.RGB_COLOR_DEPTH,
): Promise<Array<string>> {
	const { ports, frames } = harness(undefined, [])
	const board = { ...ports, size: () => SIZE, color_depth: () => depth }

	await expect(run_board_live.watch(board, theme)).rejects.toBe(STOPPED)

	return frames
}

describe('run_board_live.watch before the first frame', () => {
	it('says the board is being read on the entered screen, then clears it with the first frame', async () => {
		const frames = await written_before(undefined)

		// The enter goes through the theme's write, which a terminal drawing color paints over.
		expect(frames[0]).toContain(SCREEN.enter)
		expect(frames[1]).toBe(BOX)
		expect(frames[2]).toContain(CLEAR)
	})

	// The box shows before a theme is loaded, so it takes no theme's look: white, the bytes a served page
	// writes before its board starts (`run-board-web-main.test.ts`).
	it('writes the box white and alike in any theme, past the theme’s look', async () => {
		const [, plain] = await written_before(undefined)
		const [, themed] = await written_before('flux')

		expect([plain, themed]).toStrictEqual([BOX, BOX])
		expect(BOX).toContain(WHITE)
	})

	it('writes the box bold alone on a screen that draws no color', async () => {
		const [, box] = await written_before(undefined, run_board_paint.NO_COLOR_DEPTH)

		expect(box).toContain(run_board_preparing.LOADING)
		expect(box).not.toContain(WHITE)
	})

	it('writes no box on a screen of unknown size', async () => {
		const { ports, frames } = harness(undefined, [])

		await expect(run_board_live.watch(ports, undefined)).rejects.toBe(STOPPED)

		expect(frames.some((frame) => frame.includes(run_board_preparing.LOADING))).toBe(false)
	})
})
