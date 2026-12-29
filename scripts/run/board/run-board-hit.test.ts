import { describe, expect, it } from 'vitest'
import { run_board_control_characters } from './run-board-control-characters'
import { run_board_hit, type HitMap } from './run-board-hit'
import { run_board_hit_mark } from './run-board-hit-mark'

const { CSI } = run_board_control_characters

// joshuafolkken/kit#9191: where each marked span of the final frame stands on screen, and what a click
// on a cell does — read off the frame as drawn, never laid out again.

const { action_at, hits_in, holder_of, is_url } = run_board_hit
const { marked } = run_board_hit_mark
const GREEN = `${CSI}32m`
const RESET = `${CSI}0m`
const URL = 'https://github.com/o/r/issues/12'

describe('run_board_hit.hits_in', () => {
	it('places a span by display width, past colors and a wide emoji', () => {
		const line = `${GREEN}🧵 ${marked('l', 'lanes')}${RESET} x`

		expect(hits_in([line], [3])).toStrictEqual([{ row: 3, from: 3, to: 8, action: 'l' }])
	})

	it('reads no span off an unmarked line, and a line no start is given for starts on row 1', () => {
		expect(hits_in(['plain', marked('p', 'p')], [1])).toStrictEqual([
			{ row: 1, from: 0, to: 1, action: 'p' },
		])
	})

	it('closes the link inside a head before the head', () => {
		const line = marked('l', `▾ lanes ${marked(URL, '12')}`)

		expect(hits_in([line], [1])).toStrictEqual([
			{ row: 1, from: 8, to: 10, action: URL },
			{ row: 1, from: 0, to: 10, action: 'l' },
		])
	})

	it('reads a section head’s span as a head, its key without the lead', () => {
		const line = `${run_board_hit_mark.headed('q', '▾ queued')} ${marked('q', 'q')}`

		expect(hits_in([line], [1])).toStrictEqual([
			{ row: 1, from: 0, to: 8, action: 'q', is_head: true },
			{ row: 1, from: 9, to: 10, action: 'q' },
		])
	})
})

describe('run_board_hit.action_at', () => {
	const head: HitMap = {
		hits: hits_in([marked('l', `▾ lanes ${marked(URL, '12')}`)], [2]),
		columns: 80,
	}

	it('takes a link’s URL before the head it stands in, and the head’s key elsewhere on it', () => {
		expect([
			action_at(head, { row: 2, column: 9 }),
			action_at(head, { row: 2, column: 1 }),
		]).toStrictEqual([URL, 'l'])
	})

	it('does nothing off every span', () => {
		expect([
			action_at(head, { row: 2, column: 11 }),
			action_at(head, { row: 1, column: 1 }),
		]).toStrictEqual([undefined, undefined])
	})

	it('finds a span a narrow pane wrapped onto the next row', () => {
		const map: HitMap = { hits: [{ row: 2, from: 12, to: 15, action: 'u' }], columns: 10 }

		expect([
			action_at(map, { row: 3, column: 3 }),
			action_at(map, { row: 2, column: 3 }),
		]).toStrictEqual(['u', undefined])
	})

	it('holds no span before the first frame is drawn', () => {
		expect(action_at(holder_of().current, { row: 1, column: 1 })).toBeUndefined()
	})
})

describe('run_board_hit.is_url', () => {
	it('tells a URL from a key', () => {
		expect([is_url(URL), is_url('http://x.test'), is_url('l')]).toStrictEqual([true, true, false])
	})
})
