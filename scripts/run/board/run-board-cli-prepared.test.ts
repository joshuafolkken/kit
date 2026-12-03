import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_cli } from './run-board-cli'
import { run_board_cli_prepared } from './run-board-cli-prepared'
import type { ExitGuard } from './run-board-exit-record'
import { run_board_fixture } from './run-board-fixture'
import type { BoardLook } from './run-board-look'
import { run_board_sound_option } from './run-board-sound-option'
import { run_board_sound_prepare_book } from './run-board-sound-prepare-book'
import { run_board_sound_prepare_thread } from './run-board-sound-prepare-thread'
import { run_board_sound_prune } from './run-board-sound-prune'
import type { BoardPorts } from './run-board-state'

// Which boards get a sound preparer (`run-board-cli-prepared.ts`): a terminal's live board on the
// process's own ports alone — never a test's ports, a served board, a board launched `--sound off`, nor
// a single frame (`--once`, `--frame`, `--chat`), which never reaches the live board's ports at all.

const { harness } = run_board_fixture
const book = run_board_sound_prepare_book
const LOOK: BoardLook = { theme: 'rk800', icons: 'shapes' }

function nothing(): void {
	// a stub
}

// The process's exit guard, stood in: the board on the process's own ports.
const EXITS: ExitGuard = {
	on_exit: nothing,
	on_stop: nothing,
	record: nothing,
	failed: nothing,
	release: nothing,
}

// A live board's ports with a trill, as a terminal's board with its sound on has.
function live_ports(): BoardPorts {
	return { ...harness(undefined, []).ports, typing_sound: { set: nothing, stop: nothing } }
}

const TEST_PORTS = 'a test’s ports'

// A live board's ports drawn, the draw logged in `steps`.
function drawn_logged(steps: Array<string>): BoardPorts {
	steps.push('drawn')

	return live_ports()
}

afterEach(() => {
	book.reset()
	vi.restoreAllMocks()
})

describe('run_board_cli_prepared.prepared', () => {
	it('offers a preparer to a terminal’s live board on the process’s ports, its theme first', () => {
		const ports = vi.spyOn(run_board_sound_prepare_thread, 'prepared_ports')

		run_board_cli_prepared.prepared(EXITS, live_ports(), LOOK)

		expect(ports.mock.calls[0]?.[1].first[0]).toBe(LOOK.theme)
		expect(book.can_prepare()).toBe(true)
	})

	it.each<[string, ExitGuard | undefined, BoardLook, (ports: BoardPorts) => BoardPorts]>([
		[TEST_PORTS, undefined, LOOK, (ports) => ports],
		['a served board', EXITS, { ...LOOK, surface: { is_tty: true } }, (ports) => ports],
		['--sound off', EXITS, LOOK, (ports) => run_board_sound_option.sounded(ports, false)],
	])('offers none to %s', (_name, exits, look, launched) => {
		const live = launched(live_ports())

		expect(run_board_cli_prepared.prepared(exits, live, look)).toBe(live)
		expect(book.can_prepare()).toBe(false)
	})
})

describe('run_board_cli_prepared.started', () => {
	it.each<[string, ExitGuard | undefined, Array<string>, boolean]>([
		['the process’s ports', EXITS, ['prune', 'drawn'], true],
		[TEST_PORTS, undefined, ['drawn'], false],
	])(
		'prunes the sound cache before the ports are drawn on %s, then offers the drawn ports a preparer',
		(_name, exits, order, preparing) => {
			const steps: Array<string> = []

			vi.spyOn(run_board_sound_prune, 'start').mockImplementation(() => {
				steps.push('prune')
			})
			run_board_cli_prepared.started(exits, () => drawn_logged(steps), LOOK)

			expect(steps).toStrictEqual(order)
			expect(book.can_prepare()).toBe(preparing)
		},
	)
})

describe('run_board_cli.run — single frames', () => {
	it.each([[['--once']], [['--chat']], [['--frame']]])(
		'starts no preparer for %j',
		async (argv) => {
			const ports = vi.spyOn(run_board_sound_prepare_thread, 'prepared_ports')
			const started = vi.spyOn(run_board_cli_prepared, 'started')

			vi.spyOn(process.stderr, 'write').mockReturnValue(true)
			const code = await run_board_cli.run(argv, live_ports())

			expect(code).toBe(0)
			expect(started).not.toHaveBeenCalled()
			expect(ports).not.toHaveBeenCalled()
			expect(book.can_prepare()).toBe(false)
		},
	)
})
