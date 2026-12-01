import { figure_format } from '#scripts/lib/figure-format'
import { describe, expect, it } from 'vitest'
import { lane_paused_text } from './lane-paused-text'

// The one wording every reader names a paused lane in, its moment in the reader's own local time.

const SINCE_MS = Date.parse('2026-10-08T01:28:00.000Z')

describe('lane_paused_text.paused_text', () => {
	it('names the minute the lane paused and what paused it', () => {
		expect(lane_paused_text.paused_text(SINCE_MS, 'lane:pause')).toBe(
			`paused since ${figure_format.minute_of(SINCE_MS)} by lane:pause`,
		)
	})

	it('writes the minute as a clock reads it', () => {
		expect(lane_paused_text.paused_text(SINCE_MS, 'x')).toMatch(/^paused since \d{2}:\d{2} by x$/u)
	})
})
