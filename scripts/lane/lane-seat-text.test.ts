import { describe, expect, it } from 'vitest'
import { lane_seat_text } from './lane-seat-text'
import { lane_seed_policy } from './lane-seed'

// A lane answer's seats as words: drawn only where the seats bound the lanes.

const SEATED = 3

describe('lane_seat_text.seat_text', () => {
	it('names the seats taken of the last seat where the seats bound the lanes', () => {
		expect(lane_seat_text.seat_text({ free: 0, bound: 'seats', seated: SEATED })).toBe(
			`seats ${String(SEATED)}/${String(lane_seed_policy.LAST_LANE_SEAT)}`,
		)
	})

	it.each(['limit', 'none'] as const)('says nothing where the %s binds them', (bound) => {
		expect(lane_seat_text.seat_text({ free: 1, bound, seated: SEATED })).toBeUndefined()
	})

	it('says nothing with no answer', () => {
		expect(lane_seat_text.seat_text(undefined)).toBeUndefined()
	})
})
