import { describe, expect, it } from 'vitest'
import { delivered_rules } from './delivered-rules'
import { rule_list } from './rule-list'
import { stop_rule_rows, type StopRule } from './stop-rule-rows'

// joshuafolkken/kit#3399: the delivered-rule list is rendered from `delivered-rules.ts`, so a row added
// there reaches the list without a document edit. joshuafolkken/kit#4184: each row carries its own
// description, so the type rules out a row without one; these pin that every field is filled.

const ROWS: ReadonlyArray<StopRule> = [...delivered_rules.MEASURED_RULES, ...stop_rule_rows.ROWS]
const BRIEF_ARROW = ' → '
const BRIEF_LIMIT = 120

describe('rule_list.render — every row is listed', () => {
	const rendered = rule_list.render()

	it.each(ROWS.map((rule) => rule.id))('lists %s', (id) => {
		expect(rendered).toContain(`\`${id}\``)
	})

	it('prints each row’s brief as what to do instead', () => {
		for (const rule of ROWS) expect(rendered).toContain(`  - instead: ${rule.about.brief}`)
	})

	it('prints why each row is not automated, with none missing', () => {
		expect(rendered).toContain('  - not automated: ')
		expect(rendered).not.toContain(rule_list.MISSING_WHY)
	})

	it('names only the two hook commands as entry points', () => {
		const entries = new Set(rendered.match(/(?<=fires: `pnpm josh )[\w:]+/gu))

		expect(entries).toEqual(new Set(['pretool:guard', 'stop:guard']))
	})
})

// The id `session-start-rules.ts` sends a session to `pnpm josh rule:list <id>` for.
const NAMED_ID = 'implementation-cut'

describe('rule_list.render — the named rows only', () => {
	it('prints only the block of each id it is given', () => {
		const rendered = rule_list.render([NAMED_ID])

		expect(rendered).toContain(`(\`${NAMED_ID}\`,`)
		expect(rendered).not.toContain('(`direct-vitest-run`,')
	})
})

describe('rule_list.unknown_error — an id no row carries', () => {
	it('names the unknown id', () => {
		expect(rule_list.unknown_error([NAMED_ID, 'no-such-rule'])).toContain('no rule no-such-rule')
	})

	it('passes ids every row knows', () => {
		expect(rule_list.unknown_error([NAMED_ID])).toBeUndefined()
	})
})

describe('the rule table — one filled row per id', () => {
	it.each(ROWS.map((rule) => [rule.id, rule] as const))('%s fills every field', (_id, rule) => {
		const { title, topic, fires, quiet } = rule.about

		for (const field of [title, topic, fires, quiet]) expect(field.trim()).not.toBe('')
	})

	// #9866: a role's rule file renders the brief, one "trigger → what to do instead" line per rule.
	it.each(ROWS.map((rule) => [rule.id, rule.about.brief] as const))(
		'%s has a brief of one trigger → route line',
		(_id, brief) => {
			expect(brief).toContain(BRIEF_ARROW)
			expect(brief).not.toContain('\n')
			expect(brief.length).toBeLessThanOrEqual(BRIEF_LIMIT)
		},
	)

	it('has no duplicate id', () => {
		const ids = ROWS.map((rule) => rule.id)

		expect(new Set(ids).size).toBe(ids.length)
	})
})
