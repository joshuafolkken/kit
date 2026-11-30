import { describe, expect, it } from 'vitest'
import { backlog_wait_tag, type WaitCauses } from './backlog-wait-tag'

// A held reason's tag: the present causes joined by `+` in their order, and read back into them.

const NONE: WaitCauses = { chain: [], gate: [], publication: [], lane: [] }

describe('backlog_wait_tag.tag_of', () => {
	it.each([
		[{ ...NONE, chain: [10] }, 'chain'],
		[{ ...NONE, gate: [11] }, 'gate'],
		[{ ...NONE, chain: [10], gate: [11] }, 'chain+gate'],
		[{ ...NONE, gate: [11], lane: [12] }, 'gate+lane'],
		[{ ...NONE, publication: [13], lane: [12] }, 'publication+lane'],
		[NONE, undefined],
	])('tags %j as %s', (causes, tag) => {
		expect(backlog_wait_tag.tag_of(causes)).toBe(tag)
	})
})

describe('backlog_wait_tag.causes_of_tag', () => {
	it.each([
		['lane', ['lane']],
		['chain+gate+lane', ['chain', 'gate', 'lane']],
		['solo', undefined],
		['gate+other', undefined],
	])('reads %s as %j', (tag, causes) => {
		expect(backlog_wait_tag.causes_of_tag(tag)).toStrictEqual(causes)
	})

	it('reads back every tag it spells', () => {
		const causes = { ...NONE, chain: [1], publication: [2] }

		expect(backlog_wait_tag.causes_of_tag(backlog_wait_tag.tag_of(causes) ?? '')).toStrictEqual([
			'chain',
			'publication',
		])
	})
})
