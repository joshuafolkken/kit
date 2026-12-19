import { yaml_document } from '#scripts/lib/yaml-document'
import { z } from 'zod'

// The status checks kit's distributed workflows report, keyed by the workflow that reports them —
// the single source `josh repo:apply` and `josh doctor` compare a repository's required status
// checks against. Each name is the job's `name:`, the string a ruleset's
// required check is matched by; `required-checks-logic.test.ts` reads it back off the workflows.
//
// `E2E` belongs here even though `josh followup` deliberately does not wait on it:
// a ruleset counts a skipped job as passing, and the job is skipped when the
// project has no E2E suite, so requiring it never blocks a merge — it only refuses a red one.
interface WorkflowChecks {
	workflow: string
	checks: ReadonlyArray<string>
}

const CI_WORKFLOW = '.github/workflows/ci.yml'
const SONAR_WORKFLOW = '.github/workflows/sonar-qube.yml'
const CLASSIFICATION_WORKFLOW = '.github/workflows/pr-classification.yml'
const REQUIRED_STATUS_CHECKS = 'required_status_checks'

const DISTRIBUTED_CHECKS: ReadonlyArray<WorkflowChecks> = [
	{
		workflow: CI_WORKFLOW,
		checks: ['Checks', 'Detect E2E', 'E2E', 'Secret Scan', 'Security Audit'],
	},
	{ workflow: SONAR_WORKFLOW, checks: ['SonarQube'] },
	{ workflow: CLASSIFICATION_WORKFLOW, checks: ['Release classification'] },
]

const workflow_job_schema = z.looseObject({ name: z.string().optional() })
const workflow_schema = z.looseObject({ jobs: z.record(z.string(), workflow_job_schema) })

// One `gh api` read: the body it answered, or the HTTP status it failed with (`undefined` when
// nothing answered at all).
type ApiRead = { kind: 'body'; stdout: string } | { kind: 'failed'; status: number | undefined }

// One required check as a ruleset carries it; `integration_id` pins it to the app that reports it.
interface RequiredCheck {
	context: string
	integration_id?: number | undefined
}

interface RuleWithParameters {
	type: string
	parameters?: Record<string, unknown> | undefined
}

function parse_yaml_safe(content: string): unknown {
	try {
		return yaml_document.parse_yaml(content)
	} catch {
		return undefined
	}
}

// The job `name:`s a workflow defines — the contexts it reports. A file that does not parse, or has
// no `jobs` mapping, reports nothing.
function workflow_job_names(content: string): Array<string> {
	const parsed = workflow_schema.safeParse(parse_yaml_safe(content))
	if (!parsed.success) return []

	return Object.values(parsed.data.jobs).flatMap((job) => job.name ?? [])
}

// The checks this repository should require: only those a workflow it has actually reports. A file
// of the same name is not enough — a project's own `ci.yml` with a `build` job is never told to
// require `Checks`, which nothing there would ever report.
function expected_checks(read_workflow: (workflow: string) => string | undefined): Array<string> {
	return DISTRIBUTED_CHECKS.flatMap((entry) => {
		const content = read_workflow(entry.workflow)
		if (content === undefined) return []
		const reported = workflow_job_names(content)

		return entry.checks.filter((check) => reported.includes(check))
	})
}

// A ruleset rule's required checks are appended to, never replaced: a check the repository already
// requires stays as read. `josh repo:apply` builds its ruleset body with it.
function with_added_checks<Rule extends RuleWithParameters>(
	rule: Rule,
	added: ReadonlyArray<RequiredCheck>,
): Rule {
	if (rule.type !== REQUIRED_STATUS_CHECKS || rule.parameters === undefined) return rule
	const current: unknown = rule.parameters[REQUIRED_STATUS_CHECKS]
	const checks: ReadonlyArray<unknown> = Array.isArray(current) ? current : []

	return {
		...rule,
		parameters: { ...rule.parameters, required_status_checks: [...checks, ...added] },
	}
}

const required_checks_logic = {
	DISTRIBUTED_CHECKS,
	workflow_job_names,
	expected_checks,
	with_added_checks,
}

export type { ApiRead, RequiredCheck, WorkflowChecks }
export { required_checks_logic }
