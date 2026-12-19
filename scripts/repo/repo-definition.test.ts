import { describe, expect, it } from 'vitest'
import { repo_definition } from './repo-definition'

const ALERTS = 'vulnerability-alerts'
const SECURITY_FIXES = 'automated-security-fixes'
const STATUS_CHECKS_RULE = 'required_status_checks'

function toggle_keys(): Array<string> {
	return repo_definition.TOGGLES.map((definition) => definition.key)
}

function main_rule_types(checks: ReadonlyArray<string>): Array<string> {
	const [main] = repo_definition.ruleset_definitions(checks)

	return main?.body.rules.map((rule) => rule.type) ?? []
}

describe('repo_definition.TOGGLES', () => {
	it('writes vulnerability alerts before automated security fixes', () => {
		const keys = toggle_keys()

		expect(keys.indexOf(ALERTS)).toBeGreaterThanOrEqual(0)
		expect(keys.indexOf(ALERTS)).toBeLessThan(keys.indexOf(SECURITY_FIXES))
	})

	it('reads vulnerability alerts by status alone, with no enabled field', () => {
		const alerts = repo_definition.TOGGLES.find((definition) => definition.key === ALERTS)

		expect(alerts?.field).toBeUndefined()
	})
})

describe('repo_definition.ruleset_definitions', () => {
	it('defines the main, release-tags and production rulesets in that order', () => {
		const names = repo_definition.ruleset_definitions([]).map((definition) => definition.body.name)

		expect(names).toStrictEqual(['main', 'release-tags', 'production'])
	})

	it('adds the required-checks rule to main only when there are checks', () => {
		expect(main_rule_types([])).not.toContain(STATUS_CHECKS_RULE)
		expect(main_rule_types(['Checks'])).toContain(STATUS_CHECKS_RULE)
	})
})
