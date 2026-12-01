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
import { run_board_sound_wav, type SampledSound } from './run-board-sound-wav'
import type { BoardPorts } from './run-board-state'
import type { Theme } from './run-board-theme-defs'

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
// Three themes rendered cold take about 7 s alone, longer beside a full suite.
const THREE_THEMES_MS = 40_000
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

// Whether resolving the sound renders it now: its file is not there yet.
function is_rendering(sound: SampledSound, directory: string | undefined): boolean {
	return run_board_sound_wav.would_render(() =>
		run_board_sound_wav.resolved_samples(sound, directory),
	)
}

// Each render of a sound whose file is missing logged as `R:<name>`, the cache a fresh directory.
function renders_logged(log: Array<string>): void {
	vi.stubEnv('CLAUDE_CONFIG_DIR', sounds_directory('josh-preparing-'))
	vi.stubEnv('FORCE_COLOR', '3')
	const resolve = run_board_sound_wav.resolved_samples.bind(run_board_sound_wav)

	vi.spyOn(run_board_sound_wav, 'resolved_samples').mockImplementation((sound, target) => {
		if (!run_board_sound_wav.is_probing() && is_rendering(sound, target)) {
			log.push(`${RENDER}${sound.name}`)
		}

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

async function switched_log(presses: ReadonlyArray<string>, theme?: Theme): Promise<Array<string>> {
	const log: Array<string> = []

	renders_logged(log)
	await expect(run_board_live.watch(logged_ports(log, presses), theme)).rejects.toBe(STOPPED)

	return log
}

function is_render(entry: string): boolean {
	return entry.startsWith(RENDER)
}

// A run of renders: the write before it and the renders, in order.
interface RenderRun {
	before: string
	renders: Array<string>
}

// `entry`, a render, added to the last run, or to a new one where the entry before it was a write.
function joined(runs: Array<RenderRun>, previous: string, entry: string): void {
	if (!is_render(previous)) runs.push({ before: previous, renders: [] })
	runs.at(-1)?.renders.push(entry)
}

// The log's runs of renders.
function render_runs(log: ReadonlyArray<string>): Array<RenderRun> {
	const runs: Array<RenderRun> = []

	for (const [index, entry] of log.entries()) {
		if (is_render(entry)) joined(runs, log[index - 1] ?? '', entry)
	}

	return runs
}

// Each of `names` logged as the render of `theme`'s sound of that name.
function sounds_of(theme: string, names: ReadonlyArray<string>): Array<string> {
	return names.map((name) => `${RENDER}${theme}-${name}`)
}

// Themes the tests switch to are each first shown once in the process: a score keeps each track it
// resolved for the process.
describe('run_board_live.watch preparing mark on a demo switch', () => {
	it('renders all of a switched theme’s sounds at once, the mark written before', async () => {
		const runs = render_runs(await switched_log(['/', '1']))
		// wopr types in the teletype's notes, a WAV the cue cache writes (`cached_wav`), not logged here.
		const renders = sounds_of('wopr', ['notice', 'appear', 'typed', 'opening', 'ending'])

		expect(runs).toStrictEqual([{ before: MARKED, renders }])
	})

	it('draws the mark no longer than the frame after the renders', async () => {
		const log = await switched_log(['/', '2'])
		const after = log.slice(log.findLastIndex((entry) => is_render(entry)) + 2)

		expect(after).not.toContain(MARKED)
		expect(after).toContain(UNMARKED)
	})

	// A board started in a theme on a cold cache, its opening played through, then two switches.
	it(
		'writes the mark before the renders of the start and of the first and second switch',
		async () => {
			const presses = ['', '', '', '', '', '', '', '', '/', '5', '3', '']
			const runs = render_runs(await switched_log(presses, 'skynet'))
			const names = runs.map(({ renders }) => renders[0])

			expect(names).toStrictEqual(['R:skynet-notice', 'R:nixie-notice', 'R:flux-notice'])
			expect(runs.map(({ before }) => before)).toStrictEqual([MARKED, MARKED, MARKED])
		},
		THREE_THEMES_MS,
	)

	// A ROW of a new length once the theme is shown renders in its own frame, with no mark and no wait.
	it('shows no mark for a ROW’s new length once the theme is shown', async () => {
		const runs = render_runs(await switched_log(['/', '4', '', 'd', '']))
		const row = runs.find(({ renders }) => renders.some((name) => name.includes('-row')))

		expect(runs[0]?.before).toBe(MARKED)
		expect(row?.before).toBe(UNMARKED)
	})
})
