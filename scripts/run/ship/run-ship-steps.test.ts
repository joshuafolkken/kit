import { followup_section } from '#scripts/followup/followup-section'
import { core_priority } from '#scripts/gate/core-priority'
import { josh_command, type JoshResult } from '#scripts/josh/josh-run'
import { run_investigation_record } from '#scripts/run/ship/run-investigation-record'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { run_ship } from './run-ship'
import { run_ship_body_draft } from './run-ship-body-draft'
import { run_ship_early_push } from './run-ship-early-push'
import { run_ship_lap } from './run-ship-lap'
import { run_ship_preflight } from './run-ship-preflight'
import { run_ship_review_steps } from './run-ship-review-steps'
import { run_ship_scoped } from './run-ship-scoped'
import { run_ship_stage, type ShipState } from './run-ship-stage'
import { run_ship_steps, type ShipArguments, type Step } from './run-ship-steps'
import { run_ship_sync } from './run-ship-sync'

const OK: JoshResult = { code: 0, out: '' }
const FAILED: JoshResult = { code: 1, out: '' }
const ISSUE = '2989'
const TITLE = 'Add tests'
const BODY_PATH = '/stub/body.md'

const ARGS: ShipArguments = {
	title: TITLE,
	number: ISSUE,
	notify: ['--notify', 'done'],
	body: ['--body', 'text'],
	body_path: BODY_PATH,
	cites: ['--cite', '#1'],
	is_review: false,
	is_detach: false,
	unpinned_ok: [],
}

const FRESH: ShipState = { is_committed: false, is_pushed: false, is_merged: false }
const { STAGE } = run_ship_stage

const josh_spy = vi.spyOn(josh_command, 'josh_run')
const preflight_spy = vi.spyOn(run_ship_preflight, 'stage')
const scoped_gate_spy = vi.spyOn(run_ship_scoped, 'scoped_gate')
const gate_green_spy = vi.spyOn(run_ship_scoped, 'is_gate_green')
const review_spy = vi.spyOn(run_ship_review_steps, 'review_stage')
const round_two_spy = vi.spyOn(run_ship_review_steps, 'round_two_stage')
const sync_spy = vi.spyOn(run_ship_sync, 'sync_stage')
const followup_spy = vi.spyOn(run_ship_sync, 'followup_stage')
const catch_up_spy = vi.spyOn(run_ship_sync, 'catch_up')
const remove_draft_spy = vi.spyOn(run_ship_body_draft, 'remove')
const remove_record_spy = vi.spyOn(run_investigation_record, 'remove')

beforeEach(() => {
	vi.spyOn(run_ship_early_push, 'push').mockResolvedValue()
	catch_up_spy.mockReset().mockResolvedValue(undefined)
	remove_draft_spy.mockReset().mockResolvedValue(undefined)
	remove_record_spy.mockReset().mockResolvedValue(undefined)
	josh_spy.mockReset().mockResolvedValue(OK)
	preflight_spy.mockReset().mockResolvedValue(OK)
	scoped_gate_spy.mockReset().mockResolvedValue(OK)
	gate_green_spy.mockReset().mockResolvedValue(false)
	review_spy.mockReset().mockResolvedValue(OK)
	round_two_spy.mockReset().mockResolvedValue(OK)
})

function step_for(stage: string, args: ShipArguments = ARGS): Step {
	const found = run_ship_steps
		.steps({ ...args, is_review: true })
		.flatMap((step) => (step.beside === undefined ? [step] : [step, step.beside]))
		.find((step) => step.stage === stage)

	if (found === undefined) throw new Error(`no step for ${stage}`)

	return found
}

describe('run_ship_steps.steps — the order a change ships in', () => {
	it('runs preflight, gate, commit, followup and report without --review', () => {
		expect(run_ship_steps.steps(ARGS).map((step) => [step.stage, step.header])).toStrictEqual([
			[STAGE.PREFLIGHT, run_ship.PREFLIGHT_HEADER],
			[STAGE.SYNC, run_ship.SYNC_HEADER],
			[STAGE.GATE, run_ship.GATE_HEADER],
			[STAGE.COMMIT, run_ship.COMMIT_HEADER],
			[STAGE.FOLLOWUP, run_ship.FOLLOWUP_HEADER],
			[STAGE.REPORT, run_ship.REPORT_HEADER],
		])
	})

	it('syncs before round 1, so its gate reads the base the gate stage reuses, with --review', () => {
		const stages = run_ship_steps.steps({ ...ARGS, is_review: true }).map((step) => step.stage)

		expect(stages).toStrictEqual([
			STAGE.PREFLIGHT,
			STAGE.SYNC,
			STAGE.REVIEW,
			STAGE.GATE,
			STAGE.COMMIT,
			STAGE.FOLLOWUP,
			STAGE.REPORT,
		])
		expect(step_for(STAGE.GATE).beside?.stage).toBe(STAGE.ROUND_TWO)
	})

	// joshuafolkken/kit#5067: the sync pushes its merge ahead of the gate, so the merge still waits on
	// that gate — a red one stops the ship (`run-ship-cli.test.ts`) before the followup merges anything.
	it('puts the gate between the sync push and the followup, with or without --review', () => {
		for (const is_review of [false, true]) {
			const stages = run_ship_steps.steps({ ...ARGS, is_review }).map((step) => step.stage)

			expect(stages.indexOf(STAGE.SYNC)).toBeLessThan(stages.indexOf(STAGE.GATE))
			expect(stages.indexOf(STAGE.GATE)).toBeLessThan(stages.indexOf(STAGE.FOLLOWUP))
		}
	})

	it('always starts with the exported preflight step', () => {
		expect(run_ship_steps.steps(ARGS)[0]).toBe(run_ship_steps.PREFLIGHT_STEP)
	})
})

describe('run_ship_steps — preflight and review stages delegate', () => {
	it('preflight asks with the title and body path', async () => {
		expect(await run_ship_steps.PREFLIGHT_STEP.run(ARGS, FRESH)).toBe(OK)
		expect(preflight_spy).toHaveBeenCalledWith({ title: TITLE, body_path: BODY_PATH })
	})

	it('round 1 and round 2 run the review stages for the issue number', async () => {
		await step_for(STAGE.REVIEW).run(ARGS, FRESH)
		await step_for(STAGE.ROUND_TWO).run(ARGS, FRESH)

		expect(review_spy).toHaveBeenCalledWith(ISSUE, false, [])
		expect(round_two_spy).toHaveBeenCalledWith(ISSUE)
	})

	it('hands round 1 a stale review, so a recorded round is not skipped (joshuafolkken/kit#4221)', async () => {
		await step_for(STAGE.REVIEW).run(ARGS, { ...FRESH, is_review_stale: true })

		expect(review_spy).toHaveBeenCalledWith(ISSUE, true, [])
	})
})

describe('run_ship_steps — the gate stage', () => {
	it('pushes immediately on green for a reviewed ship and never on red', async () => {
		const args = { ...ARGS, is_review: true }

		await step_for(STAGE.GATE).run(args, FRESH)
		expect(run_ship_early_push.push).toHaveBeenCalledExactlyOnceWith(args)
		vi.mocked(run_ship_early_push.push).mockClear()
		scoped_gate_spy.mockResolvedValue(FAILED)
		await step_for(STAGE.GATE).run(args, FRESH)
		expect(run_ship_early_push.push).not.toHaveBeenCalled()
	})

	it('delegates to the scoped gate and returns its result', async () => {
		scoped_gate_spy.mockResolvedValue(FAILED)

		expect(await step_for(STAGE.GATE).run(ARGS, FRESH)).toStrictEqual({
			...FAILED,
			is_skipped: false,
		})
		expect(scoped_gate_spy).toHaveBeenCalledOnce()
	})

	// joshuafolkken/kit#3643: a gate that reused the green record ran no check, so it is not timed as one.
	it('marks the stage skipped when the tree already had a green gate record', async () => {
		gate_green_spy.mockResolvedValue(true)

		expect(await step_for(STAGE.GATE).run(ARGS, FRESH)).toStrictEqual({ ...OK, is_skipped: true })
		expect(scoped_gate_spy).toHaveBeenCalledOnce()
	})
})

// The commit's hooks claim cores with the priority mark (joshuafolkken/kit#5767).
describe('run_ship_steps — the commit stage', () => {
	it('commits with no skip flags on a fresh state, under the core-budget priority mark', async () => {
		await step_for(STAGE.COMMIT).run(ARGS, FRESH)

		expect(josh_spy).toHaveBeenCalledWith(['git', '-y', '--body', 'text', TITLE], {
			should_forward_stderr: true,
			environment: core_priority.PRIORITY_ENVIRONMENT,
		})
	})

	it('carries the skip flags a resumed ship needs', async () => {
		const state = { ...FRESH, is_committed: true, is_pushed: true }

		await step_for(STAGE.COMMIT).run(ARGS, state)

		expect(josh_spy).toHaveBeenCalledWith(
			['git', '-y', '--skip-commit', '--skip-push', '--body', 'text', TITLE],
			{ should_forward_stderr: true, environment: core_priority.PRIORITY_ENVIRONMENT },
		)
	})

	// joshuafolkken/kit#5831: `josh git` times its steps and hooks under the ship's commit stage.
	it('hands its lap scope to josh git under the commit step', async () => {
		await run_ship_lap.within('5831', 'commit', async () => {
			await step_for(STAGE.COMMIT).run(ARGS, FRESH)
		})

		expect(josh_spy).toHaveBeenCalledWith(expect.any(Array), {
			should_forward_stderr: true,
			environment: {
				...core_priority.PRIORITY_ENVIRONMENT,
				[run_ship_lap.ENVIRONMENT_KEY]: JSON.stringify({
					issue: 5831,
					stage: 'commit',
					parent: run_ship_lap.STEP.COMMIT,
				}),
			},
		})
	})
})

describe('run_ship_steps — the followup and report stages', () => {
	it('followup passes the title and notify flags; report passes the number and cites', async () => {
		await step_for(STAGE.FOLLOWUP).run(ARGS, FRESH)
		await step_for(STAGE.REPORT).run(ARGS, FRESH)

		expect(josh_spy.mock.calls).toStrictEqual([
			[
				['followup', TITLE, '--notify', 'done'],
				{ should_forward_stderr: true, environment: followup_section.SHIPPED_ENVIRONMENT },
			],
			[['run:tail', ISSUE, '--cite', '#1'], { should_forward_stderr: true }],
		])
	})

	// joshuafolkken/kit#3221: the merge of the default branch before the commit.
	it('sync and followup delegate to the sync module', async () => {
		sync_spy.mockResolvedValue(OK)
		followup_spy.mockResolvedValue(OK)

		expect(await step_for(STAGE.SYNC).run(ARGS, FRESH)).toBe(OK)
		expect(await step_for(STAGE.FOLLOWUP).run(ARGS, FRESH)).toBe(OK)
		expect(followup_spy).toHaveBeenCalledWith(TITLE, ARGS.notify, expect.any(Function))
	})
})

// joshuafolkken/kit#4825: a default branch that moved since the sync is merged and gated before the push.
describe('run_ship_steps — the catch-up before the push', () => {
	it('catches up with the default branch before the push', async () => {
		await step_for(STAGE.COMMIT).run(ARGS, FRESH)

		expect(catch_up_spy).toHaveBeenCalledOnce()
		expect(catch_up_spy.mock.invocationCallOrder[0]).toBeLessThan(
			josh_spy.mock.invocationCallOrder[0] ?? 0,
		)
	})

	it('stops on the catch-up before committing or pushing', async () => {
		catch_up_spy.mockResolvedValue(FAILED)

		expect(await step_for(STAGE.COMMIT).run(ARGS, FRESH)).toBe(FAILED)
		expect(josh_spy).not.toHaveBeenCalled()
	})

	it('leaves the catch-up to the followup once a resumed ship already pushed', async () => {
		await step_for(STAGE.COMMIT).run(ARGS, { ...FRESH, is_committed: true, is_pushed: true })

		expect(catch_up_spy).not.toHaveBeenCalled()
	})

	it('catches up on a pushed branch that carries new work still to push', async () => {
		await step_for(STAGE.COMMIT).run(ARGS, { ...FRESH, is_dirty: true, is_pushed: true })

		expect(catch_up_spy).toHaveBeenCalledOnce()
	})
})

// joshuafolkken/kit#4708: the sync commits the probe's dirty tree locally under the ship's title.
describe('run_ship_steps — the sync stage', () => {
	it('hands the sync the title and whether the probe read the tree dirty', async () => {
		sync_spy.mockReset().mockResolvedValue(OK)

		await step_for(STAGE.SYNC).run(ARGS, { ...FRESH, is_dirty: true })
		await step_for(STAGE.SYNC).run(ARGS, FRESH)

		expect(sync_spy.mock.calls).toStrictEqual([
			[ISSUE, TITLE, true],
			[ISSUE, TITLE, false],
		])
	})
})

describe('run_ship_steps — the ship body draft after the merge', () => {
	// joshuafolkken/kit#4168: a draft left behind would hand a reopened issue's ship the old body.
	it('removes the ship body draft once the merge succeeded', async () => {
		followup_spy.mockResolvedValue(OK)

		await step_for(STAGE.FOLLOWUP).run(ARGS, FRESH)

		expect(remove_draft_spy).toHaveBeenCalledWith(ISSUE)
	})

	// joshuafolkken/kit#5765: a record left behind would hand a reopened issue's run the old findings.
	it('removes the investigation record once the merge succeeded', async () => {
		followup_spy.mockResolvedValue(OK)

		await step_for(STAGE.FOLLOWUP).run(ARGS, FRESH)

		expect(remove_record_spy).toHaveBeenCalledWith(ISSUE)
	})

	it('keeps the ship body draft and the investigation record when the merge stopped', async () => {
		followup_spy.mockResolvedValue(FAILED)

		expect(await step_for(STAGE.FOLLOWUP).run(ARGS, FRESH)).toBe(FAILED)
		expect(remove_draft_spy).not.toHaveBeenCalled()
		expect(remove_record_spy).not.toHaveBeenCalled()
	})
})
