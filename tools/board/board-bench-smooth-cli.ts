import { writeFile } from 'node:fs/promises'
import { loadavg } from 'node:os'
import { parseArgs } from 'node:util'
import type { Scene } from '#scripts/run/board/run-board-motion-fixture'
import { run_board_theme } from '#scripts/run/board/run-board-theme'
import type { ThemeValue } from '#scripts/run/board/run-board-theme-run'
import {
	run_board_theme_stress_fixture,
	type StressBoard,
} from '#scripts/run/board/run-board-theme-stress-fixture'
import { board_bench_smooth, type Measured, type SmoothPair } from './board-bench-smooth'
import { board_bench_smooth_lines, type PairResult } from './board-bench-smooth-lines'
import { board_smooth_check_cli } from './board-smooth-check-cli'

// `josh board:bench --smooth`: each theme × scene × board × smoothness timed frame by frame through the
// real frame loop (`board-bench-smooth.ts`). The process first warms the shared code on no theme, then
// times each theme's first frame — cold, its first showing in the process — then warms every pair
// untimed before timing it, so a one-off warm-up never reads as a slow effect. `--reverse` times the
// pairs in the opposite order, for runs alternating order; `--save` keeps every pair's figures as JSON.

const USAGE =
	'Usage: josh board:bench --smooth [--theme <theme,…|none>] [--scene <scene,…>] [--size <WxH,…>] [--seconds <n>] [--reverse] [--save <file>]'
const OPTIONS = {
	smooth: { type: 'boolean', default: false },
	theme: { type: 'string' },
	scene: { type: 'string' },
	size: { type: 'string', default: '200x50,80x24' },
	seconds: { type: 'string', default: '14' },
	reverse: { type: 'boolean', default: false },
	save: { type: 'string' },
} as const
const FAILURE_EXIT_CODE = 2
const COUNT = /^[1-9]\d*$/u
const NONE = 'none'
const DIGITS = 2
const WARM_SECONDS = 2
const JSON_INDENT = '\t'
const VALUES: ReadonlyArray<ThemeValue> = [...run_board_theme.THEMES, '']
const MODES: ReadonlyArray<boolean> = [true, false]

interface SmoothOptions {
	values: Array<ThemeValue>
	scenes: Array<Scene>
	boards: Array<StressBoard>
	seconds: number
	is_reversed: boolean
	save: string | undefined
}

// A theme's first frame in the process and the one after it, in ms.
interface Cold {
	value: ThemeValue
	board: string
	first_ms: number
	second_ms: number
}

function value_name(value: ThemeValue): string {
	return value === '' ? NONE : value
}

function board_name(board: StressBoard): string {
	return `${String(board.columns)}x${String(board.rows)}`
}

const { picked } = board_smooth_check_cli

function options_of(argv: ReadonlyArray<string>): SmoothOptions | undefined {
	const { values } = parseArgs({ args: [...argv], options: OPTIONS, strict: true })
	const themes = picked(values.theme, VALUES, value_name)
	const scenes = picked(values.scene, board_smooth_check_cli.SCENES, String)
	const boards = picked(values.size, run_board_theme_stress_fixture.MATRIX, board_name)

	if (themes === undefined || scenes === undefined || boards === undefined) return undefined
	if (!COUNT.test(values.seconds)) return undefined

	return {
		values: themes,
		scenes,
		boards,
		seconds: Number(values.seconds),
		is_reversed: values.reverse,
		save: values.save,
	}
}

// Every pair of `options`, in the order timed.
function pairs_of(options: SmoothOptions): Array<SmoothPair> {
	const { seconds } = options
	const pairs = options.values.flatMap((value) =>
		options.scenes.flatMap((scene) =>
			options.boards.flatMap((board) =>
				MODES.map((is_smooth) => ({ value, scene, board, is_smooth, seconds })),
			),
		),
	)

	return options.is_reversed ? pairs.toReversed() : pairs
}

// `work` on each of `items` one after another, never two at once: each times its own frames.
async function in_order<T, R>(
	items: ReadonlyArray<T>,
	work: (item: T) => Promise<R>,
	done: Array<R> = [],
): Promise<Array<R>> {
	const item = items[done.length]

	if (item === undefined) return done
	done.push(await work(item))

	return await in_order(items, work, done)
}

function idle_of(value: ThemeValue, board: StressBoard, seconds: number): SmoothPair {
	return { value, scene: 'idle', board, is_smooth: true, seconds }
}

// `value`'s first frame on `board` and the one after it.
async function cold_of(value: ThemeValue, board: StressBoard): Promise<Cold> {
	const { frames } = await board_bench_smooth.measured(idle_of(value, board, 1))

	return {
		value,
		board: board_name(board),
		first_ms: frames[0]?.ms ?? 0,
		second_ms: frames[1]?.ms ?? 0,
	}
}

// Each theme's first frame on each board, after the shared code warmed on no theme; only a theme's
// first board is its first showing in the process.
async function colds(options: SmoothOptions): Promise<Array<Cold>> {
	const values = options.is_reversed ? options.values.toReversed() : options.values
	const shown = values.flatMap((value) => options.boards.map((board) => ({ value, board })))

	await in_order(options.boards, async (board) => {
		await board_bench_smooth.measured(idle_of('', board, WARM_SECONDS))
	})

	return await in_order(shown, async ({ value, board }) => await cold_of(value, board))
}

function result_of(pair: SmoothPair, measured: Measured): PairResult {
	return {
		theme: value_name(pair.value),
		scene: pair.scene,
		board: board_name(pair.board),
		mode: pair.is_smooth ? 'on' : 'off',
		...board_bench_smooth_lines.figures_of(measured, pair.seconds),
	}
}

function heading(options: SmoothOptions): string {
	const load = loadavg()
		.map((value) => value.toFixed(DIGITS))
		.join(' ')
	const order = options.is_reversed ? 'reversed' : 'forward'

	return `board:bench --smooth · ${String(options.seconds)} s a scene · ${order} · load ${load} · frame ms wall`
}

// Every pair warmed untimed, then timed, a line each.
async function timed_pairs(
	options: SmoothOptions,
	write: (text: string) => void,
): Promise<Array<PairResult>> {
	return await in_order(pairs_of(options), async (pair) => {
		await board_bench_smooth.measured({ ...pair, seconds: WARM_SECONDS })
		const result = result_of(pair, await board_bench_smooth.measured(pair))

		write(board_bench_smooth_lines.line_of(result))

		return result
	})
}

// The cold frames and every pair, a line each, saved where `--save` asks.
async function reported(options: SmoothOptions, write: (text: string) => void): Promise<void> {
	write(heading(options))
	const cold = await colds(options)

	for (const found of cold) write(board_bench_smooth_lines.cold_line(found))
	const results = await timed_pairs(options, write)

	write(`load after ${loadavg()[0]?.toFixed(DIGITS) ?? ''}`)
	if (options.save === undefined) return
	const saved = { heading: heading(options), cold, results }

	await writeFile(options.save, `${JSON.stringify(saved, undefined, JSON_INDENT)}\n`)
}

async function run(argv: ReadonlyArray<string>, write: (text: string) => void): Promise<number> {
	const options = options_of(argv)

	if (options !== undefined) {
		await reported(options, write)

		return 0
	}

	write(`${USAGE}\n  themes: ${VALUES.map((value) => value_name(value)).join(' ')}`)

	return FAILURE_EXIT_CODE
}

const board_bench_smooth_cli = { run }

export { board_bench_smooth_cli }
export type { Cold }
