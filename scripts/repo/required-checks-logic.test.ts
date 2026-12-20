import { readFileSync } from 'node:fs'
import { ci_yml_fixture } from '#scripts/ci/ci-yml-fixture'
import { describe, expect, it } from 'vitest'
import { required_checks_logic } from './required-checks-logic'

const CI_WORKFLOW = '.github/workflows/ci.yml'
const SONAR_WORKFLOW = '.github/workflows/sonar-qube.yml'
const CLASSIFICATION_WORKFLOW = '.github/workflows/pr-classification.yml'
const ACTIONS_INTEGRATION_ID = 15_368
const CHECKS = 'Checks'
const E2E = 'E2E'
const SONAR_QUBE = 'SonarQube'
const RELEASE_CLASSIFICATION = 'Release classification'
const REQUIRED_STATUS_CHECKS = 'required_status_checks'

// Where each distributed workflow's text comes from in this package: consumers receive the ci.yml
// template, kit runs its own `.github` copy, and the other two are distributed byte for byte.
const SOURCES_BY_WORKFLOW: Record<string, ReadonlyArray<string>> = {
	[CI_WORKFLOW]: [ci_yml_fixture.TEMPLATE_CI_YML, ci_yml_fixture.RUNTIME_CI_YML],
	[SONAR_WORKFLOW]: [SONAR_WORKFLOW],
	[CLASSIFICATION_WORKFLOW]: [CLASSIFICATION_WORKFLOW],
}

const REQUIRED_RULE = {
	type: REQUIRED_STATUS_CHECKS,
	parameters: {
		strict_required_status_checks_policy: false,
		required_status_checks: [{ context: CHECKS, integration_id: ACTIONS_INTEGRATION_ID }],
	},
}

function job_names(relative_path: string): Array<string> {
	return Object.values(ci_yml_fixture.load_workflow(relative_path).jobs).flatMap(
		(job) => job.name ?? [],
	)
}

function workflow_text(names: ReadonlyArray<string>): string {
	const jobs = names.map((name, index) => `  job_${String(index)}:\n    name: ${name}\n`)

	return `name: CI\njobs:\n${jobs.join('')}  unnamed:\n    runs-on: ubuntu-latest\n`
}

function read_distributed_workflow(workflow: string): string | undefined {
	const [source] = SOURCES_BY_WORKFLOW[workflow] ?? []

	return source === undefined ? undefined : readFileSync(source, 'utf8')
}

function read_without_ci(workflow: string): string | undefined {
	return workflow === CI_WORKFLOW ? undefined : read_distributed_workflow(workflow)
}

describe('DISTRIBUTED_CHECKS', () => {
	// A ruleset matches a required check by the job's `name:`, so a renamed job would silently leave
	// the required check waiting on a context nothing reports.
	it.each(required_checks_logic.DISTRIBUTED_CHECKS.map((entry) => [entry.workflow, entry]))(
		'names jobs that %s actually defines',
		(_workflow, entry) => {
			const sources = SOURCES_BY_WORKFLOW[entry.workflow] ?? []

			for (const source of sources) {
				expect(job_names(source)).toEqual(expect.arrayContaining([...entry.checks]))
			}
		},
	)

	it('covers every workflow the test knows a source for', () => {
		const workflows = required_checks_logic.DISTRIBUTED_CHECKS.map((entry) => entry.workflow)

		expect(workflows).toEqual(Object.keys(SOURCES_BY_WORKFLOW))
	})
})

describe('workflow_job_names', () => {
	it('reads every job name, skipping jobs without one', () => {
		expect(required_checks_logic.workflow_job_names(workflow_text([CHECKS, E2E]))).toEqual([
			CHECKS,
			E2E,
		])
	})

	it.each([['jobs: ['], ['name: CI'], ['']])('reports nothing for %j', (content) => {
		expect(required_checks_logic.workflow_job_names(content)).toEqual([])
	})
})

describe('expected_checks', () => {
	it('expects every distributed check from the distributed workflows themselves', () => {
		expect(required_checks_logic.expected_checks(read_distributed_workflow)).toEqual([
			CHECKS,
			'Detect E2E',
			E2E,
			'Secret Scan',
			'Security Audit',
			SONAR_QUBE,
			RELEASE_CLASSIFICATION,
		])
	})

	it('drops the checks of a workflow the repository does not have', () => {
		expect(required_checks_logic.expected_checks(read_without_ci)).toEqual([
			SONAR_QUBE,
			RELEASE_CLASSIFICATION,
		])
	})

	// A same-named file is not kit's: a project's own ci.yml must not be told to require `Checks`.
	it('expects only the checks a same-named workflow actually reports', () => {
		function read_own_ci(workflow: string): string | undefined {
			return workflow === CI_WORKFLOW ? workflow_text(['build', CHECKS]) : undefined
		}

		expect(required_checks_logic.expected_checks(read_own_ci)).toEqual([CHECKS])
	})
})

describe('with_added_checks', () => {
	it('appends the checks to the required-checks rule and keeps the ones it holds', () => {
		const added = [{ context: E2E, integration_id: ACTIONS_INTEGRATION_ID }]

		expect(required_checks_logic.with_added_checks(REQUIRED_RULE, added)).toEqual({
			...REQUIRED_RULE,
			parameters: {
				...REQUIRED_RULE.parameters,
				required_status_checks: [...REQUIRED_RULE.parameters.required_status_checks, ...added],
			},
		})
	})

	it('leaves every other rule as read', () => {
		const deletion = { type: 'deletion' }

		expect(required_checks_logic.with_added_checks(deletion, [{ context: E2E }])).toBe(deletion)
	})
})
