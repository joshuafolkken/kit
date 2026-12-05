#!/usr/bin/env tsx
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { run_board_frame_pace } from '#scripts/run/board/run-board-frame-pace'
import type { Scene } from '#scripts/run/board/run-board-motion-fixture'
import { run_board_theme } from '#scripts/run/board/run-board-theme'
import type { ThemeValue } from '#scripts/run/board/run-board-theme-run'
import { board_smooth_boundary } from './board-smooth-boundary'
import { board_smooth_lines, type Checked } from './board-smooth-lines'
import { board_smooth_record, type Saved } from './board-smooth-record'
import { board_smooth_replay } from './board-smooth-replay'

// `josh board:smooth-check`: the smoothness switch checked on the live stress board. Each theme × scene
// is replayed through the real frame loop on a virtual clock with smoothness on and off; with it on, the
// screen at every tick boundary must equal the one with it off (`.claude/skills/board-theme/
// theme-motion.md` → "The 20 fps mode"). `--save` keeps the writes' hashes; `--against` says SAME or
// DIFF per theme × scene, so smoothness off proven byte-identical across a change.

const USAGE =
	'Usage: josh board:smooth-check [--theme <theme,…|none>] [--scene <scene,…>] [--seconds <n>] [--cells] [--save <file>] [--against <file>]'
// The seconds a scene by default: past the longest part (trace's opening) and the events' own lengths.
const OPTIONS = {
	theme: { type: 'string' },
	scene: { type: 'string' },
	seconds: { type: 'string', default: '14' },
	cells: { type: 'boolean', default: false },
	save: { type: 'string' },
	against: { type: 'string' },
} as const
const ARGV_OFFSET = 2
const DIFFER_EXIT_CODE = 1
const FAILURE_EXIT_CODE = 2
const COUNT = /^[1-9]\d*$/u
// The opening, the ending, the idle board and the demo's events NOTICE, PROGRESS and ROW.
const SCENES: ReadonlyArray<Scene> = ['opening', 'ending', 'idle', 'n', 'p', 'r']
const NONE = 'none'
const RGB_COLOR_LEVEL = '3'
const FRAME_DIGITS = 2
const VALUES: ReadonlyArray<ThemeValue> = [...run_board_theme.THEMES, '']

interface CheckOptions {
	pairs: Array<{ value: ThemeValue; scene: Scene }>
	seconds: number
	is_cells: boolean
	save: string | undefined
	against: string | undefined
}

function value_name(value: ThemeValue): string {
	return value === '' ? NONE : value
}

// The names in comma-separated `text` that `known` holds, by name; all of `known` where none is given.
function picked<T>(
	text: string | undefined,
	known: ReadonlyArray<T>,
	name: (item: T) => string,
): Array<T> | undefined {
	if (text === undefined) return [...known]
	const found = text.split(',').map((part) => known.find((item) => name(item) === part))

	return found.every((item) => item !== undefined) ? found : undefined
}

// Every theme in every scene; no theme only on the idle board, where it draws nothing else.
function pairs_of(
	values: ReadonlyArray<ThemeValue>,
	scenes: ReadonlyArray<Scene>,
): CheckOptions['pairs'] {
	const pairs = values.flatMap((value) => scenes.map((scene) => ({ value, scene })))

	return pairs.filter(({ value, scene }) => value !== '' || scene === 'idle')
}

function options_of(argv: ReadonlyArray<string>): CheckOptions | undefined {
	const { values } = parseArgs({ args: [...argv], options: OPTIONS, strict: true })
	const themes = picked(values.theme, VALUES, value_name)
	const scenes = picked(values.scene, SCENES, String)
	const { save, against } = values

	if (themes === undefined || scenes === undefined || !COUNT.test(values.seconds)) return undefined

	return {
		pairs: pairs_of(themes, scenes),
		seconds: Number(values.seconds),
		is_cells: values.cells,
		save,
		against,
	}
}

// One theme × scene checked; the differing cells kept only where `--cells` shows them. Its writes are
// dropped as it returns, so a run holds one pair's writes at a time.
async function checked(
	pair: CheckOptions['pairs'][number],
	options: CheckOptions,
): Promise<Checked> {
	const replay = { ...pair, seconds: options.seconds }
	const on = await board_smooth_replay.replay({ ...replay, is_smooth: true })
	const off = await board_smooth_replay.replay({ ...replay, is_smooth: false })

	return {
		key: `${value_name(pair.value)} ${pair.scene}`,
		on: board_smooth_record.figures_of(on.writes),
		off: board_smooth_record.figures_of(off.writes),
		differs: board_smooth_boundary.boundaries(on, off, options.seconds, {
			scene: pair.scene,
			is_cells: options.is_cells,
		}),
	}
}

// `one` as the summary needs it once its lines are written: its boundaries without their cells.
function shown(one: Checked): Checked {
	return { ...one, differs: one.differs.map((boundary) => ({ ...boundary, cells: [] })) }
}

// A run checked: its options, the saved run it is compared against, and where its lines go.
interface Check {
	options: CheckOptions
	saved: Saved | undefined
	write: (text: string) => void
}

// Every pair checked one after another, its lines written as it ends.
async function all_checked(check: Check, left: CheckOptions['pairs']): Promise<Array<Checked>> {
	const [next, ...rest] = left

	if (next === undefined) return []
	const one = await checked(next, check.options)
	const cells = board_smooth_lines.cell_lines(one)

	for (const line of [board_smooth_lines.line_of(one, check.saved), ...cells]) check.write(line)

	return [shown(one), ...(await all_checked(check, rest))]
}

// The run saved at `--against`, which must have replayed as many seconds a scene.
async function saved_of(options: CheckOptions): Promise<Saved | undefined> {
	if (options.against === undefined) return undefined
	const saved = await board_smooth_record.read_saved(options.against)

	if (saved?.seconds !== options.seconds) {
		throw new Error(`${options.against} holds no run of ${String(options.seconds)} s a scene`)
	}

	return saved
}

// The conditions: the board, the seconds a scene, and the frame time the frame loop paces by.
function heading(options: CheckOptions): string {
	const seconds = String(options.seconds)
	const frame = run_board_frame_pace.MIN_FRAME_MS.toFixed(FRAME_DIGITS)

	return `board:smooth-check 200x50 · ${seconds} s a scene · frame time ${frame} ms · on/off: smoothness on/off`
}

// The check run, its summary written, the run saved where asked; 1 where anything differs.
async function reported(options: CheckOptions, write: Check['write']): Promise<number> {
	const saved = await saved_of(options)

	write(heading(options))
	const found = await all_checked({ options, saved, write }, options.pairs)
	const summary = board_smooth_lines.summary(found, saved)
	const record = board_smooth_lines.record_of(found, options.seconds)

	for (const line of summary.lines) write(line)
	if (options.save !== undefined) await board_smooth_record.write_saved(options.save, record)

	return summary.is_clean ? 0 : DIFFER_EXIT_CODE
}

async function checked_run(argv: ReadonlyArray<string>, write: Check['write']): Promise<number> {
	const options = options_of(argv)

	if (options !== undefined) return await reported(options, write)
	const themes = VALUES.map((value) => value_name(value)).join(' ')

	write(`${USAGE}\n  themes: ${themes}\n  scenes: ${SCENES.join(' ')}`)

	return FAILURE_EXIT_CODE
}

// An unreadable saved run or bad arguments are a refusal, not a difference.
async function run(argv: ReadonlyArray<string>, write: (text: string) => void): Promise<number> {
	try {
		return await checked_run(argv, write)
	} catch (error) {
		write(`board:smooth-check — ${error instanceof Error ? error.message : String(error)}`)

		return FAILURE_EXIT_CODE
	}
}

// The board colors and lays out its themes by what stdout draws (`run-board-paint.ts`): the command's
// process draws in 24-bit color whatever its stdout is, so a pipe and a terminal replay alike.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
	process.env['FORCE_COLOR'] = RGB_COLOR_LEVEL
	Reflect.deleteProperty(process.env, 'NO_COLOR')
	process.exitCode = await run(process.argv.slice(ARGV_OFFSET), (text) => {
		process.stdout.write(`${text}\n`)
	})
}

const board_smooth_check_cli = { SCENES, picked, run }

export { board_smooth_check_cli }
