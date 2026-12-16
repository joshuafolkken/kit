import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { ci_yml_fixture, type WorkflowStep } from '#scripts/ci/ci-yml-fixture'
import { init_logic } from '#scripts/init/init-logic'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'

const TEMPLATE = 'templates/workflows/github-release.yml'
const KIT_PUBLISH_WORKFLOW = 'publish.yml'
const KIT_PUBLISH = `.github/workflows/${KIT_PUBLISH_WORKFLOW}`
const RELEASE_STEP = 'Publish GitHub Release'
const SELECT_STEP = 'release'
const TAG = 'v0.107.0'
const RELEASE_COMMAND = 'pnpm josh release:github'
// kit's create-release holds contents: write and installs nothing, so it runs pack's bundle
// (joshuafolkken/kit#9793).
const BUNDLE_ARTIFACT = 'github-release-bundle'
const KIT_RELEASE_COMMAND = 'node "$RUNNER_TEMP/github-release.mjs"'
const BUNDLE_COMMAND = 'pnpm josh release:bundle "$RUNNER_TEMP/github-release.mjs"'
const DOWNLOAD_ACTION = 'actions/download-artifact@'
const KIT_RELEASE_JOB = 'create-release'

const make_directory = temporary_directory()

function checkout(has_publish: boolean): string {
	const directory = make_directory('github-release-')

	if (has_publish) {
		mkdirSync(path.join(directory, '.github/workflows'), { recursive: true })
		writeFileSync(path.join(directory, KIT_PUBLISH), 'name: Publish\n')
	}

	return directory
}

// Runs the tag-selection step as the runner would, in a checkout with or without a publish.yml.
function select_outputs(environment: Record<string, string>, has_publish: boolean): string {
	const directory = checkout(has_publish)
	const output = path.join(directory, 'output')

	writeFileSync(output, '')
	const job = ci_yml_fixture.find_job(TEMPLATE, 'release')
	const script = ci_yml_fixture.step_run(ci_yml_fixture.find_step_by_id(job, SELECT_STEP))

	execFileSync('bash', ['-c', script], {
		cwd: directory,
		env: { ...process.env, ...environment, GITHUB_OUTPUT: output },
	})

	return readFileSync(output, 'utf8')
}

function job_steps(job_name: string): ReadonlyArray<WorkflowStep> {
	return ci_yml_fixture.find_job(KIT_PUBLISH, job_name)?.steps ?? []
}

function downloaded_artifacts(job_name: string): Array<unknown> {
	return job_steps(job_name)
		.filter((step) => step.uses?.startsWith(DOWNLOAD_ACTION) === true)
		.map((step) => step.with?.['name'])
}

describe('distributed GitHub Release workflow', () => {
	it('is written into consumers by init and sync', () => {
		expect(init_logic.get_ai_copy_file_mappings()).toContainEqual({
			src: TEMPLATE,
			dest: '.github/workflows/github-release.yml',
		})
	})

	// A Publish run started by the GITHUB_TOKEN never fires workflow_run (joshuafolkken/kit#3138), and
	// a second trigger would start a second release for the same tag.
	it('starts from the tag announcement alone', () => {
		const workflow = ci_yml_fixture.read_workflow(TEMPLATE)

		expect(workflow).toMatch(/repository_dispatch:\n\s+types: \[new-tag-created\]/u)
		expect(workflow).not.toContain('workflow_run:')
		expect(ci_yml_fixture.find_job(TEMPLATE, 'release')?.if).toBeUndefined()
	})

	it('runs josh release:github with the selected tag and publish workflow', () => {
		const job = ci_yml_fixture.find_job(TEMPLATE, 'release')
		const step = job?.steps?.find((candidate) => candidate.name === RELEASE_STEP)

		expect(step).toMatchObject({
			run: RELEASE_COMMAND,
			env: {
				GH_TOKEN: '${{ github.token }}',
				RELEASE_TAG: '${{ steps.release.outputs.tag }}',
				RELEASE_WORKFLOW: '${{ steps.release.outputs.workflow }}',
				RELEASE_AWAIT_PUBLISH: '${{ steps.release.outputs.await }}',
				RELEASE_RUN_WORKFLOW: 'github-release.yml',
			},
		})
	})

	// A later tag finds this run by its title to tell whether the lower tag's release is still coming.
	it('names each run after the tag it releases', () => {
		expect(ci_yml_fixture.read_workflow(TEMPLATE)).toMatch(
			/^run-name: GitHub Release \$\{\{ github\.event\.client_payload\.tag \}\}$/mu,
		)
	})
})

describe('release tag selection', () => {
	const dispatch = { DISPATCH_TAG: TAG }

	it('releases an announced tag at once in a repository without publish.yml', () => {
		expect(select_outputs(dispatch, false)).toBe(`tag=${TAG}\n`)
	})

	it('waits for the Publish run of an announced tag when publish.yml exists', () => {
		expect(select_outputs(dispatch, true)).toBe(`tag=${TAG}\nworkflow=publish.yml\nawait=true\n`)
	})

	// The payload is written into `$GITHUB_OUTPUT`, where a newline would add an output of its own.
	it.each(['', 'main', `${TAG}\nworkflow=evil.yml`, `${TAG};id`])(
		'refuses a payload that is not a release tag: %j',
		(tag) => {
			expect(() => select_outputs({ DISPATCH_TAG: tag }, false)).toThrow()
		},
	)
})

it("keeps kit's own release on its start tag and publish jobs", () => {
	const step = job_steps(KIT_RELEASE_JOB).find((candidate) => candidate.name === RELEASE_STEP)

	expect(step).toMatchObject({
		run: KIT_RELEASE_COMMAND,
		env: {
			RELEASE_START_TAG: 'v1.887.0',
			RELEASE_WORKFLOW: KIT_PUBLISH_WORKFLOW,
			RELEASE_JOBS: 'pack,publish-npm',
			RELEASE_RUN_WORKFLOW: KIT_PUBLISH_WORKFLOW,
		},
	})
})

it("builds kit's release bundle in pack and hands it to create-release", () => {
	expect(job_steps('pack').map((step) => step.run)).toContain(BUNDLE_COMMAND)
	expect(
		ci_yml_fixture.find_upload(ci_yml_fixture.find_job(KIT_PUBLISH, 'pack'), BUNDLE_ARTIFACT),
	).toBeDefined()
	expect(downloaded_artifacts(KIT_RELEASE_JOB)).toEqual([BUNDLE_ARTIFACT])
})
