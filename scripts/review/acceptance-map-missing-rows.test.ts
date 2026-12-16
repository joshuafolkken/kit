import { describe, expect, it } from 'vitest'
import { acceptance_map, type Criterion, type MapRows } from './acceptance-map'

// A criterion added to the Issue after the ship body draft was written gets a pending row in the draft,
// which still stops the ship and the merge until it is filled in.

const FIRST = 'The first criterion'
const ADDED = 'A criterion added after the draft'
const HINT = '<!-- format hint -->'
const ISSUE = ['## 受け入れ条件', '', `- [ ] ${FIRST}`, `- [ ] ${ADDED}`].join('\n')

function id(text: string): string {
	return acceptance_map.criterion_id(text)
}

const FIRST_ROW = `- \`${id(FIRST)}\` ${FIRST} — 満たした: a test`
const ADDED_ROW = `- \`${id(ADDED)}\` ${ADDED} — 未記入`
const DRAFT = [acceptance_map.MAP_HEADING, '', FIRST_ROW, '', HINT, '', '## 実機証跡', ''].join(
	'\n',
)

function missing(criteria: ReadonlyArray<Criterion>, rows: MapRows): ReadonlyArray<string> {
	return acceptance_map.compare(criteria, rows).missing.map((criterion) => criterion.id)
}

function missing_at_ship(body: string): ReadonlyArray<string> {
	return missing(acceptance_map.criteria_of(ISSUE), acceptance_map.rows_of(body))
}

describe('acceptance_map.with_missing_rows', () => {
	it('adds a pending row after the last row, above the format hints', () => {
		const filled = acceptance_map.with_missing_rows(DRAFT, ISSUE)

		expect(filled).toBe(
			[acceptance_map.MAP_HEADING, '', FIRST_ROW, ADDED_ROW, '', HINT, '', '## 実機証跡', ''].join(
				'\n',
			),
		)
	})

	it('builds the row as the skeleton does', () => {
		const skeleton = acceptance_map.skeleton(ISSUE) ?? ''

		expect(skeleton.split('\n')).toContain(ADDED_ROW)
	})

	it('leaves the added criterion blocking the ship until its row is filled in', () => {
		const filled = acceptance_map.with_missing_rows(DRAFT, ISSUE)
		const criteria = acceptance_map.criteria_of(ISSUE)

		expect(missing(criteria, acceptance_map.with_pending(filled))).toEqual([])
		expect(missing_at_ship(filled)).toEqual([id(ADDED)])
	})

	it('returns a body with every criterion rowed unchanged', () => {
		const full = acceptance_map.with_missing_rows(DRAFT, ISSUE)

		expect(acceptance_map.with_missing_rows(full, ISSUE)).toBe(full)
	})

	it('puts a section above a body with no map', () => {
		const filled = acceptance_map.with_missing_rows('## 実機証跡\n', ISSUE)

		expect(filled.startsWith(`${acceptance_map.MAP_HEADING}\n\n`)).toBe(true)
		expect(filled).toContain(ADDED_ROW)
		expect(filled.endsWith('## 実機証跡\n')).toBe(true)
	})
})
