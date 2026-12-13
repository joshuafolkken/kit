import { execFileSync } from 'node:child_process'
import { copyFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_ear_cli } from './run-board-sound-ear-cli'
import { run_board_sound_ear_fixture } from './run-board-sound-ear-fixture'
import { run_board_sound_ear_io } from './run-board-sound-ear-io'

// `josh board:ear`: each analysis on a WAV written to a temporary directory, the usage for a call
// that is not whole and the read error for a missing WAV. ffmpeg (`clip`) is mocked.

vi.mock('node:child_process', async (original) => ({
	...(await original<object>()),
	execFileSync: vi.fn(),
}))

const { run } = run_board_sound_ear_cli
const { sine } = run_board_sound_ear_fixture
const DIRECTORY = temporary_directory('suite')('ear-cli-')
const TONE = path.join(DIRECTORY, 'tone.wav')
const SOURCE = 'source.mp4'
const LENGTH = 24_000
const TONE_HZ = 1000
const FAILURE = 1
const SUCCESS = 0

run_board_sound_ear_io.write_wav(TONE, sine(TONE_HZ, LENGTH))

afterEach(() => {
	vi.restoreAllMocks()
})

function printed(argv: ReadonlyArray<string>): { code: number; lines: Array<string> } {
	const lines: Array<string> = []

	function keep(line: string): void {
		lines.push(line)
	}

	vi.spyOn(console, 'info').mockImplementation(keep)
	vi.spyOn(console, 'error').mockImplementation(keep)

	return { code: run(argv), lines }
}

describe('run_board_sound_ear_cli.run — one WAV', () => {
	it('spectrum: the tone first, at 0 dB', () => {
		const { code, lines } = printed(['spectrum', TONE])

		expect(code).toBe(SUCCESS)
		expect(lines[0]).toBe('1000.0 Hz: 0.0 dB')
	})

	it('track: the held tone and its points every 100 ms', () => {
		const { code, lines } = printed(['track', TONE, '--every', '100'])

		expect(code).toBe(SUCCESS)
		expect(lines[0]).toMatch(/^(?:999|1000)\.\d → (?:999|1000)\.\d Hz, largest step 0\.\d cents/u)
		expect(lines[1]).toMatch(/^0 ms: (?:999|1000)\.\d Hz, /u)
	})

	it('frames, top and shape: their headline lines', () => {
		expect(printed(['frames', TONE]).lines[0]).toMatch(/^AM depth: 0\.0\d\d$/u)
		expect(printed(['top', TONE]).lines[0]).toMatch(/^top within 40 dB: \d+ Hz$/u)
		expect(printed(['shape', TONE]).lines).toContain('length: 500 ms')
	})

	it('shape: says the WAV ends before the first tail point', () => {
		expect(printed(['shape', TONE]).lines).toContain('tail: the WAV ends before +50 ms')
	})

	it('reads only the slice --from / --to give', () => {
		expect(printed(['shape', TONE, '--from', '100', '--to', '300']).lines).toContain(
			'length: 200 ms',
		)
	})
})

describe('run_board_sound_ear_cli.run — two WAVs and writing', () => {
	it('map: no audible difference between a WAV and itself', () => {
		const { code, lines } = printed(['map', TONE, TONE])

		expect(code).toBe(SUCCESS)
		expect(lines.slice(1).every((line) => line.includes('audible 0 ms'))).toBe(true)
	})

	it('render: writes a codec cue that reads back', () => {
		const out = path.join(DIRECTORY, 'tick.wav')

		expect(printed(['render', 'TICK', '1', out]).lines).toEqual([`wrote ${out}: TICK as SOUND 1`])
		expect(run_board_sound_ear_io.clip(out).length).toBeGreaterThan(0)
	})

	it('clip: hands the span to ffmpeg', () => {
		const { code } = printed(['clip', SOURCE, 'out.wav', '--from', '1000', '--to', '2000'])

		expect(code).toBe(SUCCESS)
		expect(vi.mocked(execFileSync)).toHaveBeenCalled()
	})

	it('check: cuts the clip, renders the cue and prints the verdict counts first', () => {
		vi.mocked(execFileSync).mockImplementation((_command, args) => {
			copyFileSync(TONE, args?.at(-1) ?? '')

			return Buffer.alloc(0)
		})

		const argv = ['check', 'TICK', '1', SOURCE, '--from', '0', '--to', '500']
		const { code, lines } = printed(argv)

		expect(code).toBe(SUCCESS)
		expect(lines[0]).toMatch(/^verdict: audible \d+, borderline \d+, inaudible \d+, unjudged \d+$/u)
		expect(lines).toContain('ear features: clip | render')
	})
})

describe('run_board_sound_ear_cli.run — usage', () => {
	it('lists check in the usage', () => {
		const { lines } = printed(['check'])

		expect(lines.join('\n')).toContain(
			'josh board:ear check <cue> <slot> <source> --from <ms> --to <ms>',
		)
	})
})

describe('run_board_sound_ear_cli.run — refusals', () => {
	it.each([
		[[]],
		[['nope', TONE]],
		[['spectrum']],
		[['spectrum', TONE, '--range', 'x']],
		[['track', TONE, '--every', '0']],
		[['clip', SOURCE, 'out.wav', '--from', '2000', '--to', '1000']],
		[['check', 'TICK', '1', SOURCE]],
		[['shape', TONE, '--bogus']],
		[['shape', TONE, '--from', '300', '--to', '100']],
		[['shape', TONE, '--to', '1OO']],
		[['frames', TONE, '--from', 'abc']],
		[['frames', TONE, '--from', '-5']],
	])('prints the usage for %j', (argv) => {
		const { code, lines } = printed(argv)

		expect(code).toBe(FAILURE)
		expect(lines[0]).toMatch(/^Usage: josh board:ear/u)
	})

	it('prints the read error for a missing WAV', () => {
		const { code, lines } = printed(['shape', path.join(DIRECTORY, 'missing.wav')])

		expect(code).toBe(FAILURE)
		expect(lines[0]).toMatch(/ENOENT/u)
	})

	it.each([
		[['map', TONE, TONE, '--from', '5000', '--to', '6000']],
		[['shape', TONE, '--from', '600']],
		[['shape', TONE, '--from', '0', '--to', '0.01']],
	])('prints an error, not an analysis of nothing, for a slice with no sample: %j', (argv) => {
		const { code, lines } = printed(argv)

		expect(code).toBe(FAILURE)
		expect(lines[0]).toMatch(/select no sample of the WAV$/u)
	})
})
