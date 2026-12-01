import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TerminalSize } from './run-board-fit'
import { run_board_fixture } from './run-board-fixture'
import { run_board_frame_fixture } from './run-board-frame-fixture'
import type { KeyInput } from './run-board-keys'
import { run_board_live } from './run-board-live'
import { run_board_paint } from './run-board-paint'
import { run_board_preparing } from './run-board-preparing'
import type { BoardPlayer } from './run-board-sound-desk'
import type { TypingSound } from './run-board-sound-typing'
import { run_board_sound_wav } from './run-board-sound-wav'
import type { BoardPorts } from './run-board-state'

// The preparing mark on the live board's real demo switch: a theme picked in demo mode whose sounds are
// not yet rendered shows the mark on a frame written before any of them renders — its NOTICE, the board
// appearing and both parts — and the frames after the renders no longer show it. Nothing plays: a
// silent player and trill; the cache is a temporary directory.

const { LOCAL, STOPPED, harness, plan_titled } = run_board_fixture
const { lines_of, terminal_of } = run_board_frame_fixture
const PANE: TerminalSize = { rows: 24, columns: 80 }
const RGB = { color_depth: () => run_board_paint.RGB_COLOR_DEPTH }
const MARKED = 'W+'
const UNMARKED = 'W-'
const RENDER = 'R:'
const sounds_directory = temporary_directory()

afterEach(() => {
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
		load: () => new Set(),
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

// Each render of a sound whose file is missing logged as `R:<name>`, the cache a fresh directory.
function renders_logged(log: Array<string>): void {
	vi.stubEnv('CLAUDE_CONFIG_DIR', sounds_directory('josh-preparing-'))
	vi.stubEnv('FORCE_COLOR', '3')
	const resolve = run_board_sound_wav.resolved_samples.bind(run_board_sound_wav)

	vi.spyOn(run_board_sound_wav, 'resolved_samples').mockImplementation((sound, target) => {
		if (!run_board_sound_wav.is_resolved(sound, target)) log.push(`${RENDER}${sound.name}`)

		return resolve(sound, target)
	})
}

// Whether the screen the writes leave shows the mark.
function is_marked(frames: ReadonlyArray<string>): boolean {
	const lines = lines_of(terminal_of(frames, PANE))

	return lines.some((line) => line.includes(run_board_preparing.WORDS))
}

// The board's ports, each write logged as marked or not by what is on screen after it, `presses`
// typed one as each redraw begins and the board stopped after them.
function logged_ports(log: Array<string>, presses: ReadonlyArray<string>): BoardPorts {
	const board = harness(LOCAL, [plan_titled('a')])
	const { input, type } = keyboard()
	const redraws = { count: 0 }

	return {
		...board.ports,
		...RGB,
		keys: input,
		player: PLAYER,
		typing_sound: TRILL,
		size: () => PANE,
		write: (frame) => {
			board.ports.write(frame)
			log.push(is_marked(board.frames) ? MARKED : UNMARKED)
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

async function switched_log(presses: ReadonlyArray<string>): Promise<Array<string>> {
	const log: Array<string> = []

	renders_logged(log)
	await expect(run_board_live.watch(logged_ports(log, presses), undefined)).rejects.toBe(STOPPED)

	return log
}

function is_render(entry: string): boolean {
	return entry.startsWith(RENDER)
}

describe('run_board_live.watch preparing mark on a demo switch', () => {
	it('writes a marked frame before any of the switched theme’s sounds renders', async () => {
		const log = await switched_log(['/', '1'])
		const first_render = log.findIndex((entry) => is_render(entry))

		expect(log.filter((entry) => is_render(entry))).toStrictEqual([
			'R:wopr-notice',
			'R:wopr-appear',
			'R:wopr-opening',
			'R:wopr-ending',
		])
		expect(log[first_render - 1]).toBe(MARKED)
	})

	// Another theme than the first test's: a score keeps each track it resolved for the process.
	it('draws no mark once the switched theme’s sounds are rendered', async () => {
		const log = await switched_log(['/', '2'])
		const last_render = log.findLastIndex((entry) => is_render(entry))
		const after = log.slice(last_render + 1)

		expect(log[last_render]).toBe('R:trace-ending')
		expect(after).not.toContain(MARKED)
		expect(after).toContain(UNMARKED)
	})
})
