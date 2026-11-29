import { lane_average } from '#scripts/lane/lane-average'

// What a child's finish reads from lane totals already measured (`run-board-lane-totals.ts` measures
// them off the ledger), so a board drawn where it is watched (joshuafolkken/kit#9182) estimates without
// the ledger.

type LaneTotals = ReadonlyArray<number>
type Band = 'small' | 'medium' | 'large'

interface LaneBands {
	totals: ReadonlyMap<Band, LaneTotals>
	// Each issue's band, from the latest declared size the ledger carries for it.
	of_issue: ReadonlyMap<number, Band>
}

// The fewest lanes a band's median stands on, as joshuafolkken/kit#8947 judged a band.
const MIN_BAND_LANES = 5
const NO_BANDS: LaneBands = { totals: new Map(), of_issue: new Map() }

// The totals `issue`'s finish reads: its band's, or the whole totals where it has no band or its band
// too few lanes. The one place a row's band narrows the totals.
function totals_for(totals: LaneTotals, bands: LaneBands | undefined, issue: number): LaneTotals {
	const { of_issue, totals: banded } = bands ?? NO_BANDS
	const band = of_issue.get(issue)
	const narrowed = band === undefined ? undefined : banded.get(band)

	return narrowed !== undefined && narrowed.length >= MIN_BAND_LANES ? narrowed : totals
}

// One waiting child's time: the median total, `undefined` with none measured.
function waiting_ms(totals: LaneTotals): number | undefined {
	return lane_average.median(totals)
}

// What a child `elapsed_ms` into its lane has left: the median of what the lanes that ran longer took
// beyond it. `undefined` where every measured lane ended sooner.
function running_left_ms(totals: LaneTotals, elapsed_ms: number): number | undefined {
	const longer = totals.filter((total) => total > elapsed_ms)

	return lane_average.median(longer.map((total) => total - elapsed_ms))
}

const run_board_lane_finish = { MIN_BAND_LANES, NO_BANDS, running_left_ms, totals_for, waiting_ms }

export { run_board_lane_finish }
export type { Band, LaneBands, LaneTotals }
