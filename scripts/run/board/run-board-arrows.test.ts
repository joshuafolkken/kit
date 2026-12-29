import { describe, expect, it } from 'vitest'
import { run_board_arrows } from './run-board-arrows'
import { run_board_control_characters } from './run-board-control-characters'

const { ESC } = run_board_control_characters

// The arrow keys, in either cursor mode, read as one key each.

const { ARROW, JUMP, arrows_read } = run_board_arrows

describe('run_board_arrows.arrows_read', () => {
	it('reads each arrow in normal cursor mode as its one key', () => {
		const chunk = `${ESC}[A${ESC}[B${ESC}[C${ESC}[D`

		expect(arrows_read(chunk)).toBe(`${ARROW.up}${ARROW.down}${ARROW.right}${ARROW.left}`)
	})

	it('reads each arrow in application cursor mode as the same key', () => {
		const chunk = `${ESC}OA${ESC}OB${ESC}OC${ESC}OD`

		expect(arrows_read(chunk)).toBe(`${ARROW.up}${ARROW.down}${ARROW.right}${ARROW.left}`)
	})

	it('leaves the keys typed between the arrows as they came', () => {
		expect(arrows_read(`q${ESC}[Bs`)).toBe(`q${ARROW.down}s`)
	})
})

// ↑ or ↓ with any modifier, and Home or End, jump; ← or → with one is the plain arrow.
describe('run_board_arrows.arrows_read jumps', () => {
	it.each(['[1;5A', '[1;3A', '[1;2A', '[1;9A', '[H', 'OH', '[1~', '[7~', '[1;5H'])(
		'reads ESC %s as the jump to the top',
		(tail) => {
			expect(arrows_read(`${ESC}${tail}`)).toBe(JUMP.top)
		},
	)

	it.each(['[1;5B', '[1;3B', '[1;2B', '[1;9B', '[F', 'OF', '[4~', '[8~', '[1;5F'])(
		'reads ESC %s as the jump to the bottom',
		(tail) => {
			expect(arrows_read(`${ESC}${tail}`)).toBe(JUMP.bottom)
		},
	)

	it('reads a modified ← and → as the plain arrows', () => {
		expect(arrows_read(`${ESC}[1;5C${ESC}[1;2D`)).toBe(`${ARROW.right}${ARROW.left}`)
	})

	it('keeps the jumps apart from the arrows the demo controls read', () => {
		const arrows: ReadonlyArray<string> = Object.values(ARROW)

		expect(Object.values(JUMP).filter((key) => arrows.includes(key))).toStrictEqual([])
	})
})
