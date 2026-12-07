import { readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_live_sound } from './run-board-live-sound'
import { run_board_sound_palettes_rk800 } from './sound/run-board-sound-palettes-rk800'
import { run_board_sound_player } from './sound/run-board-sound-player'
import { run_board_sound_prime } from './sound/run-board-sound-prime'
import type { Palette } from './sound/run-board-sound-score'
import { run_board_sound_store } from './sound/run-board-sound-store'
import { run_board_sound_voice, type Sound } from './sound/run-board-sound-voice'
import { run_board_sound_wav } from './sound/run-board-sound-wav'
import { run_board_theme_defs } from './theme/run-board-theme-defs'

// A wait that stops drawing always shows its mark, the path that skips the work included
// (`prompts/performance.md`, its section on waits). A theme's first showing primes its length-free
// sounds (`warm` → `score.prime`): the board asks first, under a probe, whether that would synthesize,
// shows the preparing mark if so, then warms (`run-board-live-sound.ts` → `readied`). The defect this
// holds: an entry missing from the sound store synthesized on the board's thread with no mark. So the
// probe and the work are paired — a showing that synthesizes was marked first, and one the store
// answers is not marked and synthesizes nothing. The theme's own tracks are stubbed; its prime is the
// real one over a palette of fresh sounds, so nothing another test kept in memory answers for the store.

const { warm } = run_board_live_sound
const WOPR = run_board_theme_defs.THEME_DEFS.wopr
const { score } = WOPR
const { RK800 } = run_board_sound_palettes_rk800
const START_HZ = 330
const END_HZ = 550
const PROGRESS_HZ = 770
// Three runs — one sample, one sample, two samples — no synthesis of those tones could give.
const STORED_RUNS = [[0.25], [0.5], [-0.5, 0.75]]
const UNMARKED_WORK =
	'A first showing did work its frame waits on without the preparing mark: the probe ' +
	'(`run_board_sound_wav.would_render`) must see every synthesis `warm` does, so the board shows the ' +
	'mark first (prompts/performance.md, its section on waits).'
const STORED_WORK =
	'A first showing the sound store answers marked or synthesized: the stored path reads its entry and ' +
	'does no heavy work.'
const state = { directory: '' }
const create_directory = temporary_directory()

// What one first showing did: whether the probe asked for the mark, how many syntheses ran under the
// probe and in the warm after it, and the samples the palette's sounds were left with.
interface Showing {
	is_marked: boolean
	made_in_probe: number
	made_in_warm: number
	samples: Array<Array<number>>
}

function sound_of(hz: number): Sound {
	return { peak: 1, layers: [[{ tone: { hz, ms: 5, wave: 'sine' } }]] }
}

// A palette named `name` whose length-free sounds are made afresh, so no memo holds them.
function palette_of(name: string): Palette {
	return {
		...RK800,
		name,
		row: { ...RK800.row, start: sound_of(START_HZ), end: sound_of(END_HZ), beats: () => [] },
		progress_end: sound_of(PROGRESS_HZ),
		progress_cues: () => [],
	}
}

// Each synthesis `stored_bytes` is asked for, counted into `made`.
function counted(made: { count: number }): void {
	const stored = run_board_sound_wav.stored_bytes.bind(run_board_sound_wav)

	vi.spyOn(run_board_sound_wav, 'stored_bytes').mockImplementation((name, make) =>
		stored(name, () => {
			made.count += 1

			return make()
		}),
	)
}

// The board's first showing of wopr, primed over `palette`: the probe, then the warm.
function shown(palette: Palette): Showing {
	const made = { count: 0 }

	counted(made)
	vi.mocked(score.prime).mockImplementation(() => {
		run_board_sound_prime.prime(palette)
	})
	const is_marked = run_board_sound_wav.would_render(() => warm('wopr'))
	const made_in_probe = made.count

	warm('wopr')
	const sounds = run_board_sound_prime.length_free_sounds(palette)
	const samples = sounds.map((sound) => [...run_board_sound_voice.sound_samples(sound)])

	return { is_marked, made_in_probe, made_in_warm: made.count - made_in_probe, samples }
}

// The one `.f64` entry the store holds, overwritten with `STORED_RUNS` as the prime lays runs out.
function stored_runs_written(): void {
	const entry = readdirSync(state.directory).find((file) => file.endsWith('.f64')) ?? ''
	const lengths = STORED_RUNS.map((run) => run.length)
	const values = Float64Array.from([STORED_RUNS.length, ...lengths, ...STORED_RUNS.flat()])

	writeFileSync(
		path.join(state.directory, entry),
		new Uint8Array(values.buffer, values.byteOffset, values.byteLength),
	)
}

beforeEach(() => {
	state.directory = create_directory('josh-warm-prime-')
	vi.spyOn(run_board_sound_store, 'scope').mockReturnValue(state.directory)

	for (const track of ['notice', 'appear'] as const) {
		vi.spyOn(score, track).mockReturnValue(undefined)
	}

	for (const track of ['typing', 'typed_end'] as const) {
		vi.spyOn(WOPR, track).mockReturnValue(undefined)
	}

	vi.spyOn(score, 'prime').mockImplementation(() => undefined)
	vi.spyOn(run_board_sound_player, 'prepare').mockImplementation(() => undefined)
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_live_sound.warm — the preparing mark paired with the work', () => {
	it('marks a first showing whose primed entry is missing, then synthesizes it under the mark', () => {
		const { is_marked, made_in_probe, made_in_warm } = shown(palette_of('cold'))

		expect({ is_marked, made_in_probe, made_in_warm }, UNMARKED_WORK).toStrictEqual({
			is_marked: true,
			made_in_probe: 0,
			made_in_warm: 1,
		})
	})

	it('neither marks nor synthesizes a first showing whose primed entry is stored', () => {
		run_board_sound_prime.prime(palette_of('stored'))
		stored_runs_written()

		expect(shown(palette_of('stored')), STORED_WORK).toStrictEqual({
			is_marked: false,
			made_in_probe: 0,
			made_in_warm: 0,
			samples: STORED_RUNS,
		})
	})
})
