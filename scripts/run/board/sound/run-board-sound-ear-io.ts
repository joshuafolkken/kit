import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { run_board_sound_codec_variant } from './run-board-sound-codec-variant'
import { run_board_sound_palettes_codec } from './run-board-sound-palettes-codec'
import type { Palette } from './run-board-sound-score'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'
import { run_board_sound_wav } from './run-board-sound-wav'

// The WAVs under `josh board:ear` (joshuafolkken/kit#9627) and `josh board:loop-repeat`: a clip read at
// the board's rate, samples written as one, a reference cut to one with ffmpeg, and a codec cue
// rendered in a sound slot (`run-board-sound-codec-variant.ts`).

const FULL_SCALE = 32_768
const LARGEST_SAMPLE = 32_767
// The canonical header's `data` tag, just before its size and the samples.
const DATA_TAG = 'data'
const SIZE_FIELD_BYTES = 4
const DATA_TAG_END = run_board_sound_wav.HEADER_BYTES - SIZE_FIELD_BYTES
const DATA_TAG_OFFSET = DATA_TAG_END - DATA_TAG.length
const MS_PER_SECOND = 1000
const FAILURE_EXIT_CODE = 1
const SUCCESS_EXIT_CODE = 0
const PARSE_ERROR = 'ERR_PARSE_ARGS_'
const { SAMPLE_RATE } = run_board_sound_shape
const { FIRST_VARIANT, VARIANT_STOPS } = run_board_sound_codec_variant

// The clip's samples (full scale 1); throws when its rate is not the board's.
function clip(path: string): Samples {
	const wav = readFileSync(path)
	const { sample_rate, samples } = run_board_sound_wav.decoded(wav)

	if (wav.toString('latin1', DATA_TAG_OFFSET, DATA_TAG_END) !== DATA_TAG) {
		throw new Error(`${path}: a chunk before \`data\`; write it with no metadata`)
	}

	if (sample_rate !== SAMPLE_RATE) {
		throw new Error(`${path}: ${String(sample_rate)} Hz, not the board's ${String(SAMPLE_RATE)} Hz`)
	}

	return Float64Array.from(samples, (value) => value / FULL_SCALE)
}

function to_int16(value: number): number {
	return Math.round(Math.max(-1, Math.min(1, value)) * LARGEST_SAMPLE)
}

// `samples` (full scale 1, clamped) written to `path` as a 16-bit mono WAV at the board's rate.
function write_wav(path: string, samples: Samples): void {
	const pcm = Int16Array.from(samples, (value) => to_int16(value))

	writeFileSync(path, run_board_sound_wav.wav_of(pcm, SAMPLE_RATE))
}

function seconds(ms: number): string {
	return String(ms / MS_PER_SECOND)
}

// `from_ms` to `to_ms` of `source` (any ffmpeg reads) written to `out` as a clip `clip` reads.
function cut(source: string, out: string, from_ms: number, to_ms: number): void {
	const time = ['-ss', seconds(from_ms), '-t', seconds(to_ms - from_ms)]
	const format = ['-ac', '1', '-ar', String(SAMPLE_RATE), '-c:a', 'pcm_s16le']
	const bare = ['-map_metadata', '-1', '-fflags', '+bitexact']

	execFileSync('ffmpeg', ['-y', ...time, '-i', source, ...format, ...bare, out], {
		stdio: 'ignore',
	})
}

function palette_of(slot: string): Palette {
	const palette =
		slot === FIRST_VARIANT
			? run_board_sound_palettes_codec.CODEC
			: run_board_sound_palettes_codec.CODEC_VARIANTS[slot]

	if (palette === undefined) {
		throw new Error(`no sound slot ${slot}: one of ${VARIANT_STOPS.join(', ')}`)
	}

	return palette
}

// The codec cue `cue` as slot `slot` plays it; throws on an unknown cue or slot.
function render(cue: string, slot: string): Samples {
	const sound = palette_of(slot).sounds?.get(cue)

	if (sound === undefined) throw new Error(`no codec cue ${cue}`)

	return run_board_sound_codec_variant.within(slot, () =>
		run_board_sound_voice.sound_samples(sound()),
	)
}

// True for `parseArgs`'s errors: an unknown flag, a flag with no value or an unexpected positional.
function is_parse_error(error: unknown): boolean {
	return error instanceof Error && 'code' in error && String(error.code).startsWith(PARSE_ERROR)
}

// What to print for `error`: the usage for a `parseArgs` error, else its message.
function message_of(error: unknown, usage: string): string {
	if (is_parse_error(error)) return usage

	return error instanceof Error ? error.message : String(error)
}

// The lines `report` gives, or the usage (no whole call, or a `parseArgs` error) or the error to print
// instead.
function outcome(
	report: () => Array<string> | undefined,
	usage: string,
): { lines: Array<string> } | { error: string } {
	try {
		const lines = report()

		return lines === undefined ? { error: usage } : { lines }
	} catch (error: unknown) {
		return { error: message_of(error, usage) }
	}
}

// Prints the lines `report` gives and returns 0, or prints the usage (no whole call, or a `parseArgs`
// error) or the thrown error and returns 1 — the exit of `josh board:ear` and `josh board:loop-repeat`.
function printed(report: () => Array<string> | undefined, usage: string): number {
	const result = outcome(report, usage)

	if ('error' in result) {
		console.error(result.error)

		return FAILURE_EXIT_CODE
	}

	for (const line of result.lines) console.info(line)

	return SUCCESS_EXIT_CODE
}

const run_board_sound_ear_io = { clip, write_wav, cut, render, printed }

export { run_board_sound_ear_io }
