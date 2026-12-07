import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_fixture } from './run-board-fixture'
import { run_board_live } from './run-board-live'
import { run_board_live_sound } from './run-board-live-sound'
import { run_board_sound_player } from './sound/run-board-sound-player'
import { run_board_sound_prepare_book } from './sound/run-board-sound-prepare-book'
import { run_board_sound_preparer_fixture } from './sound/run-board-sound-preparer-fixture'
import type { ResidentChild } from './sound/run-board-sound-resident'
import type { TypingSound } from './sound/run-board-sound-typing'
import { run_board_theme_registry } from './theme/run-board-theme-registry'
import type { ThemeRun } from './theme/run-board-theme-run'

// A real start holds the board's first frame until the resident player's output is open, so the opening
// — its picture, its bed, its typing trill — starts from the first frame drawn after the wait. No sound
// plays: the resident player the board opens is a fake child that never says it is open, and the
// player's own starts are stubbed.

const { LOCAL, START, STOPPED, harness, plan_titled } = run_board_fixture
const { READY_WAIT_MS } = run_board_live_sound
const TRILL: TypingSound = { set: () => undefined, stop: () => undefined }
// Sleeps enough for the first frame to be drawn, the board's clock standing still through them.
const SLEEPS = 20
// The waits before the first frame on a cold cache: the player's alone — the start waits for its
// preparer under the loading box, asking for no sleep.
const START_WAITS = [READY_WAIT_MS]
const sounds_directory = temporary_directory()

// eslint-disable-next-line unicorn/prefer-event-target -- stands in for a spawned child, a Node EventEmitter
class FakeChild extends EventEmitter implements ResidentChild {
	readonly stdin = new PassThrough()
	readonly stdout = new PassThrough()
	readonly unref = vi.fn()
}

// The board's own `prepare` — called as its trill is made, before its first frame — opening the resident
// player on a fake child that never writes its first line, so it is still opening for ever.
function still_opening(): void {
	const { prepare } = run_board_sound_player
	const ports = { spawner: () => new FakeChild(), length_ms: () => 0, after: () => undefined }

	vi.spyOn(run_board_sound_player, 'prepare').mockImplementation(() => {
		prepare({ platform: 'darwin', ports })
	})
	vi.spyOn(run_board_sound_player, 'start').mockImplementation(() => undefined)
	vi.spyOn(run_board_sound_player, 'loop').mockImplementation(() => undefined)
}

// The theme run the board opens, kept as it is made.
function kept_run(): { current: ThemeRun | undefined } {
	const kept: { current: ThemeRun | undefined } = { current: undefined }
	const { run_of } = run_board_theme_registry

	vi.spyOn(run_board_theme_registry, 'run_of').mockImplementation((theme, color_depth) => {
		kept.current = run_of(theme, color_depth)

		return kept.current
	})

	return kept
}

// A sleep that moves the board's clock on by the waits before its first frame alone — the player's —
// and stops the board after `SLEEPS` in all; each wait asked for is kept.
function waiting(clock: { now_ms: number }, asked: Array<number>): (ms: number) => Promise<void> {
	return async (ms) => {
		asked.push(ms)
		if (asked.length <= START_WAITS.length) clock.now_ms += ms
		if (asked.length > SLEEPS) throw STOPPED
	}
}

// A cold cache in color, a player still opening, and the board's preparer in this process.
async function cold_start(): Promise<void> {
	vi.stubEnv('FORCE_COLOR', '3')
	vi.stubEnv('CLAUDE_CONFIG_DIR', sounds_directory('josh-ready-'))
	still_opening()
	await run_board_sound_preparer_fixture.offered()
}

afterEach(() => {
	run_board_sound_player.close()
	run_board_sound_prepare_book.reset()
	vi.restoreAllMocks()
	vi.unstubAllEnvs()
})

describe('run_board_live.watch waiting for the resident player', () => {
	it('starts the opening on the first frame drawn after the wait', async () => {
		await cold_start()
		const run = kept_run()
		const { ports, clock } = harness(LOCAL, [plan_titled('a')])
		const asked: Array<number> = []
		const board = { ...ports, typing_sound: TRILL, sleep: waiting(clock, asked) }

		await expect(run_board_live.watch(board, 'wopr')).rejects.toBe(STOPPED)

		expect(asked.slice(0, START_WAITS.length)).toStrictEqual(START_WAITS)
		expect(run.current?.part).toMatchObject({ name: 'opening', start_ms: START + READY_WAIT_MS })
	})
})
