import { describe, expect, it } from 'vitest'
import { review_round_cap } from './review-round-cap'

describe('review_round_cap', () => {
	it('caps the rounds at three, one choice per round', () => {
		expect(review_round_cap.REVIEW_ROUND_CAP).toBe(3)
		expect(review_round_cap.ROUND_CHOICES).toBe('1|2|3')
	})

	it('names the verification rounds as the range after round 1 up to the cap', () => {
		expect(review_round_cap.VERIFICATION_ROUNDS).toBe('2..3')
	})
})
