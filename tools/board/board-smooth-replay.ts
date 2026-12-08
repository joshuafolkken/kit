import type { Cells } from '#scripts/run/board/run-board-cells'
import { run_board_motion_fixture, type Scene } from '#scripts/run/board/run-board-motion-fixture'
import { run_board_theme_registry } from '#scripts/run/board/theme/run-board-theme-registry'
import type { ThemeValue } from '#scripts/run/board/theme/run-board-theme-run'
import {
	run_board_theme_stress_fixture,
	type StressBoard,
} from '#scripts/run/board/theme/run-board-theme-stress-fixture'

// `josh board:smooth-check`'s replay: a theme in a scene on the live 200×50 stress board, through the
// real frame loop on a virtual clock (`run_board_motion_fixture.spun_writes`) on a terminal taking no
// time, smoothness on or off; every write and when, counted from the scene's start.

const { START_MS, copy_of, spun_writes } = run_board_motion_fixture
const LIVE = { columns: 200, rows: 50 }

// What is replayed: a theme (none: ''), in a scene, for whole seconds, smoothness on or off.
interface SmoothReplay {
	value: ThemeValue
	scene: Scene
	seconds: number
	is_smooth: boolean
}

// A write the board made: its bytes and when, in ms from the scene's start.
interface Write {
	at_ms: number
	raw: string
}

// What a replay wrote over its base: the board the terminal starts from.
interface Replayed {
	base: Cells
	writes: Array<Write>
}

function live_board(): StressBoard {
	const { MATRIX } = run_board_theme_stress_fixture
	const board = MATRIX.find(({ columns, rows }) => columns === LIVE.columns && rows === LIVE.rows)

	if (board === undefined) throw new Error('no live 200x50 stress board')

	return board
}

async function replay(smooth: SmoothReplay): Promise<Replayed> {
	const spun = await spun_writes({
		...smooth,
		board: live_board(),
		write_ms: 0,
		registry: run_board_theme_registry.factory_of,
	})

	return {
		base: spun.base,
		writes: spun.writes.map(({ at_ms, raw }) => ({ at_ms: at_ms - START_MS, raw })),
	}
}

// The scenes replayed: the opening, the ending, the idle board and the demo's events NOTICE, PROGRESS
// and ROW.
const SCENES: ReadonlyArray<Scene> = ['opening', 'ending', 'idle', 'n', 'p', 'r']

// The names in comma-separated `text` that `known` holds, by name; all of `known` where none is given,
// none where one is unknown — how `board:smooth-check` and `board:bench --smooth` pick themes, scenes
// and boards.
function picked<T>(
	text: string | undefined,
	known: ReadonlyArray<T>,
	name: (item: T) => string,
): Array<T> | undefined {
	if (text === undefined) return [...known]
	const found = text.split(',').map((part) => known.find((item) => name(item) === part))

	return found.every((item) => item !== undefined) ? found : undefined
}

const board_smooth_replay = { SCENES, copy_of, picked, replay }

export { board_smooth_replay }
export type { Replayed, SmoothReplay, Write }
