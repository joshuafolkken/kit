import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { run_board_frame_pace } from '#scripts/run/board/run-board-frame-pace'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type { Write } from './board-smooth-replay'

// `josh board:smooth-check`'s figures for one replay — frames, bytes, frames closer together than the
// frame time, a sha256 of every write and when — and the saved results a later run compares against:
// the smoothness-off hash equal across a change keeps every frame of the tick-stepped board as it was.

const { least_frame_ms } = run_board_frame_pace
const { CLOCK_GRAIN_MS } = run_board_theme_host_state
const ENCODER = new TextEncoder()
const HASH_SHOWN = 16
// A tab, as Prettier formats the repository's JSON, so a saved run committed as a record stays formatted.
const JSON_INDENT = '\t'

// One replay's figures.
interface Figures {
	frames: number
	bytes: number
	close: number
	hash: string
}

// A saved run: its seconds a scene, and per `<theme> <scene>` the off and on hashes.
interface Saved {
	seconds: number
	runs: Record<string, { off: string; on: string }>
}

type Verdict = 'SAME' | 'DIFF' | 'NEW'

// The writes' figures; a write made sooner than the frame time in force after the one before, by more
// than the clock's grain, counts as close — a frame time with a fraction (a ceiling of 60, 120 or 144)
// sums to gaps a float hair short of it, which are frames on the ceiling, not closer.
function figures_of(writes: ReadonlyArray<Write>): Figures {
	const hash = createHash('sha256')
	const least_ms = least_frame_ms() - CLOCK_GRAIN_MS
	const close = writes.filter(
		(write, index) => index > 0 && write.at_ms - (writes[index - 1]?.at_ms ?? 0) < least_ms,
	)

	for (const { at_ms, raw } of writes) hash.update(`${String(at_ms)}\n${raw}\n`)

	return {
		frames: writes.length,
		bytes: writes.reduce((sum, { raw }) => sum + ENCODER.encode(raw).length, 0),
		close: close.length,
		hash: hash.digest('hex').slice(0, HASH_SHOWN),
	}
}

function is_saved(value: unknown): value is Saved {
	if (typeof value !== 'object' || value === null) return false

	return 'seconds' in value && typeof value.seconds === 'number' && 'runs' in value
}

// The run saved in `path`; undefined when it holds none.
async function read_saved(path: string): Promise<Saved | undefined> {
	const parsed: unknown = JSON.parse(await readFile(path, 'utf8'))

	return is_saved(parsed) ? parsed : undefined
}

async function write_saved(path: string, saved: Saved): Promise<void> {
	await writeFile(path, `${JSON.stringify(saved, undefined, JSON_INDENT)}\n`)
}

// `hash` against the one saved for `key` and `mode`: NEW where the saved run has none.
function verdict(saved: Saved, key: string, mode: 'off' | 'on', hash: string): Verdict {
	const was = Object.hasOwn(saved.runs, key) ? saved.runs[key]?.[mode] : undefined

	if (was === undefined) return 'NEW'

	return was === hash ? 'SAME' : 'DIFF'
}

const board_smooth_record = { figures_of, read_saved, verdict, write_saved }

export { board_smooth_record }
export type { Figures, Saved, Verdict }
