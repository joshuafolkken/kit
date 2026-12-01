import { copyFileSync, writeFileSync } from 'node:fs'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { wip_verdict_record, type VerdictRecord } from './wip-verdict-record'

const SHA_LENGTH = 40
const TREE = 'a'.repeat(SHA_LENGTH)
const OTHER_TREE = 'b'.repeat(SHA_LENGTH)
const HERE = { tree: TREE, inputs: 'inputs', branch: 'wip/board-web' }
const RECORD: VerdictRecord = {
	...HERE,
	gate: { taken_at: '2026-11-30T00:00:00.000Z', checks: ['lint'] },
	review: { rounds: 2, findings: [] },
	created_at: '2026-11-30T00:01:00.000Z',
}

const create_directory = temporary_directory()

function recorded(): string {
	const common = create_directory('wip-verdict-')

	wip_verdict_record.write(RECORD, common)

	return common
}

function target_of(tree: string, common: string): string {
	return wip_verdict_record.path_of(tree, common) ?? ''
}

describe('wip_verdict_record — a tree without its own record', () => {
	const here = { ...HERE, tree: OTHER_TREE }

	it('misses when no record exists for the tree', () => {
		expect(wip_verdict_record.read(here, recorded())).toStrictEqual({
			miss: 'no record for tree bbbbbbbbbbbb',
		})
	})

	it('misses when a record is copied to the name of another tree', () => {
		const common = recorded()

		copyFileSync(target_of(TREE, common), target_of(OTHER_TREE, common))

		expect(wip_verdict_record.read(here, common)).toStrictEqual({
			miss: 'the record is for tree aaaaaaaaaaaa, this tree is bbbbbbbbbbbb',
		})
	})
})

describe('wip_verdict_record — a tree with a record', () => {
	it('reads back the record of the same tree, inputs and branch', () => {
		expect(wip_verdict_record.read(HERE, recorded())).toStrictEqual({ record: RECORD })
	})

	it.each([
		['another branch', { branch: 'wip/other' }, 'the record is for wip/board-web, not wip/other'],
		['other inputs', { inputs: 'moved' }, 'a checked tool or environment variable changed'],
	])('misses on %s', (_label, moved, miss) => {
		expect(wip_verdict_record.read({ ...HERE, ...moved }, recorded())).toStrictEqual({ miss })
	})

	it.each(['{ broken', '{}', JSON.stringify({ ...RECORD, review: undefined })])(
		'misses on the unreadable record %s',
		(text) => {
			const common = recorded()

			writeFileSync(target_of(TREE, common), text)

			expect(wip_verdict_record.read(HERE, common)).toStrictEqual({
				miss: 'the record for tree aaaaaaaaaaaa is unreadable',
			})
		},
	)
})
