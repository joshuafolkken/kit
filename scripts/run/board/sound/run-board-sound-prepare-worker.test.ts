import { mkdirSync, readdirSync, readFileSync, watch } from 'node:fs'
import path from 'node:path'
import { Worker } from 'node:worker_threads'
import type { Theme } from '#scripts/run/board/theme/run-board-theme-defs'
import { thread_entry } from '#scripts/run/thread-entry'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { run_board_sound_name } from './run-board-sound-name'
import { run_board_sound_prepare_thread } from './run-board-sound-prepare-thread'
import { run_board_sound_wav } from './run-board-sound-wav'

// The preparer on a real thread over a scratch store: asked for themes on an empty store it renders
// their first showings — those alone, no sweep — and is closed once idle; asked again on the full store
// it renders nothing, and the thread ends as it is closed — no thread left running.

const create_directory = temporary_directory()
// Asked in this order; the theme asked last goes first, so rk800 is produced first.
const ASKED: ReadonlyArray<Theme> = ['skynet', 'rk800']
const PRODUCED = ASKED.toReversed()
// The thread starts tsx and renders every theme, rk800 the longest, on a loaded machine too.
const SWEEP_MS = 120_000

interface Swept {
	renders: Map<string, number>
	exit_code: number
}

const PREFIX = 'josh-preparer-'

// The preparer's thread started on the store under `config`, asked for each of `ASKED`, rk800 first.
function started(config: string): Worker {
	const launch = thread_entry.launch_of(run_board_sound_prepare_thread.WORKER_SCRIPT, false, [])
	const worker = new Worker(launch.url, {
		execArgv: launch.exec_argv,
		workerData: { digest: run_board_sound_wav.digest() },
		env: { ...process.env, CLAUDE_CONFIG_DIR: config },
	})

	for (const theme of ASKED) worker.postMessage({ id: theme, theme })

	return worker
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

// The thread started on the store in `sounds` and terminated as an entry lands there once its first
// production has started — in the middle of it; each production's moves it told. The cues the thread
// makes before its first job (`run-board-sound-prepare-loop.ts` → `beating`) land earlier, and end
// nothing.
async function interrupted(config: string, sounds: string): Promise<Array<string>> {
	mkdirSync(sounds, { recursive: true })
	const worker = started(config)
	const moves: Array<string> = []
	const watcher = watch(sounds, (_kind, name) => {
		if (name !== null && moves.length > 0 && run_board_sound_name.is_cache_file(name)) {
			void worker.terminate()
		}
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

			expect([...empty.renders.keys()]).toStrictEqual(PRODUCED)
			expect(total(empty.renders)).toBeGreaterThan(0)
			expect([...full.renders.keys()]).toStrictEqual(PRODUCED)
			expect(total(full.renders)).toBe(0)
			expect(readdirSync(`${config}/josh/sounds`)).toHaveLength(files)
			expect([empty.exit_code, full.exit_code]).toStrictEqual([0, 0])
		},
		SWEEP_MS,
	)
})
