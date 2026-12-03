import path from 'node:path'
import { atomic_write } from '#scripts/lib/atomic-write'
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
import { run_board_sound_prepare, type Prepared } from './run-board-sound-prepare'
import {
	run_board_sound_prepare_book,
	type Link,
	type PartAsk,
} from './run-board-sound-prepare-book'
import { run_board_sound_prepare_thread } from './run-board-sound-prepare-thread'
import type { TypingSound } from './run-board-sound-typing'
import { run_board_sound_wav } from './run-board-sound-wav'
import type { BoardPorts } from './run-board-state'
import type { Theme } from './run-board-theme-defs'

// The live board's real demo switch with a preparer in this process standing in for the thread
// (design F): the switched theme's showing asks it and draws the preparing mark, its sounds skipped
// meanwhile; the board's own thread writes none of the theme's first-showing sounds; once the preparer
// has answered, the theme sounds. The preparer renders only as a step of the test, outside the board's
// hold, and is told apart from the board's thread by a flag. The cache is a temporary directory.

const { LOCAL, STOPPED, harness, plan_titled } = run_board_fixture
const { lines_of, terminal_of } = run_board_frame_fixture
const book = run_board_sound_prepare_book
const PANE: TerminalSize = { rows: 24, columns: 80 }
const RGB = { color_depth: () => run_board_paint.RGB_COLOR_DEPTH }
const MARKED = 'W+'
const UNMARKED = 'W-'
const NOTICE = 'wopr-notice'
// wopr's first showing rendered cold takes a few seconds, longer beside a full suite.
const THEME_MS = 40_000
const sounds_directory = temporary_directory()

function nothing(): void {
	// silent
}

const TRILL: TypingSound = { set: nothing, stop: nothing, revoice: nothing }

// What the test's preparer was asked, and who wrote each sound: the preparer or the board's thread.
interface Preparer {
	asks: Array<{ theme: Theme; parts: ReadonlyArray<PartAsk> }>
	rendered: Array<Prepared>
	is_producing: boolean
	board_writes: Array<string>
	writes: number
	hold: () => boolean
	link: Link
}

function preparer_of(): Preparer {
	return {
		link: { post: nothing, close: nothing },
		asks: [],
		rendered: [],
		is_producing: false,
		board_writes: [],
		writes: 0,
		hold: () => false,
	}
}

// Each write of a sound by the board's thread logged; the board's hold kept, so the preparer can
// lift it while it renders, as a thread of its own is outside it.
function watched_store(preparer: Preparer): void {
	const write = atomic_write.replace_file.bind(atomic_write)
	const withhold = run_board_sound_wav.withhold.bind(run_board_sound_wav)

	vi.spyOn(atomic_write, 'replace_file').mockImplementation((target, content, options) => {
		if (preparer.is_producing) preparer.writes += 1
		else preparer.board_writes.push(path.basename(target))
		write(target, content, options)
	})
	vi.spyOn(run_board_sound_wav, 'withhold').mockImplementation((is_on) => {
		preparer.hold = is_on
		withhold(is_on)
	})
}

// The preparer's renders of every ask so far, each start told; their ends are told by `answered`.
function produced(preparer: Preparer): void {
	const asks = preparer.asks.splice(0)

	run_board_sound_wav.withhold(() => false)
	preparer.is_producing = true

	for (const { theme, parts } of asks) {
		book.heard(preparer.link, { theme, event: 'start' })
		preparer.rendered.push(run_board_sound_prepare.prepared(theme, parts))
	}

	preparer.is_producing = false
	run_board_sound_wav.withhold(preparer.hold)
}

// Every production rendered so far told done.
function answered(preparer: Preparer): void {
	for (const tally of preparer.rendered.splice(0)) {
		book.heard(preparer.link, { ...tally, event: 'done' })
	}
}

// The test's preparer offered to the board as its thread would be.
function offered(ports: BoardPorts, preparer: Preparer): BoardPorts {
	preparer.link = {
		post: (message) => {
			const { theme, parts } = message as { theme: Theme; parts: ReadonlyArray<PartAsk> }

			preparer.asks.push({ theme, parts })
		},
		close: nothing,
	}

	return run_board_sound_prepare_thread.prepared_ports(ports, { first: [] }, () => preparer.link)
}

// A step of the test as a redraw begins: a key typed, or the preparer rendering what it was asked —
// answering (`answer`) or not yet (`render`).
type Step = string | 'answer' | 'render'

function keyboard(): { input: KeyInput; type: (chunk: string) => void } {
	const held: { on_data: ((chunk: string) => void) | undefined } = { on_data: undefined }
	const store = { load: () => new Set<never>(), save: nothing, load_sound: () => true }
	const input: KeyInput = {
		is_tty: true,
		raw: nothing,
		listen: (on_data) => {
			held.on_data = on_data
		},
		close: nothing,
		interrupt: nothing,
		store: { ...store, save_sound: nothing },
	}

	return { input, type: (chunk) => held.on_data?.(chunk) }
}

function player_of(log: Array<string>): BoardPlayer {
	return {
		start: (file) => {
			log.push(`S:${path.basename(file)}`)
		},
		loop: nothing,
		stop_all: nothing,
		close: nothing,
		prepare: nothing,
		opening: () => undefined,
		delay_ms: () => 0,
	}
}

function is_marked(frames: ReadonlyArray<string>): boolean {
	return lines_of(terminal_of(frames, PANE)).some((line) =>
		line.includes(run_board_preparing.WORDS),
	)
}

// `step` taken as a redraw begins, logged as `K:<step>`; the key it types, none for the preparer's.
function stepped(step: Step, preparer: Preparer, log: Array<string>): string {
	log.push(`K:${step}`)
	if (step !== 'answer' && step !== 'render') return step
	produced(preparer)
	if (step === 'answer') answered(preparer)

	return ''
}

// The board's ports, each write logged as marked or not and each sound started, `steps` taken one as
// each redraw begins and the board stopped after them.
function logged_ports(
	log: Array<string>,
	steps: ReadonlyArray<Step>,
	preparer: Preparer,
): BoardPorts {
	const board = harness(LOCAL, [plan_titled('a')])
	const { input, type } = keyboard()
	const redraws = { count: 0 }
	const ports: BoardPorts = {
		...board.ports,
		...RGB,
		keys: input,
		player: player_of(log),
		typing_sound: TRILL,
		size: () => PANE,
		write: (frame) => {
			board.ports.write(frame)
			log.push(is_marked(board.frames) ? MARKED : UNMARKED)
		},
		enter_stage: (stage) => {
			if (stage !== 'redraw') return
			type(stepped(steps[redraws.count] ?? '', preparer, log))
			redraws.count += 1
		},
		sleep: async (ms) => {
			board.clock.now_ms += ms
			if (redraws.count > steps.length) await board.ports.sleep(ms)
		},
	}

	return offered(ports, preparer)
}

interface Watched {
	log: Array<string>
	preparer: Preparer
}

async function watched(steps: ReadonlyArray<Step>): Promise<Watched> {
	vi.stubEnv('CLAUDE_CONFIG_DIR', sounds_directory('josh-prepared-'))
	vi.stubEnv('FORCE_COLOR', '3')
	const log: Array<string> = []
	const preparer = preparer_of()

	watched_store(preparer)
	await expect(run_board_live.watch(logged_ports(log, steps, preparer), undefined)).rejects.toBe(
		STOPPED,
	)

	return { log, preparer }
}

// The log between the first entry `from` and the next `to`.
function between(log: ReadonlyArray<string>, from: string, to: string): Array<string> {
	const start = log.indexOf(from)
	const end = log.indexOf(to, start + 1)

	return log.slice(start + 1, end === -1 ? undefined : end)
}

function is_notice(entry: string): boolean {
	return entry.startsWith(`S:${NOTICE}`)
}

afterEach(() => {
	book.reset()
	run_board_sound_wav.withhold(() => false)
	vi.unstubAllEnvs()
	vi.restoreAllMocks()
})

describe('run_board_live.watch — a demo switch with a preparer', () => {
	it(
		'marks the switch, skips its NOTICE, writes no first-showing sound on its thread, then sounds',
		async () => {
			const steps = ['/', '1', '', 'w', '', 'answer', '', '', 'w', '']
			const { log, preparer } = await watched(steps)
			const waiting = between(log, 'K:w', 'K:answer')

			expect(waiting).toContain(MARKED)
			expect(waiting.some((entry) => is_notice(entry))).toBe(false)
			expect(log.slice(log.lastIndexOf('K:w')).some((entry) => is_notice(entry))).toBe(true)
			expect([preparer.board_writes, preparer.writes > 0]).toStrictEqual([[], true])
		},
		THEME_MS,
	)

	// The preparer has written the theme but not answered yet: the store holds every sound, so only the
	// showing's wait keeps the mark (`run-board-spin.ts` → `is_waiting`).
	it(
		'keeps the mark while the showing waits on the preparer, its sounds already stored',
		async () => {
			const steps = ['/', '1', '', 'render', '', '', 'answer', '', '']
			const { log } = await watched(steps)
			const rendered = between(log, 'K:render', 'K:answer')

			expect(rendered).toContain(MARKED)
			expect(rendered).not.toContain(UNMARKED)
			expect(log.findLast((entry) => entry === MARKED || entry === UNMARKED)).toBe(UNMARKED)
		},
		THEME_MS,
	)
})
