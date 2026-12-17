import { readFileSync } from 'node:fs'
import { run_board_theme_display } from '#scripts/run/board/theme/run-board-theme-display'
import { run_board_theme_names } from '#scripts/run/board/theme/run-board-theme-names'
import {
	run_board_theme_host_demo_compare_fixture,
	type DemoSnap,
	type SnapMask,
	type SnapMismatch,
} from './run-board-theme-host-demo-compare-fixture'
import type { ThemeFactory } from './run-board-theme-host-types'

// The confirmed theme demo's frames as a theme port's test checks them (joshuafolkken/kit#8917).
// `__snapshots__/run-board-theme-host-snaps.jsonl.gz` holds, one JSON line `{ key, text }` a frame,
// the demo's DEMO_SNAP text (60 rows) for each theme key 1-5 (magi and nixie took their snaps to their add-ons, skynet's renumbered from 6 to 5): events i, p, r, n at a spread of ticks
// and eight ticks spread over the opening (o) and the ending (x). They were recorded from
// `.josh/tmp/scratch/fixed-v21-theme-demo.mjs` with `DEMO_SNAP="<key>,…" DEMO_SNAP_ROWS=60` and no
// terminal (199 columns, 60 rows); the recording script was
// `.josh/tmp/handoff-halfrun-1795540927344/snaps-record.mjs` (`node <script>` from the root).
// The comparators read no file (`run-board-theme-host-demo-compare-fixture.ts`); this one reads
// kit's snaps and names a built-in theme by its demo key.

const { named } = run_board_theme_display
const compare = run_board_theme_host_demo_compare_fixture

const SNAPS_URL = new URL('__snapshots__/run-board-theme-host-snaps.jsonl.gz', import.meta.url)
const SNAPS = compare.snaps_of(readFileSync(SNAPS_URL))

// The demo's snaps of the theme with key `theme_key` (1-5).
function demo_snaps(theme_key: number): Array<DemoSnap> {
	return SNAPS.filter(({ theme }) => theme === theme_key)
}

// `factory` named as the built-in theme of demo key `theme_key` (1-5), the built-in themes in their
// order.
function demo_factory(factory: ThemeFactory, theme_key: number): ThemeFactory {
	return named(factory, run_board_theme_names.BUILT_IN_THEMES[theme_key - 1] ?? '')
}

function snap_mismatches(
	factory: ThemeFactory,
	theme_key: number,
	mask?: SnapMask,
): Array<SnapMismatch> {
	return compare.snap_mismatches(demo_factory(factory, theme_key), demo_snaps(theme_key), mask)
}

// Every stored snap of `theme_key` is the frame the theme draws, character for character.
function expect_demo_snaps(factory: ThemeFactory, theme_key: number, mask?: SnapMask): void {
	compare.expect_demo_snaps(demo_factory(factory, theme_key), demo_snaps(theme_key), mask)
}

const run_board_theme_host_snap_fixture = {
	CHECK_EVENTS: compare.CHECK_EVENTS,
	check_problems: compare.check_problems,
	check_ticks: compare.check_ticks,
	demo_snaps,
	expect_demo_check: compare.expect_demo_check,
	expect_demo_snaps,
	frame_at: compare.frame_at,
	last_of: compare.last_of,
	snap_mismatches,
	theme_of: compare.theme_of,
}

export { run_board_theme_host_snap_fixture }

export {
	type DemoSnap,
	type SnapMask,
	type SnapMismatch,
} from './run-board-theme-host-demo-compare-fixture'
