import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { run_board_frame_pace } from '#scripts/run/board/run-board-frame-pace'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { describe, expect, it } from 'vitest'
import { board_smooth_record } from './board-smooth-record'

// `josh board:smooth-check`'s figures and saved runs: frames, bytes and close frames counted, the hash
// moved by a write's time or bytes, and a saved run read back as written.

const { figures_of, read_saved, verdict, write_saved } = board_smooth_record
const { MIN_FRAME_MS, least_frame_ms, set_max_fps } = run_board_frame_pace
const { CLOCK_GRAIN_MS } = run_board_theme_host_state
// A ceiling whose frame time has a fraction (8.333… ms).
const FRACTION_FPS = 120
const WRITES = [
	{ at_ms: 0, raw: 'ab' },
	{ at_ms: MIN_FRAME_MS - 1, raw: 'é' },
	{ at_ms: MIN_FRAME_MS * 2, raw: 'c' },
]
const SECONDS = 3
const KEY = 'wopr opening'
const OFF_HASH = 'aa'
const SAVED = { seconds: SECONDS, runs: { [KEY]: { off: OFF_HASH, on: 'bb' } } }

describe('board_smooth_record.figures_of', () => {
	it('counts the frames, their bytes and the frames closer than the frame time', () => {
		const figures = figures_of(WRITES)

		expect(figures).toMatchObject({ frames: 3, bytes: 5, close: 1 })
	})

	it('reads the ceiling in force and counts no gap within the clock grain of its frame time', () => {
		set_max_fps(FRACTION_FPS)

		try {
			const frame_ms = least_frame_ms()
			const writes = [
				{ at_ms: 0, raw: 'a' },
				{ at_ms: frame_ms - CLOCK_GRAIN_MS / 2, raw: 'b' },
				{ at_ms: frame_ms * 2 - CLOCK_GRAIN_MS * 2, raw: 'c' },
			]

			expect(figures_of(writes).close).toBe(1)
		} finally {
			set_max_fps()
		}
	})

	it('hashes every write with its time', () => {
		const moved = WRITES.map((write, index) => (index === 1 ? { ...write, at_ms: 1 } : write))

		expect(figures_of(WRITES).hash).toBe(figures_of([...WRITES]).hash)
		expect(figures_of(moved).hash).not.toBe(figures_of(WRITES).hash)
	})
})

describe('board_smooth_record.verdict', () => {
	it('says SAME, DIFF or NEW against the saved hash', () => {
		expect(verdict(SAVED, KEY, 'off', OFF_HASH)).toBe('SAME')
		expect(verdict(SAVED, KEY, 'on', OFF_HASH)).toBe('DIFF')
		expect(verdict(SAVED, 'trace opening', 'off', OFF_HASH)).toBe('NEW')
	})
})

describe('board_smooth_record.read_saved', () => {
	it('reads back a saved run and refuses a file that holds none', async () => {
		const directory = await mkdtemp(path.join(tmpdir(), 'board-smooth-'))
		const saved = path.join(directory, 'saved.json')
		const other = path.join(directory, 'other.json')

		try {
			await write_saved(saved, SAVED)
			await writeFile(other, '{"runs":{}}')

			expect(await read_saved(saved)).toStrictEqual(SAVED)
			expect(await read_saved(other)).toBeUndefined()
		} finally {
			await rm(directory, { recursive: true, force: true })
		}
	})
})
