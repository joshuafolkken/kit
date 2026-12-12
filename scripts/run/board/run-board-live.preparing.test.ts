import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_cells, type Cells } from './run-board-cells'
import { run_board_cells_ansi } from './run-board-cells-ansi'
import type { TerminalSize } from './run-board-fit'
import { run_board_fixture } from './run-board-fixture'
import { run_board_frame_fixture } from './run-board-frame-fixture'
import type { KeyInput } from './run-board-keys'
import { run_board_live } from './run-board-live'
import { run_board_paint } from './run-board-paint'
import { run_board_preparing } from './run-board-preparing'
import type { BoardPorts } from './run-board-state'
import type { BoardPlayer } from './sound/run-board-sound-desk'
import { run_board_sound_prepare_book } from './sound/run-board-sound-prepare-book'
import { run_board_sound_preparer_fixture } from './sound/run-board-sound-preparer-fixture'
import type { TypingSound } from './sound/run-board-sound-typing'
import { run_board_sound_wav } from './sound/run-board-sound-wav'
import type { Theme } from './theme/run-board-theme-defs'

// The live board's real demo switch, where only its preparer synthesizes: a theme picked in demo mode
// whose sounds are not stored shows the mark while the preparer makes them, the board's thread
// rendering none; with no preparer to start, every showing is told failed, silent, and the board's
// thread renders none either. Nothing plays: a silent player and trill; the cache is a temporary
// directory.

const { LOCAL, STOPPED, harness, plan_titled } = run_board_fixture
const { lines_of } = run_board_frame_fixture
const PANE: TerminalSize = { rows: 24, columns: 80 }
const RGB = { color_depth: () => run_board_paint.RGB_COLOR_DEPTH }
const MARKED = 'W+'
const UNMARKED = 'W-'
const FAILED = 'W!'
// A board started in a theme, then two switches, its frames drawn beside a full suite.
const THREE_THEMES_MS = 40_000
const sounds_directory = temporary_directory()

afterEach(() => {
	run_board_sound_prepare_book.reset()
	vi.unstubAllEnvs()
	vi.restoreAllMocks()
})

function nothing(): void {
	// silent
}

const PLAYER: BoardPlayer = {
	start: nothing,
	loop: nothing,
	stop_all: nothing,
	close: nothing,
	prepare: nothing,
	opening: () => undefined,
	delay_ms: () => 0,
}
const TRILL: TypingSound = { set: nothing, stop: nothing, revoice: nothing }

// A keyboard its board types into, the sound switch on.
function keyboard(): { input: KeyInput; type: (chunk: string) => void } {
	const held: { on_data: ((chunk: string) => void) | undefined } = { on_data: undefined }
	const store = {
		load: () => new Set<never>(),
		save: nothing,
		load_sound: () => true,
		save_sound: nothing,
	}
	const input: KeyInput = {
		is_tty: true,
		raw: nothing,
		listen: (on_data) => {
			held.on_data = on_data
		},
		close: nothing,
		interrupt: nothing,
		store,
	}

	return { input, type: (chunk) => held.on_data?.(chunk) }
}

// The cache a fresh directory, the board drawn in color.
function scratch(): void {
	vi.stubEnv('CLAUDE_CONFIG_DIR', sounds_directory('josh-preparing-'))
	vi.stubEnv('FORCE_COLOR', '3')
}

// A screen the board's writes are painted onto as they are made, and how many it has taken.
interface Painted {
	cells: Cells
	count: number
}

// What the screen the writes leave shows of the box: the mark, the failure, or neither. Each write is
// painted once onto `screen`, so a long opening costs its frames, not their square.
function box_of(screen: Painted, frames: ReadonlyArray<string>): string {
	for (const frame of frames.slice(screen.count)) run_board_cells_ansi.paint(screen.cells, frame)
	screen.count = frames.length
	const lines = lines_of(screen.cells)

	if (lines.some((line) => line.includes(run_board_preparing.WORDS))) return MARKED

	return lines.some((line) => line.includes(run_board_preparing.FAILED)) ? FAILED : UNMARKED
}

// The board's ports, each write logged by the box on screen after it, `presses` typed one as each
// redraw begins and the board stopped after them.
function logged_ports(log: Array<string>, presses: ReadonlyArray<string>): BoardPorts {
	const board = harness(LOCAL, [plan_titled('a')])
	const { input, type } = keyboard()
	const redraws = { count: 0 }
	const screen: Painted = { cells: run_board_cells.cells_of(PANE), count: 0 }

	return {
		...board.ports,
		...RGB,
		keys: input,
		player: PLAYER,
		typing_sound: TRILL,
		size: () => PANE,
		write: (frame) => {
			board.ports.write(frame)
			log.push(box_of(screen, board.frames))
		},
		enter_stage: (stage) => {
			if (stage !== 'redraw') return
			type(presses[redraws.count] ?? '')
			redraws.count += 1
		},
		sleep: async (ms) => {
			board.clock.now_ms += ms
			if (redraws.count > presses.length) await board.ports.sleep(ms)
		},
	}
}

// The boxes logged as each write is made, and how many sounds the board's thread rendered meanwhile.
async function switched(
	presses: ReadonlyArray<string>,
	theme?: Theme,
): Promise<{ log: Array<string>; renders: number }> {
	const log: Array<string> = []
	const before = run_board_sound_wav.render_count()

	scratch()
	await expect(run_board_live.watch(logged_ports(log, presses), theme)).rejects.toBe(STOPPED)

	return { log, renders: run_board_sound_wav.render_count() - before }
}

// The boxes from the switch's frame on: the write after the first redraw's key and the one after.
function after_switch(log: ReadonlyArray<string>): Array<string> {
	return log.slice(log.indexOf(UNMARKED) + 1)
}

describe('run_board_live.watch on a demo switch — only the preparer synthesizes', () => {
	it('shows the mark while the preparer makes the switched theme, the board rendering none', async () => {
		await run_board_sound_preparer_fixture.offered()
		const { log, renders } = await switched(['/', '1'])

		expect([after_switch(log).includes(MARKED), renders]).toStrictEqual([true, 0])
	})

	// A board started in a theme on a cold cache, its opening played through, then two switches.
	it(
		'tells each showing failed where no preparer can start, and renders none on its thread',
		async () => {
			const presses = ['', '', '', '', '', '', '', '', '/', '5', '3', '']
			const { log, renders } = await switched(presses, 'skynet')

			expect([log.includes(FAILED), renders]).toStrictEqual([true, 0])
		},
		THREE_THEMES_MS,
	)
})
