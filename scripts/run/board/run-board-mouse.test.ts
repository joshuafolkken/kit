import { describe, expect, it } from 'vitest'
import { run_board_control_characters } from './run-board-control-characters'
import { run_board_fit_scroll, type ScrollHolder } from './run-board-fit-scroll'
import { run_board_fixture } from './run-board-fixture'
import { run_board_hit, type HitHolder } from './run-board-hit'
import { run_board_hit_mark } from './run-board-hit-mark'
import type { KeyInput } from './run-board-keys'
import { run_board_mouse } from './run-board-mouse'

const { ESC } = run_board_control_characters

// joshuafolkken/kit#9191: the mouse reports a live board reads are taken out of its keys — a report a
// chunk cut held for the next — and a left press acts as the key under it, or opens the link under it.

const { clickable, clicking, read_mouse } = run_board_mouse
const { LOCAL, harness } = run_board_fixture
const URL = 'https://github.com/o/r/issues/12'

function press(column: number, row: number): string {
	return `${ESC}[<0;${String(column)};${String(row)}M`
}

interface Clicked {
	keys: KeyInput
	typed: Array<string>
	opened: Array<string>
	type: (chunk: string) => void
}

// Keys a click is read off over a frame with `l` at row 1 columns 1–5 and a link at row 2 columns 1–2.
function clicked(): Clicked {
	const typed: Array<string> = []
	const opened: Array<string> = []
	let on_data: ((chunk: string) => void) | undefined
	const keys: KeyInput = {
		is_tty: true,
		raw: () => undefined,
		listen: (listener) => {
			on_data = listener
		},
		close: () => undefined,
		interrupt: () => undefined,
	}
	const lines = [run_board_hit_mark.marked('l', 'lanes'), run_board_hit_mark.marked(URL, '12')]
	const hits: HitHolder = { current: { hits: run_board_hit.hits_in(lines, [1, 2]), columns: 80 } }
	const read = clicking(keys, {
		hits,
		open_url: async (url) => {
			opened.push(url)
		},
	})

	read.listen((chunk) => {
		typed.push(chunk)
	})

	return { keys: read, typed, opened, type: (chunk) => on_data?.(chunk) }
}

describe('run_board_mouse.read_mouse', () => {
	it('takes a press out of the keys it came with', () => {
		expect(read_mouse('', `a${press(3, 2)}b`)).toStrictEqual({
			keys: 'ab',
			clicks: [{ column: 3, row: 2, wheel: undefined }],
			held: '',
		})
	})

	it('reads a wheel turned up or down as the arrow it scrolls by', () => {
		const turns = `${ESC}[<64;3;2M${ESC}[<65;4;5M`

		expect(read_mouse('', turns).clicks).toStrictEqual([
			{ column: 3, row: 2, wheel: '↑' },
			{ column: 4, row: 5, wheel: '↓' },
		])
	})

	it('holds a report a chunk ended within and reads it whole with the next', () => {
		const first = read_mouse('', `x${ESC}[<0;3`)

		expect([first, read_mouse(first.held, ';2My')]).toStrictEqual([
			{ keys: 'x', clicks: [], held: `${ESC}[<0;3` },
			{ keys: 'y', clicks: [{ column: 3, row: 2, wheel: undefined }], held: '' },
		])
	})

	it('drops a release, another button and a bad report without a key or a click', () => {
		const reports = [`${ESC}[<0;3;2m`, `${ESC}[<2;3;2M`, `${ESC}[<0;3M`]

		expect(read_mouse('', reports.join(''))).toStrictEqual({ keys: '', clicks: [], held: '' })
	})
})

describe('run_board_mouse.clicking', () => {
	it('hands a click on a key’s span on as that key, before the keys typed with it', () => {
		const board = clicked()

		board.type(`9${press(2, 1)}`)

		expect([board.typed, board.opened]).toStrictEqual([['l', '9'], []])
	})

	it('opens the link a click lands on once, typing nothing', () => {
		const board = clicked()

		board.type(press(1, 2))

		expect([board.typed, board.opened]).toStrictEqual([[], [URL]])
	})

	it('does nothing for a click off every span, its digits never read as keys', () => {
		const board = clicked()

		board.type(press(40, 1))
		board.type(`${ESC}[<0;1`)
		board.type(';5M')

		expect([board.typed, board.opened]).toStrictEqual([[], []])
	})
})

interface Wheeled {
	scroll: ScrollHolder
	typed: Array<string>
	type: (chunk: string) => void
}

// Keys a wheel is read off over a frame with the queued head at row 1 and the processes head at row 4.
function wheeled(): Wheeled {
	const typed: Array<string> = []
	let on_data: ((chunk: string) => void) | undefined
	const keys: KeyInput = {
		is_tty: true,
		raw: () => undefined,
		listen: (listener) => {
			on_data = listener
		},
		close: () => undefined,
		interrupt: () => undefined,
	}
	const lines = [
		run_board_hit_mark.headed('q', 'queued'),
		'',
		'',
		run_board_hit_mark.headed('p', 'p'),
		'',
		run_board_hit_mark.marked('q', 'q quit'),
	]
	const hits: HitHolder = {
		current: { hits: run_board_hit.hits_in(lines, [1, 2, 3, 4, 5, 6]), columns: 80 },
	}
	const scroll = run_board_fit_scroll.holder_of()

	clicking(keys, { hits, open_url: async () => undefined, scroll }).listen((chunk) => {
		typed.push(chunk)
	})

	return { scroll, typed, type: (chunk) => on_data?.(chunk) }
}

describe('run_board_mouse.clicking — the wheel', () => {
	it('scrolls the section under it, handing no key on to the key takers', () => {
		const board = wheeled()

		board.type(`${ESC}[<65;2;2M${ESC}[<65;2;2M${ESC}[<64;2;2M`)

		expect(board.scroll.current).toStrictEqual({ active: 'queued', offsets: { queued: 1 } })
		expect(board.typed).toStrictEqual([])
	})

	it('scrolls nothing over a section that never scrolls, the active one left as it was', () => {
		const board = wheeled()

		board.type(`${ESC}[<65;2;2M`)
		board.type(`${ESC}[<65;2;5M`)

		expect(board.scroll.current).toStrictEqual({ active: 'queued', offsets: { queued: 1 } })
		expect(board.typed).toStrictEqual([])
	})

	// Row 6 holds a demo footer's `q` key under the processes: it is no queued head.
	it('scrolls nothing over a demo footer key of a head’s letter, the active one left as it was', () => {
		const board = wheeled()

		board.type(`${ESC}[<65;2;2M`)
		board.type(`${ESC}[<65;1;6M`)

		expect(board.scroll.current).toStrictEqual({ active: 'queued', offsets: { queued: 1 } })
		expect(board.typed).toStrictEqual([])
	})

	it('scrolls nothing above every heading, the target left at its top', () => {
		const board = wheeled()

		board.scroll.current = { ...board.scroll.current, target: 'queued' }
		board.type(`${ESC}[<65;2;0M`)

		expect(board.scroll.current).toStrictEqual({ target: 'queued', offsets: {} })
	})
})

describe('run_board_mouse.clickable', () => {
	it('leaves a board nobody types into, or one off a terminal, as it was', () => {
		const { ports } = harness(LOCAL, [])
		const keyless = { ...ports, is_tty: true, keys: undefined }
		const piped = { ...ports, is_tty: false, keys: clicked().keys }
		const unread = { ...ports, is_tty: true, keys: { ...clicked().keys, is_tty: false } }

		expect([clickable(keyless), clickable(piped), clickable(unread)]).toStrictEqual([
			keyless,
			piped,
			unread,
		])
	})

	it('holds the frame’s spans and marks each link with its URL on a terminal', () => {
		const { ports } = harness(LOCAL, [])
		const board = clickable({ ...ports, is_tty: true, keys: clicked().keys })

		expect([
			board.hits?.current.hits,
			run_board_hit_mark.unmarked(board.link('12', URL)),
		]).toStrictEqual([[], ports.link('12', URL)])
		expect(board.link('12', URL).startsWith(`${run_board_hit_mark.OPEN}${URL}`)).toBe(true)
	})
})
