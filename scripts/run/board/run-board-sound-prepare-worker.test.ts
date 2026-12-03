import { mkdirSync, readdirSync, readFileSync, watch } from 'node:fs'
import path from 'node:path'
import { Worker } from 'node:worker_threads'
import { thread_entry } from '#scripts/run/thread-entry'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { run_board_sound_name } from './run-board-sound-name'
import { run_board_sound_prepare_thread } from './run-board-sound-prepare-thread'
import { run_board_sound_wav } from './run-board-sound-wav'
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

const PREFIX = 'josh-preparer-'

// The preparer's thread started on the store under `config`, rk800 first.
function started(config: string): Worker {
	const launch = thread_entry.launch_of(run_board_sound_prepare_thread.WORKER_SCRIPT, false, [])

	return new Worker(launch.url, {
		execArgv: launch.exec_argv,
		workerData: { first: ['rk800'], digest: run_board_sound_wav.digest() },
		env: { ...process.env, CLAUDE_CONFIG_DIR: config },
	})
}

// One sweep of the store under `config`, the thread closed as it says it is idle.
async function swept(config: string): Promise<Swept> {
	const worker = started(config)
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

const RIFF_SIZE_OFFSET = 4
const RIFF_HEAD_BYTES = 8
const F64_BYTES = 8

// Whether a stored entry is whole: a WAV as long as its RIFF size says, a sample entry whole samples.
function is_whole(file: string): boolean {
	const bytes = readFileSync(file)

	if (file.endsWith('.wav')) {
		return bytes.readUInt32LE(RIFF_SIZE_OFFSET) + RIFF_HEAD_BYTES === bytes.length
	}

	return bytes.length > 0 && bytes.length % F64_BYTES === 0
}

// The thread started on the store in `sounds` and terminated as its first entry lands there, in the
// middle of its first production; each production's moves it told.
async function interrupted(config: string, sounds: string): Promise<Array<string>> {
	mkdirSync(sounds, { recursive: true })
	const worker = started(config)
	const moves: Array<string> = []
	const watcher = watch(sounds, (_kind, name) => {
		if (name !== null && run_board_sound_name.is_cache_file(name)) void worker.terminate()
	})

	worker.on('message', (value: Record<string, unknown>) => {
		if ('event' in value) moves.push(`${String(value['theme'])}:${String(value['event'])}`)
	})
	await new Promise((resolve) => worker.on('exit', resolve))
	watcher.close()

	return moves
}

describe('the sound preparer thread ended mid-production', () => {
	it(
		'leaves no partial entry under a cache name',
		async () => {
			const config = create_directory(PREFIX)
			const sounds = path.join(config, 'josh', 'sounds')
			const moves = await interrupted(config, sounds)
			const entries = readdirSync(sounds).filter((name) => run_board_sound_name.is_cache_file(name))

			expect(moves).toStrictEqual(['rk800:start'])
			expect(entries).not.toHaveLength(0)
			expect(entries.filter((name) => !is_whole(path.join(sounds, name)))).toStrictEqual([])
		},
		SWEEP_MS,
	)
})

describe('the sound preparer thread', () => {
	it(
		'fills an empty store, then sweeps the full one with no render, ending as it is closed',
		async () => {
			const config = create_directory(PREFIX)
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
