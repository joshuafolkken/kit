import { run_board_cells, type Cells } from '#scripts/run/board/run-board-cells'
import { run_board_cells_diff } from '#scripts/run/board/run-board-cells-diff'
import { run_board_screen } from '#scripts/run/board/run-board-screen'
import { run_board_theme_codec } from '#scripts/run/board/theme/codec/run-board-theme-codec'
import { run_board_theme_flux } from '#scripts/run/board/theme/flux/run-board-theme-flux'
import { run_board_theme_skynet } from '#scripts/run/board/theme/skynet/run-board-theme-skynet'
import { run_board_theme_trace } from '#scripts/run/board/theme/trace/run-board-theme-trace'
import { run_board_theme_wopr } from '#scripts/run/board/theme/wopr/run-board-theme-wopr'
import { describe, expect, it } from 'vitest'
import { run_board_theme_host_final_fixture } from './run-board-theme-host-final-fixture'
import { run_board_theme_host_fixture } from './run-board-theme-host-fixture'
import type { DemoKey } from './run-board-theme-host-sample'
import { run_board_theme_host_snap_fixture } from './run-board-theme-host-snap-fixture'
import type { ThemeFactory, ThemeModule } from './run-board-theme-host-types'

// joshuafolkken/kit#8917: what the five theme ports cost kit's screen on the demo's board (199 columns,
// 60 rows). Every frame of every event, opening and ending fits the style id table with room to spare;
// each theme's whole NOTICE, written frame to frame by kit's diff writer, writes no more than the confirmed
// demo's own light writer did for the same frames, and stays under the Issue's per-frame average.

const { MAX_STYLE, UNSET, cells_of } = run_board_cells
const { diff } = run_board_cells_diff
const { cells_of_frame } = run_board_theme_host_final_fixture
const { HOST } = run_board_theme_host_fixture
const { CHECK_EVENTS, check_ticks, frame_at, last_of, theme_of } = run_board_theme_host_snap_fixture
const SIZE = { rows: HOST.layout.h, columns: HOST.layout.w }
// The style ids every theme's frames use together stay under this share of the id space.
const STYLE_SHARE = 4
const AVERAGE_LIMIT = 60 * 1024
// Every frame of all five themes is built, a few thousand frames each.
const ALL_THEMES_MS = 180_000
const ONE_THEME_MS = 60_000

interface Budget {
	name: string
	factory: ThemeFactory
	// The demo's light writer (`light + band`, its default) over the theme's whole NOTICE, in UTF-16
	// units: `DEMO_MEASURE=1` on `.josh/tmp/scratch/fixed-v21-theme-demo.mjs`, its total summed exactly.
	demo_total: number
}

const BUDGETS: ReadonlyArray<Budget> = [
	{ name: 'wopr', factory: run_board_theme_wopr.theme, demo_total: 2_746_789 },
	{ name: 'trace', factory: run_board_theme_trace.theme, demo_total: 13_281_267 },
	// flux's NOTICE outlasts the demo's: its length follows its measured source sequence, so the total is
	// kit's own write over that NOTICE, measured exactly (the user's decision, 2026-12-07).
	{ name: 'flux', factory: run_board_theme_flux.theme, demo_total: 2_497_324 },
	{ name: 'codec', factory: run_board_theme_codec.theme, demo_total: 3_589_986 },
	{ name: 'skynet', factory: run_board_theme_skynet.theme, demo_total: 5_649_115 },
]

// What one pass over every frame of a theme yields: the style ids its frames use, over every frame of
// every demo event, opening and ending; and the UTF-16 length kit writes for each frame of its NOTICE.
// Both tests read the one pass, so no frame is built twice (joshuafolkken/kit#9979).
interface Scan {
	styles: Set<number>
	writes: Array<number>
}

const scans = new Map<string, Scan>()

function add_styles(styles: Set<number>, cells: Cells): void {
	for (const style of cells.styles) styles.add(style)
}

// The UTF-16 length kit writes for `cells` over `front`, the screen the NOTICE's earlier frames left (one
// that knew nothing before the first): the cells that changed, in one synchronized write, nothing where
// none did.
function write_length(cells: Cells, front: Cells): number {
	const bytes = diff(cells, front)

	return bytes === '' ? 0 : run_board_screen.synced(bytes).length
}

// `event`'s frames into `scan`: each one's style ids, and for the NOTICE's own ticks — the first
// `last_of` of its check ticks, the normal display after them — its write.
function scan_event(theme: ThemeModule, event: DemoKey, scan: Scan, front: Cells): void {
	const notice_ticks = event === 'n' ? last_of(theme, 'n') : 0

	for (const [index, tick] of check_ticks(theme, event).entries()) {
		const cells = cells_of_frame(frame_at(theme, event, tick), SIZE)

		add_styles(scan.styles, cells)
		if (index < notice_ticks) scan.writes.push(write_length(cells, front))
	}
}

function scan_of({ name, factory }: Budget): Scan {
	const known = scans.get(name)

	if (known !== undefined) return known
	const theme = theme_of(factory)
	const scan: Scan = { styles: new Set(), writes: [] }
	const front = cells_of(SIZE, UNSET)

	for (const event of CHECK_EVENTS) scan_event(theme, event, scan, front)
	scans.set(name, scan)

	return scan
}

function sum(values: ReadonlyArray<number>): number {
	return values.reduce((total, value) => total + value, 0)
}

describe('run_board_theme ports on the style id table', () => {
	it(
		'use a quarter of the style ids at most over every frame of all five themes',
		() => {
			const styles = new Set<number>()

			for (const budget of BUDGETS) for (const style of scan_of(budget).styles) styles.add(style)

			expect(styles.size).toBeLessThan(MAX_STYLE / STYLE_SHARE)
		},
		ALL_THEMES_MS,
	)
})

describe('run_board_theme ports written by the diff writer', () => {
	it.each(BUDGETS)(
		'write $name NOTICE in no more than the demo did',
		(budget) => {
			const { writes } = scan_of(budget)
			const { demo_total } = budget

			expect(sum(writes)).toBeLessThanOrEqual(demo_total)
			expect(sum(writes) / writes.length).toBeLessThan(AVERAGE_LIMIT)
		},
		ONE_THEME_MS,
	)
})
