import { describe, expect, it } from 'vitest'
import { delivered_rules } from './delivered-rules'
import { session_start_rules } from './session-start-rules'

const { FIRST_USE_RULE_IDS, HEADER, render, rows } = session_start_rules

describe('session_start_rules.render — the first-use rules at session start', () => {
	const lines = render().split('\n')

	it('opens with the header, then one line per named rule', () => {
		expect(lines[0]).toBe(HEADER)
		expect(lines).toHaveLength(FIRST_USE_RULE_IDS.length + 1)
	})

	it('finds a measured row for every named id, in the named order', () => {
		expect(rows().map((rule) => rule.id)).toEqual(FIRST_USE_RULE_IDS)
	})

	it.each(FIRST_USE_RULE_IDS.map((id) => [id]))('renders %s from its own about', (id) => {
		const rule = delivered_rules.MEASURED_RULES.find((row) => row.id === id)
		const { title, topic, fires } = rule?.about ?? { title: '', topic: '', fires: '' }

		expect(lines).toContain(`- ${title} (\`${id}\`, ${topic}): ${fires}`)
	})
})
