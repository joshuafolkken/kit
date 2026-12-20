import { describe, expect, it } from 'vitest'
import { run_board_arrows } from './run-board-arrows'

// The arrow keys, in either cursor mode, read as one key each.

const { ARROW, arrows_read } = run_board_arrows
const ESCAPE = '\u{1B}'

describe('run_board_arrows.arrows_read', () => {
	it('reads each arrow in normal cursor mode as its one key', () => {
		const chunk = `${ESCAPE}[A${ESCAPE}[B${ESCAPE}[C${ESCAPE}[D`

		expect(arrows_read(chunk)).toBe(`${ARROW.up}${ARROW.down}${ARROW.right}${ARROW.left}`)
	})

	it('reads each arrow in application cursor mode as the same key', () => {
		const chunk = `${ESCAPE}OA${ESCAPE}OB${ESCAPE}OC${ESCAPE}OD`

		expect(arrows_read(chunk)).toBe(`${ARROW.up}${ARROW.down}${ARROW.right}${ARROW.left}`)
	})

	it('leaves the keys typed between the arrows as they came', () => {
		expect(arrows_read(`q${ESCAPE}[Bs`)).toBe(`q${ARROW.down}s`)
	})
})
