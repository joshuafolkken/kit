import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it, vi } from 'vitest'
import { run_board_sound_ear_fixture } from './run-board-sound-ear-fixture'
import { run_board_sound_ear_io } from './run-board-sound-ear-io'
import { run_board_sound_wav } from './run-board-sound-wav'

// The ear's WAVs: a written clip read back, ffmpeg's cut arguments (mocked) and a codec cue rendered.

vi.mock('node:child_process', async (original) => ({
	...(await original<object>()),
	execFileSync: vi.fn(),
}))

const { sine } = run_board_sound_ear_fixture
const DIRECTORY = temporary_directory('suite')('ear-io-')
const LENGTH = 4800
const TONE_HZ = 1000
const OTHER_RATE = 44_100
const LSB = 1 / 32_768

function in_directory(name: string): string {
	return path.join(DIRECTORY, name)
}

describe('run_board_sound_ear_io.write_wav and clip', () => {
	it('reads back what it wrote within one step of 16 bits', () => {
		const tone = sine(TONE_HZ, LENGTH)
		const file = in_directory('tone.wav')

		run_board_sound_ear_io.write_wav(file, tone)

		const read = run_board_sound_ear_io.clip(file)

		expect(read).toHaveLength(LENGTH)

		for (const [index, value] of tone.entries()) {
			expect(Math.abs((read[index] ?? 0) - value)).toBeLessThanOrEqual(LSB)
		}
	})

	it('throws on a clip at another rate', () => {
		const file = in_directory('other.wav')

		writeFileSync(file, run_board_sound_wav.wav_of(new Int16Array(LENGTH), OTHER_RATE))

		expect(() => run_board_sound_ear_io.clip(file)).toThrow(/44100 Hz/u)
	})
})

describe('run_board_sound_ear_io.cut', () => {
	it('asks ffmpeg for the span as a bare mono clip at the board rate', () => {
		run_board_sound_ear_io.cut('source.mp4', 'out.wav', 1500, 2250)

		const [command, argv] = vi.mocked(execFileSync).mock.calls.at(-1) ?? []

		expect(command).toBe('ffmpeg')
		expect(argv).toEqual(expect.arrayContaining(['-ss', '1.5', '-t', '0.75', '-ar', '48000']))
		expect(argv?.at(-1)).toBe('out.wav')
	})
})

describe('run_board_sound_ear_io.render', () => {
	it('renders a codec cue in a sound slot', () => {
		const samples = run_board_sound_ear_io.render('TICK', '1')

		expect(samples.some((value) => value !== 0)).toBe(true)
	})

	it('throws on an unknown cue or slot', () => {
		expect(() => run_board_sound_ear_io.render('NO_SUCH_CUE', '1')).toThrow(/no codec cue/u)
		expect(() => run_board_sound_ear_io.render('TICK', '9')).toThrow(/no sound slot 9/u)
	})
})

describe('run_board_sound_ear_io.printed', () => {
	it('prints the lines and returns 0', () => {
		const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)

		expect(run_board_sound_ear_io.printed(() => ['a', 'b'], 'usage')).toBe(0)
		expect(info.mock.calls).toEqual([['a'], ['b']])
		info.mockRestore()
	})

	it('prints the usage for no whole call, or the thrown error, and returns 1', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)

		expect(run_board_sound_ear_io.printed(() => undefined, 'usage')).toBe(1)
		expect(
			run_board_sound_ear_io.printed(() => {
				throw new Error('unreadable')
			}, 'usage'),
		).toBe(1)
		expect(
			run_board_sound_ear_io.printed(() => {
				throw Object.assign(new TypeError('bad flag'), { code: 'ERR_PARSE_ARGS_UNKNOWN_OPTION' })
			}, 'usage'),
		).toBe(1)
		expect(error.mock.calls).toEqual([['usage'], ['unreadable'], ['usage']])
		error.mockRestore()
	})
})
