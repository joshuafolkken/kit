import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_loop_repeat_cli } from './run-board-sound-loop-repeat-cli'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_wav } from './run-board-sound-wav'

// `josh board:loop-repeat`: the yardsticks on a WAV clip, the usage for a call that is not whole and
// the read error for a clip at another rate. The clip is read through a mocked `readFileSync`.

const CLIPS = vi.hoisted(() => new Map<string, Uint8Array>())

vi.mock('node:fs', async (original) => {
	const actual = await original<object>()

	return {
		...actual,
		readFileSync: vi.fn((path: unknown) => {
			const clip = CLIPS.get(String(path))

			if (clip === undefined) throw new Error(`${path}: no such clip`)

			return Buffer.from(clip)
		}),
	}
})

const { run } = run_board_sound_loop_repeat_cli
const { SAMPLE_RATE } = run_board_sound_shape
const LOOP_MS = 20
const CLIP_MS = 200
const HALF_SCALE = 16_000
const OTHER_RATE = 44_100
const FAILURE = 1
const SUCCESS = 0

// A clip of `period_ms` loops at `rate`, its second half silent.
function clip_of(rate: number): Uint8Array {
	const length = (CLIP_MS * rate) / 1000
	const period = (LOOP_MS * rate) / 1000
	const samples = Int16Array.from({ length }, (_, index) =>
		index < length / 2 ? Math.round(HALF_SCALE * Math.sin((2 * Math.PI * index) / period)) : 0,
	)

	return run_board_sound_wav.wav_of(samples, rate)
}

function printed(argv: ReadonlyArray<string>): { code: number; lines: Array<string> } {
	const lines: Array<string> = []

	function keep(line: string): void {
		lines.push(line)
	}

	vi.spyOn(console, 'info').mockImplementation(keep)
	vi.spyOn(console, 'error').mockImplementation(keep)

	return { code: run(argv), lines }
}

CLIPS.set('loop.wav', clip_of(SAMPLE_RATE))
CLIPS.set('other.wav', clip_of(OTHER_RATE))

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_sound_loop_repeat_cli', () => {
	it('prints how far the sound repeats one loop later', () => {
		const { code, lines } = printed(['loop.wav', '--at', '0', '--from', '18', '--to', '22'])

		expect(code).toBe(SUCCESS)
		expect(lines).toHaveLength(1)
		expect(lines[0]).toMatch(/^repeat at 0 ms: 0\.9\d{3}$|^repeat at 0 ms: 1\.0000$/u)
	})

	it('prints the tail’s levels and the decay time after an end', () => {
		const { code, lines } = printed(['loop.wav', '--end', '100', '--after', '20,40'])

		expect(code).toBe(SUCCESS)
		expect(lines.map((line) => line.split(':', 1)[0])).toStrictEqual([
			'+20 ms',
			'+40 ms',
			'decay time (60 dB)',
		])
	})

	it('prints the usage for a call that is not whole', () => {
		const { code, lines } = printed(['loop.wav', '--at', '0'])

		expect(code).toBe(FAILURE)
		expect(lines[0]).toMatch(/^Usage: josh board:loop-repeat/u)
	})

	it('refuses a clip at another rate', () => {
		const { code, lines } = printed(['other.wav', '--end', '100', '--after', '20'])

		expect(code).toBe(FAILURE)
		expect(lines[0]).toContain('44100 Hz')
	})
})

describe('run_board_sound_loop_repeat_cli — a decay slope needs two --after times', () => {
	it.each(['20', '20,20'])('prints the usage for --after %s', (after) => {
		const { code, lines } = printed(['loop.wav', '--end', '100', '--after', after])

		expect(code).toBe(FAILURE)
		expect(lines[0]).toMatch(/^Usage: josh board:loop-repeat/u)
		expect(lines.join('\n')).not.toContain('NaN')
	})
})
