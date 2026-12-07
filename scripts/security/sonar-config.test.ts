import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SONAR_PROPERTIES_FILE = 'sonar-project.properties'
const SONAR_TEMPLATE_FILE = 'templates/sonar-project.properties'

function load_sonar_properties(file = SONAR_PROPERTIES_FILE): Record<string, string> {
	const content = readFileSync(path.resolve(process.cwd(), file), 'utf8')
	const entries = content
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line.length > 0 && !line.startsWith('#'))
		.map((line): [string, string] => {
			const index = line.indexOf('=')
			const key = line.slice(0, index).trim()
			const value = line.slice(index + 1).trim()

			return [key, value]
		})

	return Object.fromEntries(entries)
}

describe.each([SONAR_PROPERTIES_FILE, SONAR_TEMPLATE_FILE])('%s generated data', (file) => {
	it('excludes non-code .josh data from analysis (ac-f337e461)', () => {
		const properties = load_sonar_properties(file)

		expect(properties['sonar.exclusions']?.split(',')).toContain('.josh/**')
	})
})

describe(SONAR_PROPERTIES_FILE, () => {
	const properties = load_sonar_properties()
	const exclusions = (properties['sonar.exclusions'] ?? '').split(',').map((entry) => entry.trim())

	it('excludes upstream-synced .claude bootstrap scripts from analysis', () => {
		expect(exclusions).toContain('.claude/**')
	})

	it('does not exclude scripts/ core package code from analysis', () => {
		expect(exclusions).not.toContain('scripts/**')
	})

	// joshuafolkken/kit#2903 moved the `scripts-ai/` entry points under `scripts/`, so its own
	// suppressions went with it.
	it('suppresses the S4036 OS-command hotspot on scripts/ alone via issue.ignore', () => {
		const rule_keys = Object.entries(properties)
			.filter(([key]) => key.endsWith('.ruleKey'))
			.map(([, value]) => value)
		const resource_keys = Object.entries(properties)
			.filter(([key]) => key.endsWith('.resourceKey'))
			.map(([, value]) => value)

		expect(rule_keys).toContain('typescript:S4036')
		expect(resource_keys).toContain('scripts/**/*')
		expect(resource_keys).not.toContain('scripts-ai/**/*')
	})
})

// joshuafolkken/kit#9506: the test files are left out of the analysis altogether, not declared as
// tests, so a push to main (which analyzes every file) scans production code only.
describe(`${SONAR_PROPERTIES_FILE} test files`, () => {
	const properties = load_sonar_properties()
	const exclusions = (properties['sonar.exclusions'] ?? '').split(',')
	const cpd_exclusions = (properties['sonar.cpd.exclusions'] ?? '').split(',')
	const test_patterns = ['**/*.test.ts', '**/*.spec.ts', '**/*.e2e.ts']

	it('excludes the test files from the analysis', () => {
		expect(exclusions).toStrictEqual(expect.arrayContaining(test_patterns))
	})

	it('does not declare the test files as tests', () => {
		expect(properties).not.toHaveProperty('sonar.tests')
		expect(properties).not.toHaveProperty('sonar.test.inclusions')
		expect(properties['sonar.sources']).toBe('.')
	})

	it('leaves the test files out of sonar.cpd.exclusions', () => {
		for (const pattern of test_patterns) expect(cpd_exclusions).not.toContain(pattern)
	})
})

// joshuafolkken/kit#5093: neither `sonar.jasmin.internal.*` key switched to a legacy engine —
// `.disabled` left JsSecuritySensorV2 running (#5091), `.js.ts.disabled` turned the taint analysis off.
describe(`${SONAR_PROPERTIES_FILE} taint engine`, () => {
	const properties = load_sonar_properties()

	it('leaves the taint analysis on', () => {
		const jasmin_keys = Object.keys(properties).filter((key) =>
			key.startsWith('sonar.jasmin.internal.'),
		)

		expect(jasmin_keys).toEqual([])
	})

	it('keeps the taint rules analyzed on every file', () => {
		const prefix = 'sonar.issue.ignore.multicriteria'
		const muted_everywhere = (properties[prefix] ?? '')
			.split(',')
			.filter((id) => properties[`${prefix}.${id}.resourceKey`] === '**/*')
			.map((id) => properties[`${prefix}.${id}.ruleKey`] ?? '')

		expect(muted_everywhere.filter((rule) => /^(?:ts|js)security:/u.test(rule))).toEqual([])
	})
})

// joshuafolkken/kit#3047: ESLint's `no-await-in-loop` is the gate for S9382, and SonarJS does not read
// the `eslint-disable-next-line` comments that record each intentional sequential await.
describe.each([SONAR_PROPERTIES_FILE, SONAR_TEMPLATE_FILE])('%s S9382 suppression', (file) => {
	const properties = load_sonar_properties(file)
	const criteria = (properties['sonar.issue.ignore.multicriteria'] ?? '').split(',')

	it.each(['typescript', 'javascript'])('mutes %s:S9382 over every file', (language) => {
		const rule = `${language}:S9382`
		const id = criteria.find(
			(entry) => properties[`sonar.issue.ignore.multicriteria.${entry}.ruleKey`] === rule,
		)

		expect(id).toBeDefined()
		expect(properties[`sonar.issue.ignore.multicriteria.${String(id)}.resourceKey`]).toBe('**/*')
	})
})
