import type { ReviewSlot } from '#scripts/review/review-attest'
import type { Emit } from '#scripts/review/review-brief-cli'
import type { InteractionReading, InteractionStatus } from '#scripts/review/review-interaction'
import { run_ship_review } from '#scripts/run/ship/run-ship-review'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_review } from './run-review'
import { run_review_cli } from './run-review-cli'

// joshuafolkken/kit#4802: where the interaction review is due and not yet recorded, `josh run:review`
// writes its brief after code's, so the child's round 1 reviews both and `josh ship` reruns neither.
// `--code-only` is the ship's own open, which mints the interaction brief itself.
//
// joshuafolkken/kit#4863: each brief goes to the file `josh ship` hands that slot's reviewer, and
// stdout carries only the paths, so the two briefs together never overrun the Bash output cap.

const { early_launch, early_prepare, early_push } = vi.hoisted(() => ({
	early_launch: vi.fn<(slots: number) => void>(),
	early_prepare: vi.fn<() => Promise<boolean>>(),
	early_push: vi.fn<(slots_argument?: string) => Promise<number>>(),
}))

const { branch, brief_run, brief_run_to, interaction_reading, launch_pinned } = vi.hoisted(() => ({
	branch: vi.fn<() => Promise<string>>(),
	brief_run: vi.fn<(argv: ReadonlyArray<string>) => Promise<number>>(),
	brief_run_to: vi.fn<(argv: ReadonlyArray<string>, emit: Emit) => Promise<number>>(),
	interaction_reading: vi.fn<(issue: number) => Promise<InteractionReading>>(),
	launch_pinned: vi.fn<(root: string, reason?: string) => { kind: string }>(),
}))

const { remove_stamp, write_text_stamp } = vi.hoisted(() => ({
	remove_stamp: vi.fn<(target: string) => void>(),
	write_text_stamp: vi.fn<(target: string, text: string) => string>(),
}))

const { is_low } = vi.hoisted(() => ({ is_low: vi.fn<() => Promise<boolean>>() }))

vi.mock('#scripts/review/review-level-here', () => ({
	review_level_here: { LOW_LINE: 'low: no review', is_low },
}))
vi.mock('#scripts/git/git-command', () => ({ git_command: { branch } }))
vi.mock('#scripts/josh/stamp-file', () => ({
	stamp_file: {
		read_stamp_text: () => undefined,
		remove_stamp,
		stamp_path: (prefix: string) => `/stamps/${prefix}`,
		write_text_stamp,
	},
}))
vi.mock('#scripts/lane/lane-session-broker', () => ({
	lane_session_broker: {
		review_paths: (_root: string, slot: ReviewSlot) => ({
			brief: `/briefs/brief-${slot}.md`,
			findings: `/briefs/findings-${slot}.txt`,
		}),
	},
}))
vi.mock('#scripts/review/review-brief-cli', () => ({
	review_brief_cli: { run: brief_run, run_to: brief_run_to, scoped_refusal: async () => undefined },
}))
vi.mock('#scripts/review/review-interaction', async (import_original) => {
	const { review_interaction } = await import_original<Record<'review_interaction', object>>()

	return { review_interaction: { ...review_interaction, reading: interaction_reading } }
})
// joshuafolkken/kit#4907: `run-review-early-push.test.ts` owns the commit and the push themselves.
vi.mock('./run-review-early-push', () => ({
	run_review_early_push: {
		PUSH_FLAG: '--push',
		launch: early_launch,
		prepare: early_prepare,
		push: early_push,
	},
}))
vi.mock('#scripts/gate/metrics-totals', () => ({
	metrics_totals: { totals_refusal: async () => undefined },
}))
vi.mock('./run-review-unplanned', () => ({
	run_review_unplanned: { refusal: async () => undefined },
}))
vi.mock('./run-review-join-read', () => ({ run_review_join_read: { mark_due: vi.fn() } }))
vi.mock('./run-review-pinned-steps', () => ({
	run_review_pinned_steps: { launch: launch_pinned, clear: vi.fn(), is_answered: () => false },
}))
vi.mock('./run-review-steps', () => ({
	run_review_steps: {
		launch_gate: () => ({ kind: 'launched' }),
		mark_gate_starting: vi.fn(async () => {
			await Promise.resolve()
		}),
		write_timing_start: vi.fn(),
		wait_for_gate_finish: async () => 'green',
	},
}))

const ISSUE = 4802
const LANE_BRANCH = `${String(ISSUE)}-lane`
const INTERACTION_FLAG = '--interaction'
const CODE_BRIEF = 'CODE BRIEF'
const INTERACTION_BRIEF = 'INTERACTION BRIEF'
const CODE_PATH = '/briefs/brief-code.md'
const INTERACTION_PATH = '/briefs/brief-interaction.md'
const CODE: ReviewSlot = 'code'
const INTERACTION: ReviewSlot = 'interaction'

function brief_lines(slot: ReviewSlot, brief: string): string {
	const opening = run_ship_review.round_one_opening(
		brief,
		slot === CODE ? 'initial' : 'interaction',
	)

	return `${slot} brief: ${brief}\n${slot} prompt: ${opening}\n`
}

const PATH_LINES = `${brief_lines(CODE, CODE_PATH)}${brief_lines(INTERACTION, INTERACTION_PATH)}`
const FAILURE_EXIT_CODE = 1
const UNPINNED_OK = '--unpinned-ok'
const REASON = 'a doc-only change'
const NOT_REQUIRED: InteractionStatus = 'not-required'
const INERT_LINE =
	'Interaction review not due: every run-tooling path … unchanged: scripts/run/x.ts'

const output = { stdout: [] as Array<string>, stderr: [] as Array<string> }

function capture(sink: Array<string>): (chunk: string | Uint8Array) => boolean {
	return (chunk) => {
		sink.push(String(chunk))

		return true
	}
}

function brief_of(argv: ReadonlyArray<string>): string {
	return argv.includes(INTERACTION_FLAG) ? INTERACTION_BRIEF : CODE_BRIEF
}

beforeEach(() => {
	output.stdout = []
	output.stderr = []
	branch.mockResolvedValue(LANE_BRANCH)
	interaction_reading.mockReset().mockResolvedValue({ status: 'missing' })
	launch_pinned.mockReset().mockReturnValue({ kind: 'launched' })
	write_text_stamp.mockReset()
	brief_run.mockReset().mockImplementation(async (argv) => {
		process.stdout.write(`${brief_of(argv)}\n`)

		return 0
	})
	brief_run_to.mockReset().mockImplementation(async (argv, emit) => {
		emit(brief_of(argv))

		return 0
	})
	vi.spyOn(process.stdout, 'write').mockImplementation(capture(output.stdout))
	vi.spyOn(process.stderr, 'write').mockImplementation(capture(output.stderr))
})

beforeEach(() => {
	early_launch.mockReset()
	early_prepare.mockReset().mockResolvedValue(false)
	remove_stamp.mockReset()
	is_low.mockReset().mockResolvedValue(false)
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run:review with a full-change final brief', () => {
	it('hands a full-change final brief a read-only final opening', async () => {
		brief_run_to.mockImplementationOnce(async (_argv, emit) => {
			emit('medium\nReview round: 2 — final, whole change, read only.')

			return 0
		})

		expect(await run_review_cli.run([])).toBe(0)
		expect(output.stdout.join('')).toContain(run_ship_review.final_opening(CODE_PATH))
	})
})

describe('run:review at level `low`', () => {
	it('opens no brief, reads no interaction status and prints the no-reviewer hint', async () => {
		is_low.mockResolvedValue(true)

		expect(await run_review_cli.run([])).toBe(0)
		expect(brief_run_to).not.toHaveBeenCalled()
		expect(interaction_reading).not.toHaveBeenCalled()
		expect(output.stderr.join('')).toContain('low: no review — no reviewer to launch')
	})

	it('still prints code’s brief for the ship’s own --code-only open', async () => {
		is_low.mockResolvedValue(true)

		expect(await run_review_cli.run(['--code-only'])).toBe(0)
		expect(brief_run).toHaveBeenCalledWith([])
		expect(is_low).not.toHaveBeenCalled()
	})
})

describe('run:review where the interaction review is due', () => {
	it('writes code’s brief, then the interaction brief, to their files, and the two-reviewer hint', async () => {
		expect(await run_review_cli.run([])).toBe(0)
		expect(interaction_reading).toHaveBeenCalledWith(ISSUE)
		expect(brief_run_to.mock.calls.map(([argv]) => argv)).toStrictEqual([[], [INTERACTION_FLAG]])
		expect(write_text_stamp.mock.calls).toStrictEqual([
			[CODE_PATH, `${CODE_BRIEF}\n`],
			[INTERACTION_PATH, `${INTERACTION_BRIEF}\n`],
		])
		expect(output.stderr.join('')).toContain(run_review_cli.INTERACTION_HINT)
	})

	it('opens no interaction brief after a code brief that refused, and prints no hint', async () => {
		brief_run_to.mockResolvedValue(FAILURE_EXIT_CODE)

		expect(await run_review_cli.run([])).toBe(FAILURE_EXIT_CODE)
		expect(brief_run_to).toHaveBeenCalledOnce()
		expect(write_text_stamp).not.toHaveBeenCalled()
		expect(output.stderr.join('')).not.toContain(run_review_cli.JOIN_HINT)
	})

	it('returns the interaction brief’s refusal, with no hint and no interaction file', async () => {
		brief_run_to.mockImplementation(async (argv) => (argv.includes(INTERACTION_FLAG) ? 1 : 0))

		expect(await run_review_cli.run([])).toBe(FAILURE_EXIT_CODE)
		expect(write_text_stamp.mock.calls.map(([target]) => target)).toStrictEqual([CODE_PATH])
		expect(output.stderr.join('')).not.toContain(run_review_cli.JOIN_HINT)
	})

	it('writes both briefs unchanged under --unpinned-ok, its reason riding on the launch', async () => {
		expect(await run_review_cli.run([UNPINNED_OK, REASON])).toBe(0)
		expect(launch_pinned.mock.lastCall?.slice(0, 2)).toStrictEqual([expect.any(String), REASON])
		expect(output.stdout.join('')).toBe(PATH_LINES)
	})
})

// joshuafolkken/kit#5549: a reviewer that ends without `review:submit` must leave
// `review:record --from-slot` nothing to record, not the previous round's findings.
describe('run:review and the review:submit slots', () => {
	it('clears each briefed slot’s findings so --from-slot never records a stale round', async () => {
		expect(await run_review_cli.run([])).toBe(0)
		expect(remove_stamp.mock.calls.filter(([file]) => file.startsWith('/briefs/'))).toStrictEqual([
			['/briefs/findings-code.txt'],
			['/briefs/findings-interaction.txt'],
		])
	})
})

describe('run:review stdout', () => {
	it('carries only the two paths, however long the briefs are', async () => {
		const long_brief = 'x'.repeat(run_review.CODE_ONLY_FLAG.length * ISSUE)

		brief_run_to.mockImplementation(async (_argv, emit) => {
			emit(long_brief)

			return 0
		})

		expect(await run_review_cli.run([])).toBe(0)
		expect(output.stdout.join('')).toBe(PATH_LINES)
		expect(write_text_stamp.mock.calls.map(([, text]) => text)).toStrictEqual([
			`${long_brief}\n`,
			`${long_brief}\n`,
		])
	})
})

// joshuafolkken/kit#5656: a due change whose every due path is inert opens no interaction brief.
describe('run:review over an inert due change', () => {
	it('writes only code’s brief, printing why the interaction review is not due', async () => {
		interaction_reading.mockResolvedValue({ status: NOT_REQUIRED, inert_line: INERT_LINE })

		expect(await run_review_cli.run([])).toBe(0)
		expect(brief_run_to.mock.calls.map(([argv]) => argv)).toStrictEqual([[]])
		expect(output.stderr.join('')).toContain(`${INERT_LINE}\n`)
		expect(output.stderr.join('')).not.toContain(run_review_cli.INTERACTION_HINT)
	})

	it('prints no inert line where the interaction review is due', async () => {
		expect(await run_review_cli.run([])).toBe(0)
		expect(brief_run_to.mock.calls.map(([argv]) => argv)).toStrictEqual([[], [INTERACTION_FLAG]])
		expect(output.stderr.join('')).not.toContain('Interaction review not due')
	})
})

describe('run:review that briefs code alone', () => {
	it.each<InteractionStatus>([NOT_REQUIRED, 'ok'])(
		'writes only code’s brief when the interaction review is %s',
		async (status) => {
			interaction_reading.mockResolvedValue({ status })

			expect(await run_review_cli.run([])).toBe(0)
			expect(brief_run_to.mock.calls.map(([argv]) => argv)).toStrictEqual([[]])
			expect(output.stdout.join('')).toBe(brief_lines(CODE, CODE_PATH))
			expect(output.stderr.join('')).not.toContain(run_review_cli.INTERACTION_HINT)
		},
	)

	it('writes only code’s brief on a branch that names no issue', async () => {
		branch.mockResolvedValue('main')

		expect(await run_review_cli.run([])).toBe(0)
		expect(interaction_reading).not.toHaveBeenCalled()
		expect(brief_run_to.mock.calls.map(([argv]) => argv)).toStrictEqual([[]])
	})

	it('prints code’s brief on stdout under --code-only, the ship’s own open, writing no file', async () => {
		expect(await run_review_cli.run([run_review.CODE_ONLY_FLAG])).toBe(0)
		expect(branch).not.toHaveBeenCalled()
		expect(brief_run.mock.calls).toStrictEqual([[[]]])
		expect(write_text_stamp).not.toHaveBeenCalled()
		expect(output.stdout.join('')).toBe(`${CODE_BRIEF}\n`)
	})

	it('accepts --unpinned-ok after --code-only, with code’s brief and the reason on the launch', async () => {
		expect(await run_review_cli.run([run_review.CODE_ONLY_FLAG, UNPINNED_OK, REASON])).toBe(0)
		expect(brief_run.mock.calls).toStrictEqual([[[]]])
		expect(launch_pinned.mock.lastCall?.slice(0, 2)).toStrictEqual([expect.any(String), REASON])
		expect(output.stdout.join('')).toBe(`${CODE_BRIEF}\n`)
	})

	it('refuses an argument after --code-only that is not --unpinned-ok', async () => {
		expect(await run_review_cli.run([run_review.CODE_ONLY_FLAG, '--join'])).toBe(FAILURE_EXIT_CODE)
		expect(brief_run).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#4907: the push waits on the gate this pair launched, so it follows a written brief.
describe('run:review early push with multiple slots', () => {
	it('launches after both due briefs are written for the same prepared tree', async () => {
		early_prepare.mockResolvedValue(true)

		expect(await run_review_cli.run([])).toBe(0)
		expect(early_prepare).toHaveBeenCalledWith({
			is_code_only: false,
			is_low: false,
			slots: [CODE, INTERACTION],
		})
		expect(write_text_stamp.mock.calls.map(([target]) => target)).toStrictEqual([
			CODE_PATH,
			INTERACTION_PATH,
		])
		expect(early_launch).toHaveBeenCalledExactlyOnceWith(2)
		expect(early_launch.mock.invocationCallOrder[0]).toBeGreaterThan(
			write_text_stamp.mock.invocationCallOrder[1] ?? 0,
		)
	})

	it('launches nothing when the second due brief refuses', async () => {
		early_prepare.mockResolvedValue(true)
		brief_run_to.mockResolvedValueOnce(0).mockResolvedValueOnce(FAILURE_EXIT_CODE)

		expect(await run_review_cli.run([])).toBe(FAILURE_EXIT_CODE)
		expect(write_text_stamp.mock.calls.map(([target]) => target)).toStrictEqual([CODE_PATH])
		expect(early_launch).not.toHaveBeenCalled()
	})
})

describe('run:review early push', () => {
	it('launches the early push after a written brief, when the open prepared one', async () => {
		interaction_reading.mockResolvedValue({ status: 'ok' })
		early_prepare.mockResolvedValue(true)

		expect(await run_review_cli.run([])).toBe(0)
		expect(early_launch).toHaveBeenCalledOnce()
	})

	it('launches no early push after a brief that refused', async () => {
		early_prepare.mockResolvedValue(true)
		brief_run_to.mockResolvedValue(FAILURE_EXIT_CODE)

		expect(await run_review_cli.run([])).toBe(FAILURE_EXIT_CODE)
		expect(early_launch).not.toHaveBeenCalled()
	})

	it('runs the push alone under --push', async () => {
		early_push.mockResolvedValue(0)

		expect(await run_review_cli.run(['--push'])).toBe(0)
		expect(early_push).toHaveBeenCalledOnce()
		expect(brief_run_to).not.toHaveBeenCalled()
	})

	it('forwards the slot count after --push to the push', async () => {
		early_push.mockResolvedValue(0)

		expect(await run_review_cli.run(['--push', '2'])).toBe(0)
		expect(early_push).toHaveBeenCalledExactlyOnceWith('2')
	})
})
