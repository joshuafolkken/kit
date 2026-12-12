#!/usr/bin/env tsx
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { run_board_sound_filter } from './run-board-sound-filter'
import { run_board_sound_loop_repeat, type Search } from './run-board-sound-loop-repeat'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_wav } from './run-board-sound-wav'

// `josh board:loop-repeat` — `run-board-sound-loop-repeat.ts`'s yardsticks on a WAV clip, so fitting a
// looped sample needs no scratch script: `--at` how far the sound there repeats one loop later, or
// `--end` the tail's levels after a sound's end and the decay time they give. The clip is a 16-bit
// mono WAV at the board's rate with the canonical header and no other chunk (`run-board-sound-wav.ts`
// → `decoded`), the form the board renders; `--band` holds it to a band first.

interface Values {
	band?: string
	at?: string
	from?: string
	to?: string
	stretch: string
	end?: string
	after?: string
}

const ARGV_OFFSET = 2
const FAILURE_EXIT_CODE = 1
const SUCCESS_EXIT_CODE = 0
const FULL_SCALE = 32_768
const MS_PER_SECOND = 1000
const SAMPLES_PER_MS = run_board_sound_shape.SAMPLE_RATE / MS_PER_SECOND
const DIGITS = 4
// The canonical header's `data` tag, just before its size and the samples.
const DATA_TAG = 'data'
const SIZE_FIELD_BYTES = 4
const DATA_TAG_END = run_board_sound_wav.HEADER_BYTES - SIZE_FIELD_BYTES
const DATA_TAG_OFFSET = DATA_TAG_END - DATA_TAG.length
const COMMAND = 'josh board:loop-repeat <clip.wav> [--band <low_hz>:<high_hz>]'
const USAGE = [
	`Usage: ${COMMAND} --at <ms> --from <ms> --to <ms> [--stretch <share>]`,
	`       ${COMMAND} --end <ms> --after <ms,ms,…>  (two or more different times)`,
].join('\n')
const MIN_AFTER_TIMES = 2
const OPTIONS = {
	band: { type: 'string' },
	at: { type: 'string' },
	from: { type: 'string' },
	to: { type: 'string' },
	stretch: { type: 'string', default: '0' },
	end: { type: 'string' },
	after: { type: 'string' },
} as const

// `text` as a finite number; undefined when it is absent or is not one.
function number_of(text: string | undefined): number | undefined {
	const value = text === undefined || text === '' ? NaN : Number(text)

	return Number.isFinite(value) ? value : undefined
}

// Each of `texts` as a number; undefined when any is not one.
function numbers_of(texts: ReadonlyArray<string | undefined>): Array<number> | undefined {
	const numbers = texts
		.map((text) => number_of(text))
		.filter((value): value is number => value !== undefined)

	return numbers.length === texts.length ? numbers : undefined
}

// The sample `ms` into the clip.
function sample_at(ms: number): number {
	return Math.round(ms * SAMPLES_PER_MS)
}

// `samples` held to `band` (`<low_hz>:<high_hz>`), or as they are without one; undefined for a bad band.
function banded(samples: Samples, band: string | undefined): Samples | undefined {
	if (band === undefined) return samples

	const [low_hz, high_hz] = band.split(':').map((part) => number_of(part))

	if (low_hz === undefined || high_hz === undefined) return undefined

	return run_board_sound_filter.banded(samples, { low_hz, high_hz })
}

// The clip's samples (full scale 1); throws when its rate is not the board's.
function clip(path: string): Samples {
	const wav = readFileSync(path)
	const { sample_rate, samples } = run_board_sound_wav.decoded(wav)

	if (wav.toString('latin1', DATA_TAG_OFFSET, DATA_TAG_END) !== DATA_TAG) {
		throw new Error(`${path}: a chunk before \`data\`; write it with no metadata`)
	}

	if (sample_rate !== run_board_sound_shape.SAMPLE_RATE) {
		throw new Error(
			`${path}: ${String(sample_rate)} Hz, not the board's ${String(run_board_sound_shape.SAMPLE_RATE)} Hz`,
		)
	}

	return Float64Array.from(samples, (value) => value / FULL_SCALE)
}

// Where `--from`, `--to` and `--stretch` look for the next loop; undefined when one is not a number.
function search_of(values: Values): Search | undefined {
	const numbers = numbers_of([values.from, values.to, values.stretch])

	if (numbers === undefined) return undefined

	const [from_ms = 0, to_ms = 0, stretch = 0] = numbers

	return { from_ms, to_ms, stretch }
}

// The `--at` line, or undefined when a value is missing.
function repeat_lines(samples: Samples, values: Values): Array<string> | undefined {
	const at = number_of(values.at)
	const search = search_of(values)

	if (at === undefined || search === undefined) return undefined

	const value = run_board_sound_loop_repeat.repeat(samples, sample_at(at), search)

	return [`repeat at ${String(at)} ms: ${value.toFixed(DIGITS)}`]
}

// The `--after` times, or undefined when one is not a number or fewer than `MIN_AFTER_TIMES` differ:
// a decay slope needs a spread of times.
function after_times(values: Values): Array<number> | undefined {
	const at_ms = numbers_of((values.after ?? '').split(','))

	return at_ms !== undefined && new Set(at_ms).size >= MIN_AFTER_TIMES ? at_ms : undefined
}

// The `--end` lines, or undefined when a value is missing.
function tail_lines(samples: Samples, values: Values): Array<string> | undefined {
	const end = number_of(values.end)
	const at_ms = after_times(values)

	if (end === undefined || at_ms === undefined) return undefined

	const levels = run_board_sound_loop_repeat.tail(samples, sample_at(end), at_ms)
	const lines = at_ms.map((ms, index) => {
		return `+${String(ms)} ms: ${(levels[index] ?? 0).toFixed(1)} dB`
	})
	const decay = run_board_sound_loop_repeat.decay_time(at_ms, levels)

	return [...lines, `decay time (60 dB): ${decay.toFixed(DIGITS - 1)} s`]
}

// The report for one parsed call, or undefined when it is not a whole one.
function lines_of(path: string, values: Values): Array<string> | undefined {
	const samples = banded(clip(path), values.band)

	if (samples === undefined) return undefined

	return values.end === undefined ? repeat_lines(samples, values) : tail_lines(samples, values)
}

// The clip's path and the flags; undefined for an unknown flag, a flag with no value or not one path.
function parsed(argv: ReadonlyArray<string>): { path: string; values: Values } | undefined {
	try {
		const { values, positionals } = parseArgs({
			args: [...argv],
			options: OPTIONS,
			allowPositionals: true,
		})
		const [path] = positionals

		return path !== undefined && positionals.length === 1 ? { path, values } : undefined
	} catch {
		return undefined
	}
}

// The report for `argv`, or undefined when it is not a whole call; throws when the clip cannot be read.
function report(argv: ReadonlyArray<string>): Array<string> | undefined {
	const call = parsed(argv)

	return call && lines_of(call.path, call.values)
}

// The report for `argv`, or the usage or the read error to print instead.
function outcome(argv: ReadonlyArray<string>): { lines: Array<string> } | { error: string } {
	try {
		const lines = report(argv)

		return lines === undefined ? { error: USAGE } : { lines }
	} catch (error: unknown) {
		return { error: error instanceof Error ? error.message : String(error) }
	}
}

function run(argv: ReadonlyArray<string>): number {
	const result = outcome(argv)

	if ('error' in result) {
		console.error(result.error)

		return FAILURE_EXIT_CODE
	}

	for (const line of result.lines) console.info(line)

	return SUCCESS_EXIT_CODE
}

function main(argv: ReadonlyArray<string>): void {
	process.exitCode = run(argv)
}

const run_board_sound_loop_repeat_cli = { run }

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(ARGV_OFFSET))

export { run_board_sound_loop_repeat_cli }
