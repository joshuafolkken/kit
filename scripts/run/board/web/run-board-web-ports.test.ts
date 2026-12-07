import { run_board_frame_pace } from '#scripts/run/board/run-board-frame-pace'
import { run_board_keys, type KeyInput } from '#scripts/run/board/run-board-keys'
import { run_board_paint } from '#scripts/run/board/run-board-paint'
import type { BoardPorts } from '#scripts/run/board/run-board-state'
import { run_board_switch_mark } from '#scripts/run/board/run-board-switch-mark'
import type { Hello } from '#scripts/run/board/wire/run-board-wire-message'
import { describe, expect, it, vi } from 'vitest'
import {
	run_board_web_ports,
	type Page,
	type PageStats,
	type WebBoard,
} from './run-board-web-ports'

// joshuafolkken/kit#9182: the ports a browser's board is watched through — the page's terminal, keys,
// buttons, links and stats, no read of its own, and the posted round drawn by the shown tick.

const COLUMNS = 120
const ROWS = 40
const WEB = 'https://github.com/joshuafolkken/kit'
const DRAWN_MS = 5
const HELLO: Hello = {
	type: 'hello',
	version: 2,
	seq: 0,
	launch: { theme: '', icons: undefined, sound: false, folded: [] },
}

interface Watched {
	board: WebBoard
	ports: BoardPorts
	written: Array<string>
	typed: Array<(data: string) => void>
}

function stats_spy(): PageStats {
	return {
		message: vi.fn(),
		round: vi.fn(),
		tick: vi.fn(),
		pong: vi.fn(),
		key: vi.fn(),
		frame: vi.fn(),
	}
}

function watched(stats?: PageStats): Watched {
	const written: Array<string> = []
	const typed: Array<(data: string) => void> = []
	const page: Page = {
		terminal: {
			cols: COLUMNS,
			rows: ROWS,
			write: (data) => {
				written.push(data)
			},
			onData: (listener) => {
				typed.push(listener)
			},
			onBinary: vi.fn(),
			unicode: { activeVersion: '6', register: vi.fn() },
		},
		socket_url: 'ws://127.0.0.1/socket',
		store: { key: 'josh-run-board', version: 1 },
		notice: vi.fn(),
		stopped: vi.fn(),
		open: vi.fn(),
		state: vi.fn(),
		reload: vi.fn(),
		stats,
	}
	const pressed = { flip: undefined, show: undefined, toggle: undefined, quit: undefined }
	const board: WebBoard = {
		page,
		hello: HELLO,
		rounds: { take: vi.fn(), seen: vi.fn(), gather: vi.fn() },
		pressed,
	}

	return { board, ports: run_board_web_ports.ports_of(board, undefined), written, typed }
}

// The page's keys and buttons, as the board reads them.
function keys_of(ports: BoardPorts): KeyInput {
	if (ports.keys === undefined) throw new Error('the page hands the board no keys')

	return ports.keys
}

describe('run_board_web_ports — the page’s screen', () => {
	it('writes to the page’s terminal at its size, in 24-bit colour', () => {
		const { ports, written } = watched()

		ports.write('frame')

		expect(written).toStrictEqual(['frame'])
		expect(ports.size?.()).toStrictEqual({ columns: COLUMNS, rows: ROWS })
		expect(ports.color_depth?.()).toBe(run_board_paint.RGB_COLOR_DEPTH)
		expect(ports.tick).toBe(run_board_web_ports.unjudged_tick)
	})

	it('reads nothing: a read is the server’s', async () => {
		const { ports } = watched()

		await expect(ports.read_plan({ issues: [], only: false })).rejects.toThrow(/reads nothing/u)
	})
})

describe('run_board_web_ports — the page’s keys and buttons', () => {
	it('hands the board the keys typed, Ctrl-C taken out, each told to the stats', () => {
		const stats = stats_spy()
		const { ports, typed } = watched(stats)
		const keys: Array<string> = []

		keys_of(ports).listen((chunk) => {
			keys.push(chunk)
		})
		for (const listener of typed) listener(`a${run_board_keys.CTRL_C}`)
		for (const listener of typed) listener(run_board_keys.CTRL_C)

		expect(keys).toStrictEqual(['a'])
		expect(stats.key).toHaveBeenCalledTimes(2)
	})

	// Read by the board's own listener, which quits on a Ctrl-C it is handed: only the strip keeps the
	// page from reloading.
	it('leaves nothing on a typed Ctrl-C: the page is not reloaded', () => {
		const { board, ports, typed } = watched()

		run_board_keys.read_keys(keys_of(ports))
		for (const listener of typed) listener(`a${run_board_keys.CTRL_C}`)

		expect(board.page.reload).not.toHaveBeenCalled()
	})
})

// The power button: the board's quit switch kept for it, and the board's leaving reloads the page.
describe('run_board_web_ports — the power button', () => {
	it('keeps the quit switch the board hands the power button', () => {
		const { board, ports } = watched()
		const interrupt = vi.fn()

		keys_of(ports).controls?.quit?.(interrupt)

		expect(board.pressed.quit).toBe(interrupt)
	})

	// The menu's FPS entry steps the frame ceiling as demo mode's `c` does, through the step kept here.
	it('keeps the frame ceiling’s step the board hands its controls', () => {
		const { board, ports } = watched()
		const step = vi.fn()

		keys_of(ports).controls?.ceiling?.(step)

		expect(board.pressed.ceiling).toBe(step)
	})

	// joshuafolkken/kit#9182: the stop switch kept for the page whose server stops.
	it('keeps the stop switch the board hands its controls', () => {
		const { board, ports } = watched()
		const stop_switch = { stop: vi.fn(), again: vi.fn() }

		keys_of(ports).controls?.stop?.(stop_switch)

		expect(board.pressed.stop).toBe(stop_switch)
	})

	it('reloads the page when the board leaves', () => {
		const { board, ports } = watched()

		keys_of(ports).interrupt()

		expect(board.page.reload).toHaveBeenCalledOnce()
	})
})

describe('run_board_web_ports — the buttons’ state', () => {
	it('keeps what the board hands the buttons and tells the page what they show', () => {
		const { board, ports } = watched()
		const flip = vi.fn()

		const { sound, shown } = keys_of(ports).controls ?? {}

		sound?.(flip)
		shown?.('wopr', true, undefined, true)

		expect(board.pressed.flip).toBe(flip)
		expect(board.page.state).toHaveBeenCalledWith({
			theme: 'wopr',
			demo: true,
			effect: '',
			smooth: true,
			ceiling: false,
			fps: 125,
		})
	})

	it('tells the page the frame ceiling in force, lit once it is stepped off the configured one', () => {
		const { board, ports } = watched()

		run_board_frame_pace.set_max_fps(60)
		keys_of(ports).controls?.shown?.('', false, undefined, false)
		run_board_frame_pace.set_max_fps()

		expect(board.page.state).toHaveBeenCalledWith(
			expect.objectContaining({ ceiling: true, fps: 60, smooth: false }),
		)
	})

	it('tells the sound button the switch it saved', () => {
		const { board, ports } = watched()

		// A browser that refuses the storage still tells the button.
		vi.stubGlobal('localStorage', undefined)
		keys_of(ports).store?.save_sound?.(true)
		vi.unstubAllGlobals()

		expect(board.page.state).toHaveBeenCalledWith({ sound: true })
	})
})

describe('run_board_web_ports — links and stats', () => {
	it('opens a web address in the page, and nothing else', async () => {
		const { board, ports } = watched()

		await ports.open_url?.(WEB)
		await ports.open_url?.('file:///etc/hosts')

		expect(board.page.open).toHaveBeenCalledExactlyOnceWith(WEB)
	})

	it('times nothing without `?stats`', () => {
		expect(watched().ports.time_draw).toBeUndefined()
	})

	it('tells the stats each frame turned and each tick, and times no other draw', () => {
		const stats = stats_spy()
		const time = watched(stats).ports.time_draw
		const now = vi.spyOn(performance, 'now').mockReturnValueOnce(0).mockReturnValueOnce(DRAWN_MS)

		expect(time?.('turn', () => 'drawn')).toBe('drawn')
		expect(time?.('view', () => 'kept')).toBe('kept')

		expect(stats.frame).toHaveBeenCalledWith(DRAWN_MS)
		expect(stats.tick).not.toHaveBeenCalled()
		now.mockRestore()
	})

	it('tells the stats each theme switch the switch mark times, and none without `?stats`', () => {
		const stats = { ...stats_spy(), switched: vi.fn() }

		watched(stats)
		run_board_switch_mark.switched('wopr')
		run_board_switch_mark.framed(DRAWN_MS, DRAWN_MS)
		watched()
		run_board_switch_mark.switched('trace')
		run_board_switch_mark.framed(DRAWN_MS, DRAWN_MS)

		expect(stats.switched).toHaveBeenCalledOnce()
		expect(stats.switched).toHaveBeenCalledWith(
			expect.objectContaining({ theme: 'wopr', compose_ms: DRAWN_MS }),
		)
		run_board_switch_mark.reset()
	})
})
