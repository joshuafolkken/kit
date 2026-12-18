import { spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { package_path } from '#scripts/init/init-paths'
import { temporary_directory } from '#tools/test/temporary-directory'
import semver from 'semver'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { ci_yml_fixture, type WorkflowStep } from './ci-yml-fixture'

// The step is found by the action name, never by its pin, so a Dependabot bump of the SHA alone
// keeps the suite green and auto-merges (joshuafolkken/kit#4147).
const make_directory = temporary_directory()
const ACTION = 'pnpm/setup@'
const SHA_PINNED_ACTION = /^pnpm\/setup@[\da-f]{40}$/u
const VERSION_INPUT = '${{ steps.pnpm-version.outputs.version }}'
const RESOLVER_ID = 'pnpm-version'
const E2E_JOB = 'e2e'
const STATIC_CHECKS_JOB = 'static-checks'
const NODE_COMPAT_JOB = 'node-compat'
const NEWEST_NODE_MAJOR = 26
const ENGINES_SCHEMA = z.looseObject({ engines: z.looseObject({ node: z.string() }) })
const UTF8 = 'utf8'
const PACKAGE_JSON = 'package.json'
const NODE_COMPAT_RUNTIME = 'node@${{ matrix.node }}'
const NODE_VERSION_STEP = 'Verify Node.js version'
const PUBLISH_YML = '.github/workflows/publish.yml'
const RUNTIME_WORKFLOWS_DIR = '.github/workflows'
const PUBLISH_JOBS = ['pack']
// joshuafolkken/kit#4633: the jobs holding the publish rights install nothing and run no `pnpm`;
// `create-release`, which can write to the repository, runs `pack`'s bundle (joshuafolkken/kit#9793).
const CREDENTIALED_JOBS = ['publish-npm', 'create-release']
const INSTALL_COMMAND = 'pnpm install --frozen-lockfile --ignore-scripts'
const SAFE_CHAIN_STEP = 'Setup safe-chain'
const INSTALL_STEP = 'Install dependencies'
const WHEN_INSTALLING = "inputs.install == 'true'"
const WHEN_CACHING = `${WHEN_INSTALLING} && inputs.cache == 'true'`
const COREPACK_SYMPTOM_HEADING = 'pnpm does not start — `bin/pnpm.cjs` not found'
const COREPACK_SYMPTOM_ANCHOR = 'pnpm-does-not-start--binpnpmcjs-not-found'
const COREPACK_ENABLE = 'corepack enable'
const TROUBLESHOOTING_MD = 'docs/troubleshooting.md'
const ACTION_STEPS = ci_yml_fixture.load_action(ci_yml_fixture.SETUP_PNPM_ACTION).runs.steps
const CACHE_ACTION = 'actions/cache'
const SAFE_CHAIN_CACHE_STEP = 'Restore safe-chain'
const SAFE_CHAIN_SAVE_STEP = 'Save safe-chain'
const SAFE_CHAIN_FETCH_STEP = 'Fetch safe-chain'
// The jobs that prepare pnpm, all through the composite action: kit's own workflows, and the
// distributed template, which calls the action `josh sync` writes beside it (joshuafolkken/kit#3095).
const ACTION_CALLERS = [
	{
		path: ci_yml_fixture.RUNTIME_CI_YML,
		jobs: [STATIC_CHECKS_JOB, 'unit', E2E_JOB, NODE_COMPAT_JOB],
	},
	{ path: PUBLISH_YML, jobs: PUBLISH_JOBS },
	{ path: '.github/workflows/pr-classification.yml', jobs: ['classification'] },
	{ path: ci_yml_fixture.TEMPLATE_CI_YML, jobs: ['checks', E2E_JOB] },
]
type Steps = ReadonlyArray<WorkflowStep>

function engines_node_floor(): string | undefined {
	const raw = readFileSync(package_path(PACKAGE_JSON), UTF8)
	const manifest = ENGINES_SCHEMA.parse(JSON.parse(raw))

	return semver.minVersion(manifest.engines.node)?.version
}

function required_steps(workflow_path: string, job_name: string): Steps {
	const steps = ci_yml_fixture.find_job(workflow_path, job_name)?.steps
	if (steps === undefined) throw new Error(`Missing steps in ${workflow_path}:${job_name}`)

	return steps
}

function is_pnpm_setup(step: WorkflowStep): boolean {
	return step.uses?.startsWith(ACTION) === true
}

function action_call(workflow_path: string, job_name: string): WorkflowStep | undefined {
	return required_steps(workflow_path, job_name).find(
		(step) => step.uses === ci_yml_fixture.SETUP_PNPM_USES,
	)
}

function run_resolver(steps: Steps, manifest: unknown): string {
	const directory = make_directory('kit-pnpm-version-')
	const output_path = path.join(directory, 'github-output')
	const script = steps.find((step) => step.id === RESOLVER_ID)?.run ?? ''

	writeFileSync(path.join(directory, PACKAGE_JSON), JSON.stringify(manifest))
	const result = spawnSync('bash', ['-e', '-c', script], {
		cwd: directory,
		encoding: 'utf8',
		env: { ...process.env, GITHUB_OUTPUT: output_path },
	})

	expect(result.status, result.stderr).toBe(0)

	return readFileSync(output_path, 'utf8')
}

function expect_pnpm_before_use(steps: Steps): void {
	const setup_index = steps.findIndex((step) => is_pnpm_setup(step))
	const resolve_index = steps.findIndex((step) => step.id === RESOLVER_ID)
	const first_use = steps.findIndex((step) => step.run?.includes('pnpm '))

	expect(steps[setup_index]?.uses).toMatch(SHA_PINNED_ACTION)
	expect(steps[setup_index]?.with).toMatchObject({ install: false, version: VERSION_INPUT })
	expect(steps[resolve_index]?.run).toContain('m.packageManager?.match(/^pnpm@([^+]+)/)')
	expect(resolve_index).toBeGreaterThanOrEqual(0)
	expect(setup_index).toBeGreaterThan(resolve_index)
	expect(first_use).toBeGreaterThan(setup_index)
}

function action_step(name: string): WorkflowStep | undefined {
	return ACTION_STEPS.find((step) => step.name === name)
}

const AGE_EXEMPT_STEP = 'Exempt listed fresh packages'
const AGE_EXEMPT_ENV = 'SAFE_CHAIN_NPM_MINIMUM_PACKAGE_AGE_EXCLUSIONS'
const KIT = '@joshuafolkken/kit'

function lock_entry(name: string, version: string): string {
	return `  '${name}@${version}':\n    resolution: {}\n`
}

function run_age_exempt(exclude: ReadonlyArray<string>, lock: string): string {
	const directory = make_directory('kit-age-exempt-')
	const bin = path.join(directory, 'bin')
	const output_path = path.join(directory, 'output')
	const script = action_step(AGE_EXEMPT_STEP)?.run ?? ''

	mkdirSync(bin)
	writeFileSync(path.join(bin, 'pnpm'), `#!/bin/sh\necho '${JSON.stringify(exclude)}'\n`, {
		mode: 0o755,
	})
	writeFileSync(path.join(directory, 'pnpm-lock.yaml'), `packages:\n${lock}`)
	const result = spawnSync('bash', ['-e', '-c', script], {
		cwd: directory,
		encoding: 'utf8',
		env: {
			...process.env,
			PATH: `${bin}:${process.env['PATH'] ?? ''}`,
			GITHUB_OUTPUT: output_path,
		},
	})

	expect(result.status, result.stderr).toBe(0)

	return readFileSync(output_path, 'utf8').trim()
}

describe('the age exemption handed to safe-chain', () => {
	it('runs after safe-chain is set up and before the install, which alone receives it', () => {
		const install = INSTALL_STEP
		const names = ACTION_STEPS.map((step) => step.name)
		const exempt = names.indexOf(AGE_EXEMPT_STEP)

		expect(exempt).toBeGreaterThan(names.indexOf(SAFE_CHAIN_STEP))
		expect(exempt).toBeLessThan(names.indexOf(install))
		expect(action_step(install)?.env?.[AGE_EXEMPT_ENV]).toBe(
			'${{ steps.age-exempt.outputs.names }}',
		)
		expect(JSON.stringify(ACTION_STEPS.filter((step) => step.name !== install))).not.toContain(
			AGE_EXEMPT_ENV,
		)
	})

	it('passes the name of a package whose every lockfile version is listed', () => {
		const output = run_age_exempt([`${KIT}@1.4099.0`], lock_entry(KIT, '1.4099.0'))

		expect(output).toBe(`names=${KIT}`)
	})

	it('passes nothing when the lockfile also holds an unlisted version', () => {
		const lock = lock_entry(KIT, '1.4099.0') + lock_entry(KIT, '1.4100.0')

		expect(run_age_exempt([`${KIT}@1.4099.0`], lock)).toBe('names=')
	})

	it('passes nothing for a bare name, a range or an empty list', () => {
		const lock = lock_entry(KIT, '1.4099.0')

		expect(run_age_exempt([KIT], lock)).toBe('names=')
		expect(run_age_exempt([`${KIT}@^1.4099.0`], lock)).toBe('names=')
		expect(run_age_exempt([], lock)).toBe('names=')
	})

	it('passes nothing for a listed package the lockfile does not hold', () => {
		expect(run_age_exempt([`${KIT}@1.4099.0`], lock_entry('left-pad', '1.0.0'))).toBe('names=')
	})
})

describe('the setup-pnpm composite action', () => {
	it('resolves the version, sets pnpm up, then installs behind safe-chain', () => {
		const safe_chain = ACTION_STEPS.findIndex((step) => step.name === SAFE_CHAIN_STEP)
		const install = ACTION_STEPS.findIndex((step) => step.run === INSTALL_COMMAND)

		expect_pnpm_before_use(ACTION_STEPS)
		expect(safe_chain).toBeGreaterThan(ACTION_STEPS.findIndex((step) => is_pnpm_setup(step)))
		expect(install).toBeGreaterThan(safe_chain)
	})

	it('scans whenever it installs, and skips both only together', () => {
		expect(action_step(SAFE_CHAIN_STEP)?.if).toBe(WHEN_INSTALLING)
		expect(action_step(INSTALL_STEP)?.if).toBe(WHEN_INSTALLING)
	})

	it('restores the pnpm store only when asked to', () => {
		const setup = ACTION_STEPS.find((step) => is_pnpm_setup(step))

		expect(setup?.with?.['cache']).toBe(`\${{ ${WHEN_INSTALLING} && inputs.cache == 'true' }}`)
	})

	// joshuafolkken/kit#5315: an actions/cache step restored the store only after pnpm/setup had
	// downloaded the runtime into it, so the runtime was never restored.
	it('leaves the store cache to pnpm/setup, which restores it before the runtime', () => {
		const cache_steps = ACTION_STEPS.filter((step) => step.uses?.startsWith(CACHE_ACTION))

		expect(cache_steps.map((step) => step.name)).toEqual([
			SAFE_CHAIN_CACHE_STEP,
			SAFE_CHAIN_SAVE_STEP,
		])
	})
})

// joshuafolkken/kit#6833: a GitHub Releases outage turned every job red before its tests.
describe('the setup-pnpm safe-chain cache', () => {
	it('restores the safe-chain download keyed on the pin, only when asked to', () => {
		expect(action_step(SAFE_CHAIN_CACHE_STEP)).toMatchObject({
			uses: expect.stringMatching(/^actions\/cache\/restore@[\da-f]{40}$/u),
			if: WHEN_CACHING,
			with: {
				// joshuafolkken/kit#7534: the directory the job's own `$HOME` resolves, never `~`.
				path: '${{ steps.safe-chain-pin.outputs.downloads }}',
				key: expect.stringMatching(
					/steps\.safe-chain-pin\.outputs\.version.*steps\.safe-chain-pin\.outputs\.sha256/u,
				),
			},
		})
	})

	// joshuafolkken/kit#6849: what the cache restores goes through the setup's hash checks too.
	it('fetches only on a cache miss, before the setup that verifies either', () => {
		const names = ACTION_STEPS.map((step) => step.name)

		expect(names.indexOf(SAFE_CHAIN_CACHE_STEP)).toBe(names.indexOf(SAFE_CHAIN_FETCH_STEP) - 1)
		expect(names.indexOf(SAFE_CHAIN_FETCH_STEP)).toBe(names.indexOf(SAFE_CHAIN_STEP) - 1)
		expect(action_step(SAFE_CHAIN_FETCH_STEP)?.if).toBe(
			`${WHEN_INSTALLING} && steps.safe-chain-cache.outputs.cache-hit != 'true'`,
		)
		expect(action_step(SAFE_CHAIN_STEP)?.if).toBe(WHEN_INSTALLING)
	})

	// Saved in the post-job step, the binary could carry what a later step's code wrote over it.
	it('saves a fresh download straight after the setup, before any project code runs', () => {
		const names = ACTION_STEPS.map((step) => step.name)

		expect(names.indexOf(SAFE_CHAIN_SAVE_STEP)).toBe(names.indexOf(SAFE_CHAIN_STEP) + 1)
		expect(action_step(SAFE_CHAIN_SAVE_STEP)).toMatchObject({
			uses: expect.stringMatching(/^actions\/cache\/save@[\da-f]{40}$/u),
			if: `${WHEN_CACHING} && steps.safe-chain-cache.outputs.cache-hit != 'true'`,
			with: {
				path: action_step(SAFE_CHAIN_CACHE_STEP)?.with?.['path'],
				key: '${{ steps.safe-chain-cache.outputs.cache-primary-key }}',
			},
		})
	})
})

it.each([ci_yml_fixture.SETUP_PNPM_ACTION, ci_yml_fixture.TEMPLATE_CI_YML])(
	'does not invoke Corepack in %s',
	(relative_path) => {
		expect(ci_yml_fixture.read_workflow(relative_path)).not.toContain(COREPACK_ENABLE)
	},
)

describe.each(ACTION_CALLERS)('pnpm setup in $path', ({ path: workflow_path, jobs }) => {
	it.each(jobs)('prepares pnpm through the composite action before use in %s', (job_name) => {
		const steps = required_steps(workflow_path, job_name)
		const call_index = steps.findIndex((step) => step.uses === ci_yml_fixture.SETUP_PNPM_USES)
		const first_use = steps.findIndex((step) => step.run?.includes('pnpm '))

		expect(call_index).toBeGreaterThanOrEqual(0)
		expect(first_use).toBeGreaterThan(call_index)
		expect(steps.some((step) => step.id === RESOLVER_ID || is_pnpm_setup(step))).toBe(false)
	})
})

describe('the publish workflow', () => {
	it.each(PUBLISH_JOBS)('installs behind safe-chain without the store cache in %s', (job_name) => {
		expect(action_call(PUBLISH_YML, job_name)?.with).toMatchObject({ cache: 'false' })
	})

	it.each(CREDENTIALED_JOBS)('sets up no pnpm and runs no pnpm or tsx in %s', (job_name) => {
		const steps = required_steps(PUBLISH_YML, job_name)
		const commands = steps.map((step) => step.run ?? '').join('\n')

		expect(action_call(PUBLISH_YML, job_name)).toBeUndefined()
		expect(commands).not.toMatch(/\b(?:pnpm|tsx)\b/u)
	})
})

// joshuafolkken/kit#2982: publish.yml installed without the scan while ci.yml had it, so the guard
// reads every workflow rather than a list a new one can be left out of.
describe('pnpm setup across every kit workflow', () => {
	it('no workflow installs or sets pnpm up outside the composite action', () => {
		const offenders = readdirSync(package_path(RUNTIME_WORKFLOWS_DIR))
			.map((file_name) => `${RUNTIME_WORKFLOWS_DIR}/${file_name}`)
			.filter((relative_path) => {
				const content = ci_yml_fixture.read_workflow(relative_path)

				return content.includes('pnpm install') || content.includes(`uses: ${ACTION}`)
			})

		expect(offenders).toEqual([])
	})
})

describe.each([
	{ pin: 'pnpm@12.6.0+sha512.abc123', version: '12.6.0' },
	{ pin: 'pnpm@12.7.0+sha512.def456', version: '12.7.0' },
])('pnpm version extraction from $pin', ({ pin, version }) => {
	it('uses packageManager and strips the integrity suffix', () => {
		const manifest = {
			packageManager: pin,
			devEngines: { packageManager: { name: 'pnpm', version: pin.split('@', 2)[1] } },
		}

		expect(run_resolver(ACTION_STEPS, manifest)).toBe(`version=${version}\n`)
	})
})

it('uses devEngines when packageManager is absent', () => {
	const manifest = {
		devEngines: { packageManager: { name: 'pnpm', version: '11.4.0+sha512.abc' } },
	}

	expect(run_resolver(ACTION_STEPS, manifest)).toBe('version=11.4.0\n')
})

it('uses the latest pnpm when no version is declared', () => {
	expect(run_resolver(ACTION_STEPS, { name: 'consumer' })).toBe('version=latest\n')
})

describe('Node compatibility job', () => {
	it('runs on the exact engines floor and the newest supported Node', () => {
		const strategy = ci_yml_fixture.find_job(
			ci_yml_fixture.RUNTIME_CI_YML,
			NODE_COMPAT_JOB,
		)?.strategy

		expect(strategy).toMatchObject({
			'fail-fast': false,
			matrix: { node: [engines_node_floor(), NEWEST_NODE_MAJOR] },
		})
	})

	it('installs on the matrix runtime through the composite action', () => {
		const setup = ACTION_STEPS.find((step) => is_pnpm_setup(step))

		expect(action_call(ci_yml_fixture.RUNTIME_CI_YML, NODE_COMPAT_JOB)?.with).toEqual({
			runtime: NODE_COMPAT_RUNTIME,
		})
		expect(setup?.with?.['runtime']).toBe('${{ inputs.runtime }}')
	})

	it('checks the runtime, builds, then starts the bundled CLI', () => {
		const steps = required_steps(ci_yml_fixture.RUNTIME_CI_YML, NODE_COMPAT_JOB)
		const runs = steps.map((step) => step.run).filter((run) => run !== undefined)

		expect(runs.slice(1)).toEqual(['pnpm build', 'node dist/josh.js help'])
		const version_step = steps.find((step) => step.name === NODE_VERSION_STEP)

		expect(version_step?.env).toEqual({ NODE_VERSION: '${{ matrix.node }}' })
		expect(version_step?.run).toContain('tee /dev/stderr | grep -qE "^v${NODE_VERSION}(\\.|$)"')
	})
})

// joshuafolkken/kit#3725: pnpm that Corepack cannot launch never reaches `josh`, so only the docs
// can say it — by the symptom in troubleshooting, and ahead of the install in the prerequisites.
describe('Corepack launch failure documentation', () => {
	const troubleshooting = readFileSync(package_path(TROUBLESHOOTING_MD), UTF8)
	const prerequisites = readFileSync(package_path('docs/setup/prerequisites.md'), UTF8)

	it('is found in troubleshooting by its symptom heading', () => {
		expect(troubleshooting).toContain(`## ${COREPACK_SYMPTOM_HEADING}`)
	})

	it('is linked from the prerequisites to the troubleshooting entry', () => {
		expect(prerequisites).toContain(`../troubleshooting.md#${COREPACK_SYMPTOM_ANCHOR}`)
	})
})
