import { describe, expect, it } from 'vitest'
import { run_board_lane_finish, type Band, type LaneBands } from './run-board-lane-finish'

const { MIN_BAND_LANES, NO_BANDS, running_left_ms, totals_for, waiting_ms } = run_board_lane_finish
const MINUTE = 60_000
const WHOLE = [MINUTE]
const LARGE_ISSUE = 1
const UNSIZED_ISSUE = 2

function bands_with(large: ReadonlyArray<number>): LaneBands {
	return {
		totals: new Map<Band, ReadonlyArray<number>>([['large', large]]),
		of_issue: new Map<number, Band>([[LARGE_ISSUE, 'large']]),
	}
}

describe('run_board_lane_finish.totals_for', () => {
	it('narrows a sized issue to its band’s totals once the band has enough lanes', () => {
		const large = Array.from({ length: MIN_BAND_LANES }, () => 2 * MINUTE)

		expect(totals_for(WHOLE, bands_with(large), LARGE_ISSUE)).toBe(large)
	})

	it('reads the whole totals where the band has fewer lanes than the floor', () => {
		const large = Array.from({ length: MIN_BAND_LANES - 1 }, () => 2 * MINUTE)

		expect(totals_for(WHOLE, bands_with(large), LARGE_ISSUE)).toBe(WHOLE)
	})

	it('reads the whole totals for an issue with no band', () => {
		expect(totals_for(WHOLE, bands_with([]), UNSIZED_ISSUE)).toBe(WHOLE)
	})

	it('reads the whole totals with no bands read', () => {
		expect(totals_for(WHOLE, undefined, LARGE_ISSUE)).toEqual(WHOLE)
		expect(totals_for(WHOLE, NO_BANDS, LARGE_ISSUE)).toEqual(WHOLE)
	})
})

describe('run_board_lane_finish.waiting_ms', () => {
	it('takes the median total', () => {
		expect(waiting_ms([40, 10, 20])).toBe(20)
	})

	it('takes none with no total', () => {
		expect(waiting_ms([])).toBeUndefined()
	})
})

describe('run_board_lane_finish.running_left_ms', () => {
	it('takes the median of what the longer lanes took beyond the time so far', () => {
		// 10 and 30 beyond 20; the 10 lane ended sooner.
		expect(running_left_ms([10, 30, 50], 20)).toBe(20)
	})

	it('takes none where every lane ended sooner', () => {
		expect(running_left_ms([10, 30], 30)).toBeUndefined()
	})
})
