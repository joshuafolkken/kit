import { readdirSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
import { thread_entry } from '#scripts/run/thread-entry'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { run_board_sound_prepare_thread } from './run-board-sound-prepare-thread'
import { run_board_theme_defs } from './run-board-theme-defs'

// The preparer on a real thread over a scratch store: a sweep of an empty store renders every theme's
// first showing and is closed once idle; a sweep of the full store renders nothing on any theme, and
// the thread ends as it is closed — no thread left running.

const create_directory = temporary_directory()
const { THEMES } = run_board_theme_defs
// The thread starts tsx and renders every theme, rk800 the longest, on a loaded machine too.
const SWEEP_MS = 120_000

interface Swept {
	renders: Map<string, number>
	exit_code: number
}

// One sweep of the store under `config`, the thread closed as it says it is idle.
async function swept(config: string): Promise<Swept> {
	const launch = thread_entry.launch_of(run_board_sound_prepare_thread.WORKER_SCRIPT, false, [])
	const worker = new Worker(launch.url, {
		execArgv: launch.exec_argv,
		workerData: { first: ['rk800'] },
		env: { ...process.env, CLAUDE_CONFIG_DIR: config },
	})
	const renders = new Map<string, number>()

	worker.on('message', (value: Record<string, unknown>) => {
		if (value['event'] === 'done') renders.set(String(value['theme']), Number(value['renders']))
		if ('idle' in value) worker.postMessage({ close: true })
	})

	const exit_code = await new Promise<number>((resolve, reject) => {
		worker.on('exit', resolve)
		worker.on('error', reject)
	})

	return { renders, exit_code }
}

function total(renders: Map<string, number>): number {
	let sum = 0

	for (const count of renders.values()) sum += count

	return sum
}

describe('the sound preparer thread', () => {
	it(
		'fills an empty store, then sweeps the full one with no render, ending as it is closed',
		async () => {
			const config = create_directory('josh-preparer-')
			const empty = await swept(config)
			const files = readdirSync(`${config}/josh/sounds`).length
			const full = await swept(config)

			expect(empty.renders.size).toBe(THEMES.length)
			expect(total(empty.renders)).toBeGreaterThan(0)
			expect(full.renders.size).toBe(THEMES.length)
			expect(total(full.renders)).toBe(0)
			expect(readdirSync(`${config}/josh/sounds`)).toHaveLength(files)
			expect([empty.exit_code, full.exit_code]).toStrictEqual([0, 0])
		},
		SWEEP_MS,
	)
})
