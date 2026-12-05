import { z } from 'zod'

const FAILURE_CONCLUSION = 'failure'
const FAILED_CONCLUSIONS = [FAILURE_CONCLUSION, 'cancelled', 'timed_out'] as const
const FAILED_JOB_CONCLUSIONS: ReadonlySet<string> = new Set(FAILED_CONCLUSIONS)
const ACTIONS_APP_SLUG = 'github-actions'

const failed_check = z.looseObject({
	id: z.number(),
	conclusion: z.enum(FAILED_CONCLUSIONS),
	app: z.looseObject({ slug: z.literal(ACTIONS_APP_SLUG) }),
})

const rollup = z.looseObject({ statusCheckRollup: z.array(z.unknown()) })

// REST answers `null` for a step that never finished; a test fixture may leave the field out.
const step = z.looseObject({ name: z.string().optional(), conclusion: z.string().nullish() })

const job = z.looseObject({
	id: z.number(),
	name: z.string(),
	run_id: z.number(),
	run_attempt: z.number().nullish(),
	conclusion: z.string().nullish(),
	steps: z.array(step),
})

// `path` is the workflow file's, relative to the repository root.
const run = z.looseObject({ status: z.string(), path: z.string().optional() })

const jobs_page = z.looseObject({ jobs: z.array(job) })

type Job = z.infer<typeof job>

const followup_job_schema = {
	failure: FAILURE_CONCLUSION,
	failed_conclusions: FAILED_JOB_CONCLUSIONS,
	failed_check,
	rollup,
	job,
	run,
	jobs_page,
}

export { followup_job_schema, type Job }
