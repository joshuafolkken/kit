import { readFileSync } from 'node:fs'
import path from 'node:path'
import { run_board_theme_defs } from '#scripts/run/board/theme/run-board-theme-defs'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { run_board_sound_dtmf } from './run-board-sound-dtmf'
import { run_board_sound_keypad } from './run-board-sound-keypad'
import { run_board_sound_wav } from './run-board-sound-wav'

// The flux typing loop: Doc's three keying passes, one press every two letters, each press its
// measured key held its measured length, ended through its release at the unit's end.

const { LETTERS_PER_PRESS, LINE, PASSES, typing_samples, typing_wav } = run_board_sound_keypad
const { SAMPLE_RATE } = run_board_sound_dtmf
const create_directory = temporary_directory()
const LETTER_MS = 50
const MS_PER_SECOND = 1000
const CHANNELS_OFFSET = 22
const RATE_OFFSET = 24
const BITS_OFFSET = 34
const BITS = 16
const PRESSES = PASSES.flat()
const FULL_SCALE = 32_767
// A sample a release leaves at its last step: well under a hundredth of the loop's peak.
const NEAR_SILENT = 16

function samples_in(ms: number): number {
	return Math.round((ms * SAMPLE_RATE) / MS_PER_SECOND)
}

function unit_at(samples: Int16Array, index: number, unit: number): Int16Array {
	return samples.slice(index * unit, (index + 1) * unit)
}

describe('run_board_sound_keypad.PASSES — the three keying passes as measured', () => {
	it('keys 5369, 87085 and 36711 in order, a press every two letters', () => {
		expect(PASSES.map((pass) => pass.map(([key]) => key).join(''))).toStrictEqual([
			'5369',
			'87085',
			'36711',
		])
		expect(LETTERS_PER_PRESS).toBe(2)
	})
})

describe('run_board_sound_keypad.typing_samples — one unit per press, its beep at its head', () => {
	it('makes a unit of two letters per press, silent once the press is released', () => {
		const unit = samples_in(LETTER_MS * LETTERS_PER_PRESS)
		const samples = typing_samples(LETTER_MS)
		const [, held_ms = 0] = PRESSES[0] ?? []
		const first = unit_at(samples, 0, unit)

		expect(samples).toHaveLength(unit * PRESSES.length)
		expect(first.some((value) => value !== 0)).toBe(true)
		expect(first.slice(samples_in(held_ms)).every((value) => value === 0)).toBe(true)
	})

	it('ends a press held past its unit through its release at the unit end', () => {
		const fast_ms = 10
		const unit = samples_in(fast_ms * LETTERS_PER_PRESS)
		const samples = typing_samples(fast_ms)
		const second = unit_at(samples, 1, unit)

		expect(samples).toHaveLength(unit * PRESSES.length)
		expect(second.some((value) => Math.abs(value) > NEAR_SILENT)).toBe(true)
		expect(Math.abs(second.at(-1) ?? FULL_SCALE)).toBeLessThanOrEqual(NEAR_SILENT)
	})

	it.each([30, 40, 50, 60, 80])(
		'meets every unit end and the loop seam at silence at %i ms a letter',
		(letter_ms) => {
			const unit = samples_in(letter_ms * LETTERS_PER_PRESS)
			const samples = typing_samples(letter_ms)
			const ends = PRESSES.map((_, index) => samples[(index + 1) * unit - 1] ?? FULL_SCALE)

			expect(samples[0]).toBe(0)
			expect(ends.every((value) => Math.abs(value) <= NEAR_SILENT)).toBe(true)
		},
	)
})

describe('run_board_sound_keypad.typing_wav — the flux keypad loop as a cached WAV', () => {
	it('writes a 48 kHz 16-bit mono keypad-passes WAV of the samples', () => {
		const file = typing_wav(LETTER_MS, create_directory('josh-keypad-')) ?? ''
		const bytes = readFileSync(file)

		expect(path.basename(file)).toMatch(/^keypad-passes-[\da-f]+\.wav$/u)
		expect(bytes.readUInt16LE(CHANNELS_OFFSET)).toBe(1)
		expect(bytes.readUInt32LE(RATE_OFFSET)).toBe(48_000)
		expect(bytes.readUInt16LE(BITS_OFFSET)).toBe(BITS)
		const expected = run_board_sound_wav.wav_of(typing_samples(LETTER_MS), SAMPLE_RATE)

		expect(bytes).toEqual(Buffer.from(expected))
	})

	it('keys the beats on the line the bttf theme types', () => {
		expect(LINE).toBe("Roads? Where we're going, we don't need roads.")
		expect(run_board_theme_defs.THEME_DEFS.flux.intro.line).toBe(LINE)
	})
})
