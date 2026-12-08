import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { gate_static_group } from '#scripts/gate/gate-static-group'
import { lint_shard } from '#scripts/lint/lint-shard'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { ci_yml_fixture, type WorkflowJob, type WorkflowStep } from './ci-yml-fixture'

// joshuafolkken/kit#4449: a main push that reuses a pull request's Checks skips `static-checks`, so
// nothing saved an ESLint cache for it and the next pull request restored one several merges old. The
// pull request's run hands its cache over as an artifact, and `seed-eslint-cache` saves it under the
// push's key. These guards pin the hand-off: the prefix the run uploads is the key it restores with,
// and the seed job runs only on a proven reuse, from that exact run.
const RUNTIME = ci_yml_fixture.RUNTIME_CI_YML
const STATIC_JOB = 'static-checks'
const SEED_JOB = 'seed-eslint-cache'
const REUSE_JOB = 'reuse-pr-checks'
const RESTORE_STEP = 'eslint-cache'
const SHA_SUFFIX = '${{ github.sha }}'
const CACHE_PATH = '.eslintcache'
// joshuafolkken/kit#5215: `static-checks` is a matrix, and only its lint legs restore and write the cache.
const PULL_REQUEST_ONLY = "github.event_name == 'pull_request' && startsWith(matrix.group, 'lint-')"
const PREFIX_FILE = 'eslint-cache-prefix'
// joshuafolkken/kit#7126: the artifact, the key and the seed and warm legs all carry the matrix group, so
// two lint legs can hand over a cache each without colliding.
const UPLOAD_ARTIFACT = 'eslint-cache-${{ github.event.pull_request.number }}-${{ matrix.group }}'
// joshuafolkken/kit#7108: the lint legs are the lint shard groups.
const LINT_GROUPS = Object.keys(gate_static_group.LINT_SHARD_GROUPS)
const MATRIX_GROUP = '${{ matrix.group }}'
const ON_REUSE = "needs.reuse-pr-checks.outputs.reuse == 'true'"
const CACHE_ACTION = 'actions/cache@'

function job(job_name: string): WorkflowJob | undefined {
	return ci_yml_fixture.find_job(RUNTIME, job_name)
}

function step_with(job_name: string, step_id: string, input: string): string {
	return String(ci_yml_fixture.find_step_by_id(job(job_name), step_id)?.with?.[input] ?? '')
}

function upload_input(input: string): string | number | undefined {
	return ci_yml_fixture.upload_input(
		ci_yml_fixture.find_upload(job(STATIC_JOB), UPLOAD_ARTIFACT),
		input,
	)
}

function uploaded_prefix(): string {
	const step = ci_yml_fixture.find_step_by_id(job(STATIC_JOB), PREFIX_FILE)

	return step?.env?.['ESLINT_CACHE_PREFIX'] ?? ''
}

function seed_script(): string {
	return ci_yml_fixture.step_run(ci_yml_fixture.find_step_by_id(job(SEED_JOB), 'download'))
}

describe('the pull request run hands its ESLint cache over', () => {
	it('uploads the prefix the cache key is built from, without the sha', () => {
		const prefix = uploaded_prefix()

		expect(prefix).not.toBe('')
		expect(step_with(STATIC_JOB, RESTORE_STEP, 'key')).toBe(`${prefix}${SHA_SUFFIX}`)
	})

	it('uploads the cache file and the prefix only on a pull request', () => {
		const upload = ci_yml_fixture.find_upload(job(STATIC_JOB), UPLOAD_ARTIFACT)
		const upload_path = String(upload_input(ci_yml_fixture.UPLOAD_PATH_INPUT))

		expect(upload?.if).toBe(PULL_REQUEST_ONLY)
		expect(upload_path).toContain(CACHE_PATH)
		expect(upload_path).toContain(PREFIX_FILE)
		expect(upload_input('include-hidden-files')).toBe(true)
	})

	it('keeps the pull request green when the upload fails', () => {
		const upload = ci_yml_fixture.find_upload(job(STATIC_JOB), UPLOAD_ARTIFACT)

		expect(ci_yml_fixture.step_continue_on_error(upload)).toBe(true)
	})
})

describe('a reused main push saves that cache', () => {
	it('runs only when the reuse proof answered true', () => {
		expect(ci_yml_fixture.job_needs(job(SEED_JOB))).toContain(REUSE_JOB)
		expect(job(SEED_JOB)?.if).toContain(ON_REUSE)
	})

	it('reads the artifact from the run the proof selected', () => {
		const outputs = job(REUSE_JOB)?.outputs
		const prove = ci_yml_fixture.step_run(ci_yml_fixture.find_step_by_id(job(REUSE_JOB), 'prove'))

		expect(prove).toContain('echo "run-id=${run_id}" >> "$GITHUB_OUTPUT"')
		expect(prove).toContain('echo "pull-number=${pull_number}" >> "$GITHUB_OUTPUT"')
		expect(outputs?.['run-id']).toBe('${{ steps.prove.outputs.run-id }}')
		expect(outputs?.['pull-number']).toBe('${{ steps.prove.outputs.pull-number }}')
		expect(seed_script()).toContain('gh run download "${RUN_ID}"')
		expect(seed_script()).toContain('--name "eslint-cache-${PULL_NUMBER}-${GROUP}"')
	})

	it('checks the prefix before it becomes a key, and stays green without one', () => {
		const script = seed_script()

		expect(script).toContain('-eslint-cache-${GROUP}-v[0-9.]+-')
		expect(script.indexOf('grep -Eq')).toBeLessThan(script.indexOf('prefix=${prefix}'))
		expect(script).not.toContain('exit 1')
	})

	it('saves the downloaded file under the push sha, and only with a checked prefix', () => {
		const save = ci_yml_fixture.find_step_by_id(job(SEED_JOB), 'save')

		expect(save?.uses).toContain(CACHE_ACTION)
		expect(save?.if).toBe("steps.download.outputs.prefix != ''")
		expect(step_with(SEED_JOB, 'save', 'path')).toContain(CACHE_PATH)
		// actions/cache versions an entry by its path list, so a seed saved under a different list is
		// invisible to the pull request's restore.
		expect(step_with(SEED_JOB, 'save', 'path')).toBe(step_with(STATIC_JOB, RESTORE_STEP, 'path'))
		expect(step_with(SEED_JOB, 'save', 'key')).toBe(
			`\${{ steps.download.outputs.prefix }}${SHA_SUFFIX}`,
		)
	})
})

// joshuafolkken/kit#5189: a new runner Node.js patch release has no lineage on main, so the first pull
// request on it linted cold. The warm job restores with the pull request's own key on a reused push
// and lints only on a miss, letting `actions/cache` save the result under main's scope.
const WARM_JOB = 'warm-eslint-lineage'
const ON_MISS = "steps.eslint-cache.outputs.cache-hit != 'true'"

function warm_step(step_id: string): WorkflowStep | undefined {
	return ci_yml_fixture.find_step_by_id(job(WARM_JOB), step_id)
}

describe("a reused main push warms the runner's Node.js lineage", () => {
	it('runs after the seed has saved, on a proven reuse, even when the seed failed', () => {
		expect(ci_yml_fixture.job_needs(job(WARM_JOB))).toEqual([REUSE_JOB, SEED_JOB])
		expect(job(WARM_JOB)?.if).toContain('!cancelled()')
		expect(job(WARM_JOB)?.if).toContain(ON_REUSE)
	})

	it('restores and saves under exactly the key and path a pull request restores with', () => {
		for (const input of ['path', 'key', 'restore-keys']) {
			expect(step_with(WARM_JOB, RESTORE_STEP, input)).toBe(
				step_with(STATIC_JOB, RESTORE_STEP, input),
			)
		}

		expect(warm_step(RESTORE_STEP)?.uses).toContain(CACHE_ACTION)
	})

	// joshuafolkken/kit#9558: the step is written once and aliased, so a key change cannot miss a copy.
	it('aliases the static-checks cache step rather than copying it', () => {
		const text = ci_yml_fixture.read_workflow(RUNTIME)

		expect(text.match(/- &eslint-cache-step$/gmu)).toHaveLength(1)
		expect(text.match(/- \*eslint-cache-step$/gmu)).toHaveLength(1)
	})

	it('lints only when the exact key missed, and never turns the push red', () => {
		const lint = warm_step('lint')

		expect(lint?.if).toBe(ON_MISS)
		expect(ci_yml_fixture.step_continue_on_error(lint)).toBe(true)
	})
})

function matrix_groups(job_name: string): ReadonlyArray<string | number> | undefined {
	return job(job_name)?.strategy?.matrix?.['group']
}

function download_environment(name: string): string | undefined {
	return ci_yml_fixture.find_step_by_id(job(SEED_JOB), 'download')?.env?.[name]
}

describe('each lint group hands over its own cache', () => {
	it.each([SEED_JOB, WARM_JOB])('runs %s once per lint group', (job_name) => {
		expect(matrix_groups(job_name)).toEqual(LINT_GROUPS)
	})

	it('downloads the artifact of the leg’s own group', () => {
		expect(download_environment('GROUP')).toBe(MATRIX_GROUP)
	})
})

// joshuafolkken/kit#5050: an outside author's run can write any `.eslintcache`, so only a pull request
// whose author holds a trusted association is promoted to main's scope. The download step runs
// under `bash -e`, as a runner does, with a stub `gh` that hands back a valid prefix file, so a row
// reads what the script actually does rather than what its text contains.
const TRUSTED = ['OWNER', 'MEMBER', 'COLLABORATOR']
const UNTRUSTED = ['CONTRIBUTOR', 'FIRST_TIME_CONTRIBUTOR', 'NONE', '']
const STUB_GROUP = 'lint-1'
const STUB_PREFIX = `Linux-eslint-cache-${STUB_GROUP}-v24.1.0-0a1b-2c3d-`
const make_directory = temporary_directory()

function write_stub_gh(directory: string): void {
	const stub = path.join(directory, 'bin', 'gh')

	mkdirSync(path.dirname(stub), { recursive: true })
	writeFileSync(stub, `#!/bin/sh\nprintf '%s\\n' '${STUB_PREFIX}' > ${PREFIX_FILE}\n`)
	chmodSync(stub, 0o755)
}

function run_download(association: string): { did_download: boolean; output: string } {
	const directory = make_directory('seed-eslint-cache-run-')
	const output_path = path.join(directory, 'output')

	write_stub_gh(directory)
	writeFileSync(output_path, '')
	const result = spawnSync('bash', ['-e', '-c', seed_script()], {
		cwd: directory,
		env: {
			...process.env,
			PATH: `${path.join(directory, 'bin')}${path.delimiter}${process.env['PATH'] ?? ''}`,
			GITHUB_OUTPUT: output_path,
			AUTHOR_ASSOCIATION: association,
			GROUP: STUB_GROUP,
		},
		encoding: 'utf8',
	})

	expect(result.status, result.stderr).toBe(0)

	return {
		did_download: existsSync(path.join(directory, PREFIX_FILE)),
		output: readFileSync(output_path, 'utf8'),
	}
}

describe('the seed promotes only a trusted author association', () => {
	it('carries the author association from the reuse proof', () => {
		const prove = ci_yml_fixture.step_run(ci_yml_fixture.find_step_by_id(job(REUSE_JOB), 'prove'))
		const download = ci_yml_fixture.find_step_by_id(job(SEED_JOB), 'download')

		expect(prove).toContain('.merged_at, .author_association] | @tsv')
		expect(prove).toContain('echo "author-association=${author_association}" >> "$GITHUB_OUTPUT"')
		expect(job(REUSE_JOB)?.outputs?.['author-association']).toBe(
			'${{ steps.prove.outputs.author-association }}',
		)
		expect(download?.env?.['AUTHOR_ASSOCIATION']).toBe(
			'${{ needs.reuse-pr-checks.outputs.author-association }}',
		)
	})

	it.each(TRUSTED)('downloads and hands the prefix on for %s', (association) => {
		const { did_download, output } = run_download(association)

		expect(did_download).toBe(true)
		expect(output).toBe(`prefix=${STUB_PREFIX}\n`)
	})

	it.each(UNTRUSTED)('neither downloads nor saves for "%s", and stays green', (association) => {
		const { did_download, output } = run_download(association)

		expect(did_download).toBe(false)
		expect(output).toBe('')
	})
})

// joshuafolkken/kit#7108: a leg's lineage holds only its shard's files, so its warm lint is that shard.
// The step runs under `bash -e` with a stub `pnpm` that prints its arguments, so a row reads the
// command the runner actually starts.
const SHARD_FLAGS = Object.entries(gate_static_group.LINT_SHARD_GROUPS).map(
	([group, shard]) => [lint_shard.shard_flag(shard), group] as const,
)

function warm_lint_command(group: string): string {
	const directory = make_directory('warm-eslint-lineage-run-')
	const stub = path.join(directory, 'pnpm')

	writeFileSync(stub, '#!/bin/sh\necho "pnpm $*"\n')
	chmodSync(stub, 0o755)
	const result = spawnSync('bash', ['-e', '-c', ci_yml_fixture.step_run(warm_step('lint'))], {
		env: {
			...process.env,
			PATH: `${directory}${path.delimiter}${process.env['PATH'] ?? ''}`,
			GROUP: group,
		},
		encoding: 'utf8',
	})

	return result.stdout.trim()
}

describe('the warm job lints its own shard', () => {
	it('reads the shard from the leg’s group', () => {
		expect(warm_step('lint')?.env?.['GROUP']).toBe(MATRIX_GROUP)
	})

	it.each(SHARD_FLAGS)('runs pnpm josh lint %s on the %s leg', (flag, group) => {
		expect(warm_lint_command(group)).toBe(`pnpm josh lint ${flag}`)
	})
})
