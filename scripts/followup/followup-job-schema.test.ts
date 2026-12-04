import { describe, expect, it } from 'vitest'
import { followup_job_schema } from './followup-job-schema'

// REST answers `null` for a step that never finished.
const JOB: unknown = JSON.parse(
	'{"id":1,"name":"test","run_id":2,"steps":[{"name":"Run","conclusion":null}]}',
)
const JOB_WITHOUT_RUN_ID = { id: 1, name: 'test', steps: [] }

describe('followup_job_schema.failed_conclusions', () => {
	it.each(['failure', 'cancelled', 'timed_out'])('holds %s', (conclusion) => {
		expect(followup_job_schema.failed_conclusions.has(conclusion)).toBe(true)
	})

	it('leaves out success', () => {
		expect(followup_job_schema.failed_conclusions.has('success')).toBe(false)
	})
})

describe('followup_job_schema.job', () => {
	it('parses a step whose conclusion is null', () => {
		expect(followup_job_schema.job.parse(JOB).steps[0]?.conclusion).toBeNull()
	})

	it('refuses a job without run_id', () => {
		expect(followup_job_schema.job.safeParse(JOB_WITHOUT_RUN_ID).success).toBe(false)
	})
})

describe('followup_job_schema.failed_check', () => {
	const check = { id: 3, conclusion: 'failure' }

	it('accepts a github-actions check', () => {
		const parsed = followup_job_schema.failed_check.safeParse({
			...check,
			app: { slug: 'github-actions' },
		})

		expect(parsed.success).toBe(true)
	})

	it('refuses a check of another app', () => {
		const parsed = followup_job_schema.failed_check.safeParse({
			...check,
			app: { slug: 'sonarcloud' },
		})

		expect(parsed.success).toBe(false)
	})
})
