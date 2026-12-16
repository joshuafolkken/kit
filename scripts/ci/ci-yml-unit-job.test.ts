import { globSync } from 'node:fs'
import { gate_labels } from '#scripts/gate/gate-labels'
import { gate_plan } from '#scripts/gate/gate-plan'
import { GATE_TARGETS } from '#scripts/gate/verification-gate'
import { package_path } from '#scripts/init/init-paths'
import { unit_durations } from '#scripts/test/unit-durations'
import { duration_shard } from '#tools/test/duration-shard'
import { VITEST_INCLUDE_GLOBS } from '#tools/test/vitest-include-globs'
import { describe, expect, it } from 'vitest'
import { ci_yml_fixture, type WorkflowJob, type WorkflowStep } from './ci-yml-fixture'

// joshuafolkken/kit#1226 moved the unit suite off the `Checks` job and onto a runner of its own,
// because it is the only one of the gate's four checks that fans out across every core: on a 4-core
// GitHub runner it and the other three spent the whole job taking cores off each other.
//
// **A job split is only a split while it enforces the same set. Every guard below is about the ways
// it could quietly enforce less**, and there are three, all of them observed in this repository
// before:
//
//   1. A required status check is matched by the check-run *name*, which is a job's `name:`. Two
//      newly named jobs would have left the ruleset's `Checks` context matching nothing, and a
//      context matching nothing is not enforced. So `Checks` stays, on the job that aggregates.
//   2. GitHub counts a **skipped** job as a passing one on the status rollup. An aggregator without
//      `if: always()` inherits "run only if every dependency succeeded" and would therefore *skip*
//      exactly when a half went red — reporting success for the failure it exists to catch. This is
//      how a merge once went through with an E2E suite that never ran (joshuafolkken/kit#991), and
//      the same shape would have reproduced it on the unit suite.
//   3. Calling `vitest` directly rather than `josh test:unit` would give back the half of
//      joshuafolkken/kit#1224 that fails a run which found no test files — a check that ran nothing
//      and reported success.
const RUNTIME = ci_yml_fixture.RUNTIME_CI_YML
const STATIC_JOB = 'static-checks'
const UNIT_JOB = 'unit'
const REUSE_JOB = 'reuse-pr-checks'
const AGGREGATE_JOB = 'checks'
const NODE_COMPAT_JOB = 'node-compat'
const NOTIFY_JOB = 'notify-auto-tag'
// The name the branch ruleset's required status check is matched against. It is a repository
// setting, so nothing in this file can read the ruleset itself — what this pins is the half the
// workflow controls: that the name the ruleset was configured with still belongs to a job, and to
// the job that answers for every check.
const REQUIRED_CONTEXT = 'Checks'
const GUARDED_UNIT_COMMAND = 'pnpm josh test:unit'
// The free-core guard reads the 4-core runner and narrowed shards to 2 workers; a typed flag wins.
const PINNED_WORKERS = '--maxWorkers=3'
const ALWAYS = 'always()'
const ONE_PERCENT_DIVISOR = 100

function runtime_job(job_name: string): WorkflowJob | undefined {
	return ci_yml_fixture.find_job(RUNTIME, job_name)
}

function job_scripts(job_name: string): ReadonlyArray<string> {
	return (runtime_job(job_name)?.steps ?? []).map((step) => ci_yml_fixture.step_run(step))
}

function aggregate_step(): WorkflowStep | undefined {
	return runtime_job(AGGREGATE_JOB)?.steps?.[0]
}

function aggregate_script(): string {
	return job_scripts(AGGREGATE_JOB).join('\n')
}

function shards(): ReadonlyArray<string | number> {
	return runtime_job(UNIT_JOB)?.strategy?.matrix?.['shard'] ?? []
}

function by_path(left: string, right: string): number {
	return left.localeCompare(right)
}

function unit_step(name: string): WorkflowStep | undefined {
	return runtime_job(UNIT_JOB)?.steps?.find((step) => step.name === name)
}

describe('the unit suite has a job of its own', () => {
	it('runs it through the guard that refuses to report a check which ran nothing', () => {
		expect(job_scripts(UNIT_JOB).some((script) => script.startsWith(GUARDED_UNIT_COMMAND))).toBe(
			true,
		)
	})

	// The guard is bypassed by calling the runner, not only by removing the step, so the negative is
	// asserted beside the positive — as `scripts/ci/ci-yml-unit-step.test.ts` does for the template.
	it('never reaches vitest directly, which would lose the zero-test failure', () => {
		expect(aggregate_script() + job_scripts(UNIT_JOB).join('\n')).not.toContain('vitest')
	})
})

// joshuafolkken/kit#3220: vitest already takes every core of one runner, so the suite is spread over
// runners instead. Each shard still goes through the guard, and a shard can never be handed zero
// files — vitest would fail it — because the suite has far more files than shards.
describe('the unit suite is sharded across runners', () => {
	it('runs one job per shard and lets every shard finish when one fails', () => {
		expect(shards()).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
		expect(runtime_job(UNIT_JOB)?.strategy?.['fail-fast']).toBe(false)
	})

	it('names each shard out of the matrix total', () => {
		expect(runtime_job(UNIT_JOB)?.name).toBe(
			`Unit Tests (\${{ matrix.shard }}/${String(shards().length)})`,
		)
	})

	it('hands each shard its slice through the guard with the worker count pinned', () => {
		expect(job_scripts(UNIT_JOB)).toContain(
			`${GUARDED_UNIT_COMMAND} --shard=\${{ matrix.shard }}/${String(shards().length)} ${PINNED_WORKERS}`,
		)
	})

	it('verifies the optional ESLint install on one shard only', () => {
		expect(unit_step('Verify optional ESLint consumer install')?.if).toBe('matrix.shard == 1')
	})

	it('has more test files than shards, so no shard runs empty', () => {
		const test_files = globSync('scripts/**/*.test.ts', { cwd: package_path('.') })

		expect(test_files.length).toBeGreaterThan(shards().length)
	})

	// joshuafolkken/kit#9487: the committed duration record split over the matrix's shard count drops
	// no unit test file and runs none twice.
	it('hands every unit test file to exactly one shard of the recorded split', () => {
		const root = package_path('.')
		const files = globSync([...VITEST_INCLUDE_GLOBS], { cwd: root }).toSorted(by_path)
		const split = duration_shard.assign(files, unit_durations.read(root), shards().length)

		expect(split.flat().toSorted(by_path)).toStrictEqual(files)
	})
})

describe('the recorded durations level the shards', () => {
	// joshuafolkken/kit#9708: the record holds the times CI measured, so the shards' loads come out level
	// and none of them outlasts the rest the way shards 1 and 3 did against a stale record.
	it('levels the recorded load of the shards to within one percent', () => {
		const root = package_path('.')
		const durations = unit_durations.read(root)
		const files = globSync([...VITEST_INCLUDE_GLOBS], { cwd: root })
		const loads = duration_shard
			.assign(files, durations, shards().length)
			.map((shard) => shard.reduce((sum, file) => sum + (durations[file] ?? 0), 0))
		const mean = loads.reduce((sum, load) => sum + load, 0) / loads.length

		expect(Math.max(...loads) - Math.min(...loads)).toBeLessThan(mean / ONE_PERCENT_DIVISOR)
	})
})

describe('the aggregate job is what the branch ruleset still requires', () => {
	it('keeps the required context name on a job', () => {
		expect(runtime_job(AGGREGATE_JOB)?.name).toBe(REQUIRED_CONTEXT)
	})

	// joshuafolkken/kit#4541 merged with a `Node 22.19.0 build` still in progress: the job was neither
	// required by the ruleset nor needed by `Checks`, so nothing waited for it.
	it('answers for both halves of the gate and the Node build matrix', () => {
		expect(ci_yml_fixture.job_needs(runtime_job(AGGREGATE_JOB))).toEqual([
			REUSE_JOB,
			STATIC_JOB,
			UNIT_JOB,
			NODE_COMPAT_JOB,
			'change-scope',
		])
	})

	// Without this the job is skipped exactly when a dependency fails, and a skipped check passes.
	it('runs even when a half failed, since a skipped check counts as a passing one', () => {
		expect(runtime_job(AGGREGATE_JOB)?.if?.trim()).toBe(ALWAYS)
	})

	// Read from the step's `env` rather than its script: the results reach the shell as environment
	// variables, because a `${{ }}` expression spliced into a `run:` body is a shape to keep out of a
	// workflow whatever the value's provenance.
	it.each([STATIC_JOB, UNIT_JOB, NODE_COMPAT_JOB])('reads the result of %s', (job_name) => {
		const declared = Object.values(aggregate_step()?.env ?? {})

		expect(declared).toContain(`\${{ needs.${job_name}.result }}`)
	})

	// A skipped half passes only beside the positive proof output. The explicit comparisons keep an
	// unrelated skip — the shape that made joshuafolkken/kit#991 merge — from becoming success.
	it('accepts fresh success or a proven reuse, and exits non-zero otherwise', () => {
		expect(aggregate_script()).toContain('= "${SUCCESS}" ]')
		expect(aggregate_script()).toContain("REUSE_RESULT}\" = 'true'")
		expect(aggregate_script()).toContain("STATIC_RESULT}\" = 'skipped'")
		expect(aggregate_script()).toContain("UNIT_RESULT}\" = 'skipped'")
		expect(aggregate_script()).toContain('exit 1')
	})

	it('runs no check itself, so it can never disagree with the halves it reads', () => {
		expect(aggregate_script()).not.toContain('pnpm josh gate')
	})
})

// The point of the whole change: the same checks, on two runners. Read from the gate's own target
// list rather than from the workflow text, so a check dropped from `GATE_CHECKS` fails here instead
// of quietly leaving CI — and so the claim survives a rename of any step.
describe('the split covers every check the single job used to run', () => {
	it('leaves the static checks and the unit suite adjacent, with nothing between them', () => {
		const covered = [
			...gate_plan.STATIC_CHECKS.map((check) => check.target),
			gate_labels.UNIT_TARGET,
		]

		expect(covered).toEqual([...GATE_TARGETS])
	})

	it('puts the unit suite outside the gate the static job runs', () => {
		expect(gate_plan.has_unit_check(gate_plan.STATIC_CHECKS)).toBe(false)
		expect(gate_plan.has_unit_check(gate_plan.GATE_CHECKS)).toBe(true)
	})
})

// The auto-tag dispatch gated on `checks` before the split and still does. It reads the aggregate
// rather than the two halves, so a job added to the gate later is covered by it without this
// condition having to be edited again — and, more to the point, without anyone remembering to.
describe('the release dispatch still waits on the whole gate', () => {
	it('gates on the aggregate job', () => {
		expect(ci_yml_fixture.job_needs(runtime_job(NOTIFY_JOB))).toContain(AGGREGATE_JOB)
		expect(runtime_job(NOTIFY_JOB)?.if).toContain(`needs.${AGGREGATE_JOB}.result == 'success'`)
	})
})
