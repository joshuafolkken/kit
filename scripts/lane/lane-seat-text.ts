import { lane_seed_policy } from './lane-seed'

// A lane answer (`lane-capacity.ts` computes it) and its seats as words, apart from the limit reads so
// a reader that only draws the seats — `run:board`, drawn in a browser too (joshuafolkken/kit#9182) —
// imports no more than the words.

interface LaneAnswer {
	free: number
	bound: 'limit' | 'seats' | 'none'
	seated: number
}

function seat_text(answer: LaneAnswer | undefined): string | undefined {
	if (answer?.bound !== 'seats') return undefined

	return `seats ${String(answer.seated)}/${String(lane_seed_policy.LAST_LANE_SEAT)}`
}

const lane_seat_text = { seat_text }

export { lane_seat_text }
export type { LaneAnswer }
