import { describe, expect, it } from 'vitest'
import { propagate_run, type StepResult } from './propagate-run'
import type { PropagateTarget } from './propagate-targets'

const APP_KIT = 'joshuafolkken/app-kit'
const GAME_KIT = 'joshuafolkken/game-kit'
const SITE = 'joshuafolkken/joshuafolkken-com'
const LEFTOVER = 'left uncommitted'
const MEASURED_LEFTOVER = 'left behind: the branch 295-upgrade'

function ready(repo: string): PropagateTarget {
	return { repo, path: `/Users/example/Development/${repo}`, state: 'ready' }
}

function all_pass(_target: PropagateTarget, step: string): StepResult {
	return { step, is_ok: true }
}

// Fails the named step for the named repository only, so a test can assert the blast radius of one
// consumer's failure.
function fail_step(failing_repo: string, failing_step: string) {
	return (target: PropagateTarget, step: string): StepResult =>
		step === failing_step && target.repo === failing_repo
			? { step, is_ok: false, detail: 'exit 1' }
			: { step, is_ok: true }
}

// The pull-request step is the one that can probe the consumer, so it is the one that reports a
// measured leftover instead of leaving the standing note to speak for it.
function fail_pr_step(_target: PropagateTarget, step: string): StepResult {
	if (step !== propagate_run.STEP_PR) return { step, is_ok: true }

	return { step, is_ok: false, detail: 'exit 1', leftover: MEASURED_LEFTOVER }
}

describe('propagate_run.run_target', () => {
	it('runs the four steps in order when everything passes', () => {
		const result = propagate_run.run_target(ready(APP_KIT), all_pass)

		expect(result.outcome).toBe('propagated')
		expect(result.steps.map((step) => step.step)).toEqual([...propagate_run.STEP_ORDER])
	})

	it('does not open a pull request when the verification gate fails', () => {
		const result = propagate_run.run_target(
			ready(APP_KIT),
			fail_step(APP_KIT, propagate_run.STEP_VERIFY),
		)

		expect(result.outcome).toBe('failed')
		expect(result.steps.map((step) => step.step)).not.toContain(propagate_run.STEP_PR)
	})

	// A consumer left with uncommitted upgrade and sync changes is one the *next* run's pre-check
	// will refuse. Not saying so is how a consumer silently stops receiving releases.
	it('warns that changes were left behind when the failure came after a write', () => {
		const result = propagate_run.run_target(
			ready(APP_KIT),
			fail_step(APP_KIT, propagate_run.STEP_VERIFY),
		)

		expect(result.reason).toContain(LEFTOVER)
	})

	it('does not warn about leftovers when the working tree check refused the consumer', () => {
		const result = propagate_run.run_target(
			ready(APP_KIT),
			fail_step(APP_KIT, propagate_run.STEP_PRECHECK),
		)

		expect(result.reason).not.toContain(LEFTOVER)
	})
})

// `josh git` reports one exit code for committing, pushing and opening the pull request alike, so
// the standing note claimed the upgrade was sitting uncommitted even where it had been committed and
// the consumer's own pre-push hook was what refused the push (joshuafolkken/kit#1417).
describe('propagate_run.run_target — what the failure left behind', () => {
	it('reports what the failing step measured rather than the standing note', () => {
		const result = propagate_run.run_target(ready(APP_KIT), fail_pr_step)

		expect(result.reason).toContain(MEASURED_LEFTOVER)
		expect(result.reason).not.toContain(LEFTOVER)
	})

	it('keeps the standing note for a step that could not measure what it left', () => {
		const result = propagate_run.run_target(
			ready(APP_KIT),
			fail_step(APP_KIT, propagate_run.STEP_VERIFY),
		)

		expect(result.reason).toContain(propagate_run.LEFTOVER_NOTE)
	})
})

// `josh adopt` catches a consumer up on everything, so its sequence carries `josh latest`;
// `josh propagate` carries one exact release, which `josh latest` would move past.
describe('propagate_run.ADOPT_STEP_ORDER', () => {
	// After the sync, so `josh latest` re-resolves the lockfile over whatever the sync added to
	// `package.json`; before the related checks, so they verify the updated tree.
	it('runs josh latest between the sync and the related checks', () => {
		const order = propagate_run.ADOPT_STEP_ORDER
		const latest = order.indexOf(propagate_run.STEP_LATEST)

		expect(order[latest - 1]).toBe(propagate_run.STEP_SYNC)
		expect(order[latest + 1]).toBe(propagate_run.STEP_LINT_RELATED)
	})

	it('is the propagation sequence with that one step added and the return dropped', () => {
		const without_latest = propagate_run.ADOPT_STEP_ORDER.filter(
			(step) => step !== propagate_run.STEP_LATEST,
		)
		const without_return = propagate_run.STEP_ORDER.filter(
			(step) => step !== propagate_run.STEP_RETURN,
		)

		expect(without_latest).toEqual(without_return)
	})

	// `josh followup` merges the pull request of the branch it is on, so adopt ends on that branch.
	it('ends on the pull request branch rather than returning to the default branch', () => {
		expect(propagate_run.ADOPT_STEP_ORDER).not.toContain(propagate_run.STEP_RETURN)
		expect(propagate_run.ADOPT_STEP_ORDER.at(-1)).toBe(propagate_run.STEP_PR)
	})

	// `josh propagate` visits consumer after consumer; each must be back on its default branch.
	it('leaves the return to the default branch in the propagation sequence', () => {
		expect(propagate_run.STEP_ORDER.at(-1)).toBe(propagate_run.STEP_RETURN)
	})

	it('leaves josh latest out of the propagation sequence', () => {
		expect(propagate_run.STEP_ORDER).not.toContain(propagate_run.STEP_LATEST)
	})
})

describe('propagate_run.run_target — a sequence that carries josh latest', () => {
	it('runs every step of the order it is given', () => {
		const result = propagate_run.run_target(
			ready(APP_KIT),
			all_pass,
			propagate_run.PROPAGATED_REASON,
			propagate_run.ADOPT_STEP_ORDER,
		)

		expect(result.outcome).toBe('propagated')
		expect(result.steps.map((step) => step.step)).toEqual([...propagate_run.ADOPT_STEP_ORDER])
	})

	// A failed dependency update must not go on to open a pull request reported as a success.
	it('fails at josh latest without reaching the checks, the issue or the pull request', () => {
		const result = propagate_run.run_target(
			ready(APP_KIT),
			fail_step(APP_KIT, propagate_run.STEP_LATEST),
			propagate_run.PROPAGATED_REASON,
			propagate_run.ADOPT_STEP_ORDER,
		)
		const ran = result.steps.map((step) => step.step)

		expect(result.outcome).toBe('failed')
		expect(result.reason).toContain(propagate_run.STEP_LATEST)
		expect(ran.at(-1)).toBe(propagate_run.STEP_LATEST)
		expect(ran).not.toContain(propagate_run.STEP_ISSUE)
		expect(ran).not.toContain(propagate_run.STEP_PR)
	})
})

describe('propagate_run.run_target — how a failure is reported', () => {
	it('names the failing step and its detail in the reason', () => {
		const result = propagate_run.run_target(
			ready(APP_KIT),
			fail_step(APP_KIT, propagate_run.STEP_SYNC),
		)

		expect(result.reason).toContain(propagate_run.STEP_SYNC)
		expect(result.reason).toContain('exit 1')
	})
})

describe('propagate_run.run_target — recovery after a failed josh vu', () => {
	it.each(['exit 1', 'exit timed out'])('shows the restore command after "%s"', (detail) => {
		const result = propagate_run.run_target(
			ready(APP_KIT),
			(_target: PropagateTarget, step: string): StepResult =>
				step === propagate_run.STEP_UPGRADE
					? { step, is_ok: false, detail }
					: { step, is_ok: true },
		)

		expect(result.reason).toContain(detail)
		expect(result.reason).toContain('git restore package.json pnpm-lock.yaml')
	})

	it('does not offer the restore command after a later step fails', () => {
		const result = propagate_run.run_target(
			ready(APP_KIT),
			fail_step(APP_KIT, propagate_run.STEP_SYNC),
		)

		expect(result.reason).not.toContain('git restore')
	})
})

describe('propagate_run.run_target — where a failure stops', () => {
	it('stops at the failing step rather than running the rest', () => {
		const result = propagate_run.run_target(
			ready(APP_KIT),
			fail_step(APP_KIT, propagate_run.STEP_UPGRADE),
		)
		const last = result.steps.at(-1)

		expect(last?.step).toBe(propagate_run.STEP_UPGRADE)
		expect(result.steps).toHaveLength(2)
	})

	// Everything after the pre-check writes into the consumer, so a refused tree must cost nothing.
	it('runs nothing at all when the working tree check refuses the consumer', () => {
		const result = propagate_run.run_target(
			ready(APP_KIT),
			fail_step(APP_KIT, propagate_run.STEP_PRECHECK),
		)

		expect(result.steps).toHaveLength(1)
		expect(result.outcome).toBe('failed')
	})
})

describe('propagate_run.run_targets — one failure does not stop the rest', () => {
	const targets = [ready(APP_KIT), ready(GAME_KIT), ready(SITE)]

	it('keeps processing the consumers after a failing one', () => {
		const results = propagate_run.run_targets(
			targets,
			fail_step(GAME_KIT, propagate_run.STEP_VERIFY),
		)

		expect(results.map((result) => result.outcome)).toEqual(['propagated', 'failed', 'propagated'])
	})

	it('reports the run as failed when any consumer failed', () => {
		const results = propagate_run.run_targets(
			targets,
			fail_step(GAME_KIT, propagate_run.STEP_VERIFY),
		)

		expect(propagate_run.has_failure(results)).toBe(true)
	})

	it('reports the run as successful when every consumer passed', () => {
		expect(propagate_run.has_failure(propagate_run.run_targets(targets, all_pass))).toBe(false)
	})
})

describe('propagate_run.run_targets — a consumer a toolkit above delivers', () => {
	// The topmost toolkit a consumer installs is the one that delivers to it (joshuafolkken/kit#2879).
	it('skips it without running a step, naming that toolkit', () => {
		const target: PropagateTarget = {
			repo: APP_KIT,
			path: '/x',
			state: 'carried_above',
			carriers: ['@joshuafolkken/game-kit'],
		}
		const [result] = propagate_run.run_targets([target], all_pass)

		expect(result?.outcome).toBe('skipped')
		expect(result?.steps).toEqual([])
		expect(result?.reason).toContain('above this one: @joshuafolkken/game-kit')
	})
})

describe('propagate_run.run_targets — candidates that are not processed', () => {
	it('skips a consumer that already carries the release, and says so', () => {
		const target: PropagateTarget = { repo: APP_KIT, path: '/x', state: 'up_to_date' }
		const [result] = propagate_run.run_targets([target], all_pass)

		expect(result?.outcome).toBe('skipped')
		expect(result?.reason).toContain('already carries')
	})

	it('reports a missing checkout as a skip rather than cloning it', () => {
		const target: PropagateTarget = { repo: APP_KIT, path: '/x', state: 'missing_checkout' }
		const [result] = propagate_run.run_targets([target], all_pass)

		expect(result?.outcome).toBe('skipped')
		expect(result?.reason).toContain('not cloned')
	})

	it('does not describe a repository that is not a Node project as damaged', () => {
		const target: PropagateTarget = { repo: APP_KIT, path: '/x', state: 'not_downstream' }
		const [result] = propagate_run.run_targets([target], all_pass)

		expect(result?.reason).toBe('does not depend on this package')
	})

	it('runs no step at all for a candidate that is not downstream', () => {
		const target: PropagateTarget = { repo: APP_KIT, path: '/x', state: 'not_downstream' }
		const [result] = propagate_run.run_targets([target], all_pass)

		expect(result?.steps).toEqual([])
	})

	it('does not count a skip as a failure', () => {
		const target: PropagateTarget = { repo: APP_KIT, path: '/x', state: 'up_to_date' }

		expect(propagate_run.has_failure(propagate_run.run_targets([target], all_pass))).toBe(false)
	})
})

describe('propagate_run.format_report', () => {
	it('accounts for every consumer in one block', () => {
		const results = propagate_run.run_targets(
			[ready(APP_KIT), { repo: GAME_KIT, path: '/x', state: 'up_to_date' }],
			all_pass,
		)
		const report = propagate_run.format_report(results)

		expect(report).toContain(APP_KIT)
		expect(report).toContain(GAME_KIT)
	})

	it('says so rather than printing nothing when no repository was considered', () => {
		expect(propagate_run.format_report([])).toContain('No repositories')
	})
})
