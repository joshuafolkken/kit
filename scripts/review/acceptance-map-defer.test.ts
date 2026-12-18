import { describe, expect, it } from 'vitest'
import { acceptance_map } from './acceptance-map'
import { acceptance_map_defer } from './acceptance-map-defer'

// joshuafolkken/kit#9146: which criteria the Issue leaves unaccounted for, and what the refusal says.

const OPEN_MET_LINE = '- [ ] Open met'
const BODY = [
	'## 受け入れ条件',
	'- [x] Ticked',
	OPEN_MET_LINE,
	'- [ ] Open moved',
	'- [ ] Marked → #9104',
	'- [ ] Open pending',
].join('\n')
const CRITERIA = acceptance_map.criteria_of(BODY)
const [, OPEN_MET, OPEN_MOVED, MARKED, OPEN_PENDING] = CRITERIA
const SETTLED_ROWS = [
	acceptance_map.MAP_HEADING,
	`- \`${OPEN_MET?.id ?? ''}\` Open met — 満たした: a test`,
	`- \`${OPEN_MOVED?.id ?? ''}\` 見送り: #9104 split off`,
]
const ROWS = acceptance_map.rows_of(SETTLED_ROWS.join('\n'))
// The draft before the gate: one more row still pending.
const DRAFT_ROWS = acceptance_map.with_pending(
	[...SETTLED_ROWS, `- \`${OPEN_PENDING?.id ?? ''}\` Open pending — 未記入`].join('\n'),
)

describe('acceptance_map_defer.open_criteria', () => {
	it('at the merge names every open criterion (ac-ddfdb837)', () => {
		expect(acceptance_map_defer.open_criteria(CRITERIA, ROWS, false)).toEqual([
			OPEN_MET,
			OPEN_MOVED,
			OPEN_PENDING,
		])
	})

	it('before the gate names those with a met or deferral row, not a pending one (ac-9de7c007)', () => {
		expect(acceptance_map_defer.open_criteria(CRITERIA, DRAFT_ROWS, true)).toEqual([
			OPEN_MET,
			OPEN_MOVED,
		])
	})
})

describe('acceptance_map_defer.met_open', () => {
	it('names only the open criteria a met row claims, never a deferral or a pending one', () => {
		expect(acceptance_map_defer.met_open(CRITERIA, DRAFT_ROWS)).toEqual([OPEN_MET?.id])
	})

	it('names nothing once the met criterion is ticked', () => {
		const ticked = acceptance_map.criteria_of(BODY.replace(OPEN_MET_LINE, '- [x] Open met'))

		expect(acceptance_map_defer.met_open(ticked, DRAFT_ROWS)).toEqual([])
	})
})

describe('acceptance_map_defer — marks and their targets', () => {
	it('lists the marked criteria', () => {
		expect(acceptance_map_defer.marked(CRITERIA)).toEqual([MARKED])
		expect(MARKED?.deferred_to).toBe('#9104')
	})

	it.each([
		[`引き継ぎ: #9103 \`${MARKED?.id ?? ''}\``, true],
		['## 受け入れ条件\n- [ ] Rewritten', false],
		[undefined, false],
	])('carries(%s) is %s (ac-6d0affff)', (target, expected) => {
		expect(acceptance_map_defer.carries(target, MARKED?.id ?? '')).toBe(expected)
	})

	it('writes a reference line naming the source and the identifier', () => {
		expect(acceptance_map_defer.reference_line('9103', 'ac-1', 'split off')).toBe(
			// The target's body is rendered by GitHub, so the source stays a plain `#N`.
			'引き継ぎ: #9103 `ac-1` split off',
		)
	})
})

describe('acceptance_map_defer.resolution_lines', () => {
	it('is clear and silent with nothing open or dropped', () => {
		const resolution = { open: [], dropped: [] }

		expect(acceptance_map_defer.is_clear(resolution)).toBe(true)
		expect(acceptance_map_defer.resolution_lines('9103', resolution)).toEqual([])
	})

	it('names the open and the dropped criteria with the commands that settle them', () => {
		const resolution = {
			open: CRITERIA.slice(2, 3),
			dropped: acceptance_map_defer.marked(CRITERIA),
		}
		const text = acceptance_map_defer.resolution_lines('9103', resolution).join('\n')

		expect(acceptance_map_defer.is_clear(resolution)).toBe(false)
		expect(text).toContain(`\`${OPEN_MOVED?.id ?? ''}\` Open moved`)
		expect(text).toContain(`\`${MARKED?.id ?? ''}\` → #9104`)
		expect(text).toContain('pnpm josh issue:defer 9103')
	})
})
