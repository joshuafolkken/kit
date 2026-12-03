import { describe, expect, it } from 'vitest'
import { lane_withdrawer_text } from './lane-withdrawer-text'
import { lane_yield } from './lane-yield'

const { NAMES, PERSON_MARK, TEXT } = lane_withdrawer_text
const STAYS_OPEN = 'The Issue stays open: this run does not offer it again, the next run does.'

describe('lane_withdrawer_text.NAMES', () => {
	it('names the four that withdraw a lane in order, the yield last', () => {
		expect(NAMES).toStrictEqual([
			'a person',
			'the run:wake supervisor',
			'the run:merge driver',
			lane_yield.YIELD_TEXT.name,
		])
	})
})

describe('lane_withdrawer_text.PERSON_MARK', () => {
	it('is what a person’s withdrawal event carries after its issue', () => {
		expect(PERSON_MARK).toBe(' withdrawn by a person:')
	})
})

describe('lane_withdrawer_text.TEXT', () => {
	it.each(['person', 'supervisor', 'merge'] as const)(
		'leaves the issue open for the next run after a %s withdrawal',
		(withdrawer) => {
			expect(TEXT[withdrawer].stays).toBe(STAYS_OPEN)
		},
	)

	it('keeps a yielded issue in the run, in lane:yield’s own words', () => {
		expect(TEXT.yield).toBe(lane_yield.YIELD_TEXT)
	})

	it.each([
		['person', '`lane:withdraw`'],
		['supervisor', '`run:wake`'],
		['merge', '`run:merge`'],
	] as const)('names what withdrew the %s lane in its cause', (withdrawer, actor) => {
		expect(TEXT[withdrawer].cause).toContain(actor)
	})
})
