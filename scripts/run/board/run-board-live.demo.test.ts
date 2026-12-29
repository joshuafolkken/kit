import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Cells } from './run-board-cells'
import { run_board_control_characters } from './run-board-control-characters'
import type { TerminalSize } from './run-board-fit'
import { run_board_fixture } from './run-board-fixture'
import { run_board_fold } from './run-board-fold'
import { run_board_frame_fixture } from './run-board-frame-fixture'
import type { KeyInput } from './run-board-keys'
import { run_board_labels } from './run-board-labels'
import { run_board_live } from './run-board-live'
import { run_board_paint } from './run-board-paint'
import type { BoardPorts } from './run-board-state'
import type { BoardPlayer } from './sound/run-board-sound-desk'
import { run_board_sound_prepare_book } from './sound/run-board-sound-prepare-book'
import { run_board_sound_preparer_fixture } from './sound/run-board-sound-preparer-fixture'
import { run_board_sound_typing } from './sound/run-board-sound-typing'
import { run_board_sound_wav } from './sound/run-board-sound-wav'

const { CSI } = run_board_control_characters

// Demo mode on a live board ends the frame on its own footer — the work picked and every key, the
// picked work's lit — in place of the legend and the footer, and leaving it brings both back.

const { LOCAL, STOPPED, harness, plan_titled } = run_board_fixture
const { attributes_of, cell_at, lines_of, terminal_of } = run_board_frame_fixture
const { WORDS } = run_board_labels
const RGB = { color_depth: () => run_board_paint.RGB_COLOR_DEPTH }
const KEYS_LEAD = /^ {2}KEYS {2}/iu
const FOLD_KEYS = run_board_fold.KEYS_LINE.trim()
// A pane the board fits in, and one too short for it; the selector's rows in a pane this wide.
const PANE: TerminalSize = { rows: 24, columns: 80 }
const SHORT: TerminalSize = { rows: 8, columns: 80 }
const EXIT = '/ EXIT'
const SOUND_WORDS = 's: sound'
const SELECTOR = [
	'',
	'  [0] none - [S] IDLE',
	'  KEYS  0 none   1 wopr   2 trace   3 flux   4 snake   5 skynet   6 rk800',
	'        S IDLE   A PROGRESS   D ROW   W NOTICE   Q OPENING   E ENDING   F SMOOTH',
	`        C FPS 125 60 20   ${EXIT}`,
]
// Demo mode's stat row under the selector: no rate before a whole second, then the last second's.
const STAT_ROW =
	/^ {2}(?:-- fps · frame -- ms|\d+ fps · \d+ drawn · \d+ lost · frame (?:--|\d+\.\d ms \(max \d+\.\d\)))/u

afterEach(() => {
	vi.unstubAllEnvs()
	vi.unstubAllGlobals()
})

// A keyboard `type` hands keys to, its sound switch on and each switch it saves pushed to `saved`.
function keyboard(saved: Array<boolean>): { input: KeyInput; type: (chunk: string) => void } {
	const held: { on_data: ((chunk: string) => void) | undefined } = { on_data: undefined }
	const input: KeyInput = {
		is_tty: true,
		raw: () => undefined,
		listen: (on_data) => {
			held.on_data = on_data
		},
		close: () => undefined,
		interrupt: () => undefined,
		store: {
			load: () => new Set(),
			save: () => undefined,
			load_sound: () => true,
			save_sound: (is_on) => {
				saved.push(is_on)
			},
		},
	}

	return { input, type: (chunk) => held.on_data?.(chunk) }
}

// A key typed as a redraw begins, or one read off the screen that redraw began on.
type Press = string | ((screen: Cells) => string)

function typed_of(press: Press | undefined, screen: Cells): string {
	if (typeof press === 'function') return press(screen)

	return press ?? ''
}

// A left press on the key line's `s: sound`.
function sound_click(screen: Cells): string {
	const lines = lines_of(screen)
	const row = lines.findIndex((line) => line.includes(SOUND_WORDS))
	const column = (lines[row] ?? '').indexOf(SOUND_WORDS)

	return `${CSI}<0;${String(column + 1)};${String(row + 1)}M`
}

// The board watched while `presses` are typed, one as each redraw begins; the screen as each redraw
// began — the one after a press shows what that press drew — and the one the board left; in a pane of
// `size`, each sound switch saved pushed to `saved`, `extra` the ports laid over the harness's.
interface Watch {
	size?: TerminalSize
	saved?: Array<boolean>
	extra?: Partial<BoardPorts>
}

async function watched(
	presses: ReadonlyArray<Press>,
	{ size = PANE, saved = [], extra = {} }: Watch = {},
): Promise<Array<Cells>> {
	vi.stubEnv('FORCE_COLOR', '3')
	const board = harness(LOCAL, [plan_titled('a')])
	const { input, type } = keyboard(saved)
	const screens: Array<Cells> = []
	const ports = {
		...board.ports,
		...RGB,
		...extra,
		keys: input,
		size: () => size,
		enter_stage: (stage: string) => {
			if (stage !== 'redraw') return
			const screen = terminal_of(board.frames, size)

			screens.push(screen)
			type(typed_of(presses[screens.length - 1], screen))
		},
		sleep: async (ms: number) => {
			board.clock.now_ms += ms
			if (screens.length > presses.length) await board.ports.sleep(ms)
		},
	}

	await expect(run_board_live.watch(ports, undefined)).rejects.toBe(STOPPED)

	return screens
}

// The keys row's text drawn at full brightness: the picked work's key and name.
function lit_of(screen: Cells): string {
	const row = lines_of(screen).findIndex((line) => KEYS_LEAD.test(line)) + 1
	const cells = Array.from({ length: screen.columns }, (_, index) =>
		cell_at(screen, row, index + 1),
	)

	return cells
		.filter(({ sgr }) => !attributes_of(sgr).is_dim)
		.map(({ char }) => char)
		.join('')
		.trim()
}

function has(screen: Cells | undefined, text: string): boolean {
	return screen !== undefined && lines_of(screen).some((line) => line.includes(text))
}

// Whether the screen draws the normal footer's two lines.
function footer_of(screen: Cells | undefined): Array<boolean> {
	return [has(screen, WORDS.keeps_running), has(screen, FOLD_KEYS)]
}

// The screen's rows above its last, as many as the selector takes; the stat row under them is its last
// (joshuafolkken/kit#9200).
function ending_of(screen: Cells | undefined): Array<string> {
	return screen === undefined ? [] : lines_of(screen).slice(-SELECTOR.length - 1, -1)
}

function stat_of(screen: Cells | undefined): string {
	return screen === undefined ? '' : (lines_of(screen).at(-1) ?? '')
}

describe('run_board_live.watch demo mode footer', () => {
	it('ends the frame on the selector in place of the footer once / enters demo mode', async () => {
		const [, entered] = await watched(['/'])

		expect(footer_of(entered)).toStrictEqual([false, false])
		expect(ending_of(entered)).toStrictEqual(SELECTOR)
		expect(stat_of(entered)).toMatch(STAT_ROW)
		expect(entered === undefined ? '' : lit_of(entered)).toBe('0 none')
	})

	// The wargames board writes its base in capitals, the selector with it.
	it('moves the picked work’s light as a digit picks another', async () => {
		const [, entered, picked] = await watched(['/', '1', '0'])
		const lit = picked === undefined ? '' : lit_of(picked)

		expect(has(entered, '  [0] none')).toBe(true)
		expect(has(picked, '  [1] WOPR')).toBe(true)
		expect(lit).toBe('1 WOPR')
	})

	it('brings the footer back as / leaves demo mode', async () => {
		const [, entered, left] = await watched(['/', '/'])

		expect(has(entered, EXIT)).toBe(true)
		expect(footer_of(left)).toStrictEqual([true, true])
		expect(has(left, EXIT)).toBe(false)
	})

	it('keeps the selector whole in a pane too short for the board', async () => {
		const [, normal] = await watched([''], { size: SHORT })
		const [, entered] = await watched(['/'], { size: SHORT })
		const lines = entered === undefined ? [] : lines_of(entered)

		expect(normal === undefined ? [] : lines_of(normal)).not.toHaveLength(0)
		expect(footer_of(normal)).toStrictEqual([false, false])
		expect(lines).toHaveLength(SHORT.rows)
		expect(ending_of(entered)).toStrictEqual(SELECTOR)
		expect(stat_of(entered)).toMatch(STAT_ROW)
		expect(lines[0]).toContain('josh-board')
	})
})

// joshuafolkken/kit#9198: the key line's `s: sound` reads a click as `s`.
describe('run_board_live.watch key line click', () => {
	it('flips and saves the sound for a click on the key line’s s: sound', async () => {
		const saved: Array<boolean> = []

		await watched(['', sound_click], { saved })

		expect(saved).toStrictEqual([false])
	})
})

// joshuafolkken/kit#8969: what a key plays is named on the frame the key starts it on.
describe('run_board_live.watch demo mode footer naming what plays', () => {
	it('names what a key plays on the next frame, IDLE again after a work is picked', async () => {
		const screens = await watched(['/', '1', 'w', '2'])
		const [wopr, noticed, picked] = screens.slice(2)

		expect(has(wopr, '  [1] WOPR - [S] IDLE')).toBe(true)
		expect(has(noticed, '  [1] WOPR - [W] NOTICE')).toBe(true)
		expect(has(picked, '  [2] trace - [S] IDLE')).toBe(true)
	})
})

const NODE_TIMERS = { setTimeout, setInterval, clearTimeout }

// A browser's timers over this process's: each id a plain number — no `unref`, no `ref` — cleared by
// that number; every id handed out pushed to `armed`.
function browser_timers(armed: Array<number>): Record<string, unknown> {
	const live = new Map<number, ReturnType<typeof setTimeout>>()

	function held(handle: ReturnType<typeof setTimeout>): number {
		const id = armed.length + 1

		armed.push(id)
		live.set(id, handle)

		return id
	}

	function clear(id: unknown): void {
		if (typeof id === 'number') NODE_TIMERS.clearTimeout(live.get(id))
	}

	return {
		setTimeout: (fire: () => void, ms?: number) => held(NODE_TIMERS.setTimeout(fire, ms)),
		setInterval: (fire: () => void, ms?: number) => held(NODE_TIMERS.setInterval(fire, ms)),
		clearTimeout: clear,
		clearInterval: clear,
	}
}

const sounds_directory = temporary_directory()

// A board that sounds: its trill and every event's sound handed to a player that records the files,
// its preparer answering each ask. A live board renders nothing itself, so its own sound store already
// holds wopr's teletype trill, as a preparer leaves it; a cold store left the trill silent.
function sounded(started: Array<string>): Partial<BoardPorts> {
	run_board_sound_preparer_fixture.answering()
	vi.stubEnv('CLAUDE_CONFIG_DIR', sounds_directory('josh-demo-'))
	run_board_sound_wav.withhold(() => false)
	run_board_sound_typing.teletype_wav()

	function start(file: string): void {
		started.push(file)
	}

	const player: BoardPlayer = {
		start,
		loop: start,
		stop_all: () => undefined,
		close: () => undefined,
		prepare: () => undefined,
		opening: () => undefined,
		delay_ms: () => 0,
	}
	const typing_sound = run_board_sound_typing.typing_sound({ file: () => 'trill', start })

	return { player, typing_sound }
}

// joshuafolkken/kit#9182: a browser's timer has no `unref`; a call of it in the typing's timer stopped
// a served board's frame loop as the NOTICE and the ROW typed. The ROW waits for its preparer's answer
// (`run-board-sound-wait.ts`), so a preparer answers here.
describe('run_board_live.watch demo keys on a browser’s timers', () => {
	afterEach(() => {
		run_board_sound_prepare_book.reset()
	})

	it('keeps drawing through the NOTICE and the ROW, its timers plain numbers', async () => {
		const armed: Array<number> = []
		const started: Array<string> = []
		// The ROW waits for its preparer's answer, so frames follow the `d` with nothing typed over it.
		const presses = ['/', '1', 'w', 'd', '', '']
		const timers = Object.entries(browser_timers(armed))

		for (const [name, timer] of timers) vi.stubGlobal(name, timer)
		const screens = await watched(presses, { extra: sounded(started) })

		expect(has(screens[3], '[W] NOTICE')).toBe(true)
		expect(screens.slice(4).some((screen) => has(screen, '[D] ROW'))).toBe(true)
		expect(armed).not.toHaveLength(0)
		// The trill typed, so its stop timer was armed on the browser's timers.
		expect(started.some((file) => file.includes(run_board_sound_typing.NAME))).toBe(true)
	})
})
