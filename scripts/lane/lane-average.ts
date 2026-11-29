// The mean and median `lane:stats` reports (`lane-stats.ts`), apart from the ledger reads so a reader
// that only averages figures — `run:board`'s estimate, drawn in a browser too (joshuafolkken/kit#9182) —
// imports no more than the arithmetic.

const HALF = 2

function mean(values: ReadonlyArray<number>): number | undefined {
	if (values.length === 0) return undefined

	return values.reduce((sum, value) => sum + value, 0) / values.length
}

function median(values: ReadonlyArray<number>): number | undefined {
	if (values.length === 0) return undefined

	const sorted = values.toSorted((left, right) => left - right)
	const middle = Math.floor(sorted.length / HALF)

	return sorted.length % HALF === 0 ? mean(sorted.slice(middle - 1, middle + 1)) : sorted[middle]
}

const lane_average = { mean, median }

export { lane_average }
