import { issue_cite } from '#scripts/issue/issue-cite'
import { split_cap } from '#scripts/split/split-cap'
import { lane_average } from './lane-average'
import type { LedgerEntry, SizeEntry } from './lane-ledger-schema'
import { lane_stats, type StatsWindow } from './lane-stats'
import { lane_table_rows, type TableOptions } from './lane-table-rows'

// Compare actual changes, tests included, with the declaration for merged lanes only. A followup retry
// may record size twice; use the latest measurement before each merge (joshuafolkken/kit#5384). A merge
// recorded `missed` past the split cap counts as a pre-split miss, listed with its declared and actual
// size so the pre-dispatch assessment can be tuned (joshuafolkken/kit#7183). The cap check drops a
// flag recorded before #7579 past the notice bar alone; a measured guide's cap is never below the
// default cap, so it drops no flag recorded past the cap (joshuafolkken/kit#7579).
const COLUMNS = [
	'measured lanes',
	'files actual / declared median',
	'lines actual / declared median',
	'pre-split misses',
]
const MISS_COLUMNS = ['pre-split miss', 'files declared → actual', 'lines declared → actual']
const MISS_ROWS = 10
const DECIMALS = 1
const GROWTH_QUANTILE = 0.75

interface SizeRatios {
	files?: number | undefined
	lines?: number | undefined
}

function sizes_of(entries: ReadonlyArray<LedgerEntry>): Array<SizeEntry> {
	return entries
		.filter((entry): entry is SizeEntry => entry.kind === 'size')
		.toSorted((left, right) => Date.parse(left.at) - Date.parse(right.at))
}

function merged_sizes(entries: ReadonlyArray<LedgerEntry>, window: StatsWindow): Array<SizeEntry> {
	const sizes = sizes_of(entries)

	return lane_stats
		.in_window(entries, window)
		.filter((entry) => entry.kind === 'merge')
		.map((merge) =>
			sizes.findLast(
				(size) => size.issue === merge.issue && Date.parse(size.at) <= Date.parse(merge.at),
			),
		)
		.filter((size): size is SizeEntry => size !== undefined)
}

function ratio_values(sizes: ReadonlyArray<SizeEntry>, axis: 'files' | 'lines'): Array<number> {
	return sizes
		.filter((size) => size.declared[axis] > 0)
		.map((size) => size.actual[axis] / size.declared[axis])
}

function ratio_of(sizes: ReadonlyArray<SizeEntry>, axis: 'files' | 'lines'): number | undefined {
	return lane_stats.median(ratio_values(sizes, axis))
}

// The ratio a declaration is grown by: the 75th percentile, so a tail of overruns lifts it where the
// median the table prints would hide them (joshuafolkken/kit#9499).
function growth_of(sizes: ReadonlyArray<SizeEntry>, axis: 'files' | 'lines'): number | undefined {
	return lane_average.quantile(ratio_values(sizes, axis), GROWTH_QUANTILE)
}

function ratio_cell(sizes: ReadonlyArray<SizeEntry>, axis: 'files' | 'lines'): string {
	const median = ratio_of(sizes, axis)

	return median === undefined ? lane_stats.MISSING : median.toFixed(DECIMALS)
}

// The period's `lines actual / declared median` the table prints; `josh lane:plan` grows by `ratios`.
function lines_ratio(entries: ReadonlyArray<LedgerEntry>, window: StatsWindow): number | undefined {
	return ratio_of(merged_sizes(entries, window), 'lines')
}

function ratios(entries: ReadonlyArray<LedgerEntry>, window: StatsWindow): SizeRatios {
	const sizes = merged_sizes(entries, window)
	const files = growth_of(sizes, 'files')
	const lines = growth_of(sizes, 'lines')

	return { ...(files !== undefined && { files }), ...(lines !== undefined && { lines }) }
}

function header(columns: ReadonlyArray<string>): Array<string> {
	return [lane_stats.to_row(columns), lane_stats.to_row(columns.map(() => '---'))]
}

function change_cell(size: SizeEntry, axis: 'files' | 'lines'): string {
	return `${String(size.declared[axis])} → ${String(size.actual[axis])}`
}

// One row per pre-split miss, at most `MISS_ROWS` unless `options`
// asks for all; none prints no table.
function miss_rows(misses: ReadonlyArray<SizeEntry>, options: TableOptions): Array<string> {
	if (misses.length === 0) return []
	const rows = misses.map((size) =>
		lane_stats.to_row([
			issue_cite.plain_for('terminal', size.issue),
			change_cell(size, 'files'),
			change_cell(size, 'lines'),
		]),
	)

	return ['', ...header(MISS_COLUMNS), ...lane_table_rows.capped(rows, MISS_ROWS, options)]
}

function table(
	entries: ReadonlyArray<LedgerEntry>,
	window: StatsWindow,
	options: TableOptions,
): string {
	const sizes = merged_sizes(entries, window)
	const misses = sizes.filter(
		(size) => size.missed === true && split_cap.is_over(size.actual.files, size.actual.lines),
	)

	return [
		...header(COLUMNS),
		lane_stats.to_row([
			String(sizes.length),
			ratio_cell(sizes, 'files'),
			ratio_cell(sizes, 'lines'),
			String(misses.length),
		]),
		...miss_rows(misses, options),
	].join('\n')
}

const lane_size_stats = { MISS_ROWS, lines_ratio, merged_sizes, ratios, table }

export { lane_size_stats }
export type { SizeRatios }
