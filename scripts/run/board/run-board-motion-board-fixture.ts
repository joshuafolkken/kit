import { expect, vi } from 'vitest'
import { run_board_frame_pace } from './run-board-frame-pace'
import { run_board_motion_check_fixture, type MotionRun } from './run-board-motion-check-fixture'
import { run_board_motion_fixture, type Scene } from './run-board-motion-fixture'
import type { ThemeRegistry, ThemeValue } from './theme/run-board-theme-run'
import {
	run_board_theme_stress_fixture,
	type StressBoard,
} from './theme/run-board-theme-stress-fixture'

// joshuafolkken/kit#8936: every theme and no theme, on one stress board, in every scene, replayed
// through the real frame loop on a terminal that takes just under one refresh a write; every frame keeps
// the motion check's rules. Five boards of `MATRIX` each have their own
// `run-board-motion-<columns>x<rows>.test.ts`, so the shards and workers run them side by side: 80x24 (no
// lane, narrow panel), 199x60 (the demo's board), 240x40 (the one wide panel), 130x24 (the one nine-row
// panel) and 115x60 (one lane, tall). 108x30 and 200x50 add no layout trait of their own to the motion
// rules; the stress test still lays out every `MATRIX` board. A theme added to `THEMES` joins every board.

const { MATRIX, THEMES } = run_board_theme_stress_fixture
const { SCENES, motion_run } = run_board_motion_fixture
const { motion_failures } = run_board_motion_check_fixture
// Just under the one refresh the frame loop may hold a frame back by: a millisecond short of the
// board's frame floor, whatever ceiling sets it.
const WRITE_MS = run_board_frame_pace.MIN_FRAME_MS - 1
const TIMEOUT_MS = 60_000
const VALUES: ReadonlyArray<ThemeValue> = [...THEMES, '']

function scenes_of(value: ThemeValue): ReadonlyArray<Scene> {
	return value === '' ? ['idle'] : SCENES
}

// The labels of the runs that wrote one frame or none: a replay the check would pass for having nothing
// to check.
function unwritten(runs: ReadonlyArray<MotionRun>): Array<string> {
	return runs
		.filter(({ frames }) => frames.filter(({ writes }) => writes.length > 0).length <= 1)
		.map(({ label }) => label)
}

// The `MATRIX` board `columns`×`rows`.
function board_of(columns: number, rows: number): StressBoard {
	const board = MATRIX.find((stress) => stress.columns === columns && stress.rows === rows)

	if (board === undefined) throw new Error(`no stress board ${String(columns)}x${String(rows)}`)

	return board
}

// Expects `value` on `board` to write frames in every scene, each keeping every motion rule; its factory
// from `registry`.
async function expect_motion(
	board: StressBoard,
	value: ThemeValue,
	registry: ThemeRegistry,
): Promise<void> {
	vi.stubEnv('FORCE_COLOR', '3')

	try {
		const runs = await Promise.all(
			scenes_of(value).map(
				async (scene) => await motion_run({ value, board, scene, registry }, WRITE_MS),
			),
		)

		expect(unwritten(runs)).toStrictEqual([])
		expect(runs.flatMap((run) => motion_failures(run))).toStrictEqual([])
	} finally {
		vi.unstubAllEnvs()
	}
}

const run_board_motion_board_fixture = { MATRIX, TIMEOUT_MS, VALUES, board_of, expect_motion }

export { run_board_motion_board_fixture }
