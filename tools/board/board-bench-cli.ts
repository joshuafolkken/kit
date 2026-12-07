#!/usr/bin/env tsx
import { createHash, type Hash } from 'node:crypto'
import { loadavg } from 'node:os'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { run_board_theme, type Theme } from '#scripts/run/board/theme/run-board-theme'
import {
	run_board_theme_stress_fixture,
	type StressBoard,
} from '#scripts/run/board/theme/run-board-theme-stress-fixture'
import { board_bench_smooth_cli } from './board-bench-smooth-cli'
import { board_bench_stats, type Stages } from './board-bench-stats'
import { board_bench_theme, type Bench, type ThemeBench } from './board-bench-theme'
import { board_bench_tick } from './board-bench-tick'

// `josh board:bench`: the board's frame budget on one stress board, as CPU time on the board's thread
// per frame kind and stage — the second's redraw (idle and changed), each theme's turns through every
// scene and its heaviest one, the switch to each theme after a warm round — median/max, the bytes
// written, and a sha256 of every frame's bytes: the same hash before and after a change proves its
// frames byte-identical. CPU time, not wall time, so a loaded machine moves the figures less.

const USAGE =
	'Usage: josh board:bench [--columns <n>] [--rows <n>] [--frames <n>] [--ticks <n>] [--switches <n>] [--theme <theme>]'
const OPTIONS = {
	columns: { type: 'string', default: '200' },
	rows: { type: 'string', default: '50' },
	frames: { type: 'string', default: '60' },
	ticks: { type: 'string', default: '20' },
	switches: { type: 'string', default: '5' },
	theme: { type: 'string' },
} as const
const ARGV_OFFSET = 2
const FAILURE_EXIT_CODE = 2
const COUNT = /^\d+$/u
const HASH_SHOWN = 16
const LABEL_WIDTH = 15
const DIGITS = 2
const WARM_FRAMES = 5
const RGB_COLOR_LEVEL = '3'

interface BenchOptions {
	board: StressBoard
	counts: { frames: number; ticks: number; switches: number }
	themes: ReadonlyArray<Theme>
}

function count_of(text: string): number {
	return COUNT.test(text) ? Number(text) : NaN
}

function board_of(columns: number, rows: number): StressBoard | undefined {
	const { MATRIX } = run_board_theme_stress_fixture

	return MATRIX.find((board) => board.columns === columns && board.rows === rows)
}

function themes_of(theme: string | undefined): ReadonlyArray<Theme> | undefined {
	if (theme === undefined) return run_board_theme.THEMES
	const known = run_board_theme.THEMES.find((name) => name === theme)

	return known === undefined ? undefined : [known]
}

function options_of(argv: ReadonlyArray<string>): BenchOptions | undefined {
	const { values } = parseArgs({ args: [...argv], options: OPTIONS, strict: true })
	const counts = {
		frames: count_of(values.frames),
		ticks: count_of(values.ticks),
		switches: count_of(values.switches),
	}
	const board = board_of(count_of(values.columns), count_of(values.rows))
	const themes = themes_of(values.theme)
	const is_known = board !== undefined && themes !== undefined

	return is_known && Object.values(counts).every((count) => !Number.isNaN(count))
		? { board, counts, themes }
		: undefined
}

// A kind's stages as `stage median/max`, then how many frames.
function line_of(label: string, stages: Stages): string {
	const shown = [...stages].map(([stage, samples]) => {
		const digits = stage === 'bytes' ? 0 : DIGITS
		const median = board_bench_stats.median(samples).toFixed(digits)

		return `${stage} ${median}/${board_bench_stats.longest(samples).toFixed(digits)}`
	})
	const count = stages.get('total')?.length ?? 0

	return `${label.padEnd(LABEL_WIDTH)}${shown.join('  ')}  (n ${String(count)})`
}

// Every theme's turns as one.
function merged(found: ReadonlyArray<ThemeBench>): Stages {
	const all: Stages = new Map()
	const turns = found.map(({ turn }) => turn)

	for (const stages of turns) {
		for (const [stage, samples] of stages) {
			board_bench_stats.samples_of(all, stage).push(...samples)
		}
	}

	return all
}

function theme_line(theme: Theme, found: ThemeBench, hash: Hash): string {
	const { ms, scene, frame } = found.heaviest
	const turns = line_of('turn '.concat(theme), found.turn)
	const digest = hash.digest('hex').slice(0, HASH_SHOWN)

	return `${turns}  heaviest ${scene}#${String(frame)} ${ms.toFixed(DIGITS)}  hash ${digest}`
}

function heading(options: BenchOptions): string {
	const { board, counts } = options
	const load = loadavg()
		.map((value) => value.toFixed(DIGITS))
		.join(' ')
	const size = `${String(board.columns)}x${String(board.rows)}`

	return `board:bench ${size} · ${String(counts.frames)} frames a scene · load ${load} · CPU ms median/max`
}

// The switch to every theme: the first, each theme built for the first time in the process as a
// theme's first showing builds it, then `switches` times over.
function switches(options: BenchOptions, hash: Hash): { first: Stages; again: Stages } {
	const first: Stages = new Map()
	const again: Stages = new Map()
	const bench: Bench = { board: options.board, frames: 0, hash }
	const rounds = Array.from({ length: options.counts.switches }, () => again)

	for (const into of [first, ...rounds]) {
		for (const theme of options.themes) board_bench_theme.switched(into, bench, theme)
	}

	return { first, again }
}

// Every theme's turns run a few frames a scene untimed, so the first theme timed pays no warm-up.
function warmed(options: BenchOptions): void {
	const bench: Bench = { board: options.board, frames: WARM_FRAMES, hash: createHash('sha256') }

	for (const theme of options.themes) board_bench_theme.theme_bench(bench, theme)
}

// Each theme's turns, a line each, their frames' bytes into `frames_hash`.
function theme_turns(options: BenchOptions, frames_hash: Hash, lines: Array<string>): Stages {
	warmed(options)
	const found = options.themes.map((theme) => {
		const hash = createHash('sha256')
		const bench: Bench = { board: options.board, frames: options.counts.frames, hash }
		const measured = board_bench_theme.theme_bench(bench, theme)

		frames_hash.update(hash.copy().digest('hex'))
		lines.push(theme_line(theme, measured, hash))

		return measured
	})

	return merged(found)
}

// The bench run and its table, line by line.
function bench_lines(options: BenchOptions): Array<string> {
	const frames_hash = createHash('sha256')
	const tick_hash = createHash('sha256')
	const tick = board_bench_tick.ticks(tick_hash, options.board, undefined, options.counts.ticks)
	const lines = [heading(options)]
	const switched = switches(options, frames_hash)
	const turns = theme_turns(options, frames_hash, lines)

	lines.push(
		line_of('turn all', turns),
		line_of('switch first', switched.first),
		line_of('switch', switched.again),
		line_of('tick idle', tick.idle),
		line_of('tick change', tick.changed),
		`hash frames    ${frames_hash.digest('hex')}`,
		`hash ticks     ${tick_hash.digest('hex')}`,
	)

	return lines
}

function run(argv: ReadonlyArray<string>, write: (text: string) => void): number {
	const options = options_of(argv)

	if (options === undefined) {
		write(`${USAGE}\n  a board of run-board-theme-stress-fixture.ts → MATRIX`)

		return FAILURE_EXIT_CODE
	}

	for (const line of bench_lines(options)) write(line)

	return 0
}

function printed(text: string): void {
	process.stdout.write(`${text}\n`)
}

// `--smooth` times the frame loop's every frame (`board-bench-smooth-cli.ts`), in 24-bit color whatever
// stdout is, as `board:smooth-check` replays; the tick bench keeps its own output.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const argv = process.argv.slice(ARGV_OFFSET)

	if (argv.includes('--smooth')) {
		process.env['FORCE_COLOR'] = RGB_COLOR_LEVEL
		Reflect.deleteProperty(process.env, 'NO_COLOR')
		process.exitCode = await board_bench_smooth_cli.run(argv, printed)
	} else process.exitCode = run(argv, printed)
}

const board_bench_cli = { run }

export { board_bench_cli }
