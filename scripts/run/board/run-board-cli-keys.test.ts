import { describe, expect, it } from 'vitest'
import { run_board_cli } from './run-board-cli'
import { run_board_fixture } from './run-board-fixture'
import { run_board_frame_fixture } from './run-board-frame-fixture'
import type { KeyInput } from './run-board-keys'
import { run_board_screen } from './run-board-screen'

// joshuafolkken/kit#4172: the live board reads its keys in raw mode, names them on its footer, and
// leaves raw mode with the alternate screen; a frame nobody types into reads no key and is unchanged.

const { STOPPED, harness } = run_board_fixture
const { lines_of, terminal_of } = run_board_frame_fixture
const KEYS_LINE =
	' u l h p f q w d: fold · a: all · ↑↓/wheel: scroll · Home/End: top/bottom · s: sound · Ctrl-C: quit'

function keyboard(calls: Array<string>): KeyInput {
	return {
		is_tty: true,
		raw: (is_raw) => {
			calls.push(`raw ${String(is_raw)}`)
		},
		listen: () => {
			calls.push('listen')
		},
		close: () => {
			calls.push('close')
		},
		interrupt: () => {
			calls.push('interrupt')
		},
	}
}

describe('run_board_cli.run keys', () => {
	it('reads keys in raw mode, names them under the footer and leaves raw mode as it leaves', async () => {
		const calls: Array<string> = []
		const { ports, frames, leaves } = harness(undefined, [])

		await expect(run_board_cli.run([], { ...ports, keys: keyboard(calls) })).rejects.toBe(STOPPED)
		// The key line wraps onto a second row on the 80-column pane.
		expect(lines_of(terminal_of(frames)).slice(-2).join('').endsWith(KEYS_LINE)).toBe(true)
		expect(calls).toStrictEqual(['raw true', 'listen', 'raw false', 'close'])
		// joshuafolkken/kit#9191: a board read from a keyboard takes clicks, so it turns the mouse off too.
		expect(frames.at(-1)).toBe(run_board_screen.screen_of('live', true).leave)
		leaves[0]?.()
		expect(calls.filter((call) => call === 'raw false')).toHaveLength(1)
	})

	it('reads no key and names none for --once or a live board with no keyboard', async () => {
		const calls: Array<string> = []
		const once = harness(undefined, [])
		const live = harness(undefined, [])

		await run_board_cli.run(['--once'], { ...once.ports, keys: keyboard(calls) })
		await expect(run_board_cli.run([], live.ports)).rejects.toBe(STOPPED)
		expect(calls).toStrictEqual([])
		expect([...once.frames, ...live.frames].join('')).not.toContain(KEYS_LINE)
	})

	// joshuafolkken/kit#7213: the live keyboard keeps its folds across launches.
	it('gives the live keyboard a store for its folds', () => {
		expect(run_board_cli.LIVE_PORTS.keys?.store?.load).toBeTypeOf('function')
		expect(run_board_cli.LIVE_PORTS.keys?.store?.save).toBeTypeOf('function')
	})
})
