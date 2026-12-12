import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_theme_codec_over_title } from './run-board-theme-codec-over-title'

// The ending's title lettering: our own five-row letters, hollow, slanted and deep by default, upright
// under `JOSH_BOARD_CODEC_TITLE=flat`, its pixels one cell wide where two do not fit.

const { lettering, mask_of } = run_board_theme_codec_over_title
const TITLE = 'LINK LOST'
const LETTERS = 8
const ROOM = 1000
const MASK_ROWS = 5

afterEach(() => {
	vi.unstubAllEnvs()
})

describe('run_board_theme_codec_over_title.mask_of', () => {
	it('sets the letters side by side in five rows, each as wide', () => {
		const mask = mask_of(TITLE)

		expect(mask).toHaveLength(MASK_ROWS)
		expect(new Set(mask.map((row) => row.length)).size).toBe(1)
		expect(mask.join('')).toContain('#')
	})
})

describe('run_board_theme_codec_over_title.lettering', () => {
	it('lays the face and its side the same size, a span per letter on every line', () => {
		const title = lettering(TITLE, ROOM)

		expect(title.side).toHaveLength(title.face.length)
		expect(title.spans).toHaveLength(title.face.length)
		expect(title.spans.every((line) => line.length === LETTERS)).toBe(true)
		expect(title.lean(0)).toBeGreaterThan(title.lean(title.face.length - 1))
	})

	it('draws the letters upright and without depth under flat', () => {
		vi.stubEnv('JOSH_BOARD_CODEC_TITLE', 'flat')
		const title = lettering(TITLE, ROOM)

		expect(title.side.every((line) => line === '')).toBe(true)
		expect(title.lean(0)).toBe(0)
	})

	it('narrows its pixels to one cell where two do not fit', () => {
		const wide = lettering(TITLE, ROOM)
		const narrow = lettering(TITLE, wide.w - 1)

		expect(narrow.w).toBeLessThan(wide.w)
	})
})
