import { lane_ledger } from '#scripts/lane/lane-ledger'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const josh_run_mock = vi.hoisted(() => vi.fn())
const evidence = vi.hoisted((): { value: string | undefined } => ({ value: undefined }))
const issue = vi.hoisted(() => ({ state: 'OPEN', is_human_review: false }))

vi.mock('#scripts/josh/josh-run', () => ({ josh_command: { josh_run: josh_run_mock } }))
vi.mock('#scripts/notify/telegram-notify', () => ({
	telegram_notify: { confirm: async () => true },
}))
vi.mock('#scripts/run/stage/run-stage-read', () => ({
	run_stage_read: {
		read_stage: async () => ({
			state: 'planned',
			prrun_token: undefined,
			evidence: evidence.value,
		}),
	},
}))
vi.mock('#scripts/issue/issue-watch', () => ({
	issue_watch: { record_baseline_here: async () => true },
}))
vi.mock('#scripts/lane/lane-child-marker', () => ({
	lane_child_marker: { is_child_of: () => false },
}))
vi.mock('#scripts/run/prep/run-prep-cli', () => ({
	run_prep_cli: {
		gather: async () => ({ content: { kind: 'ok', trust: { is_body_trusted: true } } }),
		to_parts: () => ({ state: issue, latest_scope: 'skip', evidence: evidence.value }),
	},
}))
vi.mock('#scripts/run/event/run-event-plan', () => ({ run_event_plan: { emit_plan: vi.fn() } }))
vi.mock('#scripts/run/entry/run-halfrun-resume', () => ({
	run_halfrun_resume: { is_pending: async () => false },
}))
vi.mock('#scripts/run/entry/run-prrun-resume', () => ({
	run_prrun_resume: { resume_token: async () => undefined },
}))
vi.mock('#scripts/run/step/run-step-progress', () => ({ run_step_progress: { record: vi.fn() } }))
vi.mock('./run-entry-adopt-branch', () => ({
	run_entry_adopt_branch: { synced: async () => undefined, carry_verdict: vi.fn() },
}))
vi.mock('./run-entry-spill', () => ({ run_entry_spill: { fit: () => '' } }))
vi.mock('./run-entry-sync', () => ({ run_entry_sync: { sync: async () => undefined } }))
vi.mock('#scripts/run/label/run-label', () => ({ run_label: { mark: async () => true } }))
vi.mock('#scripts/run/step/run-step-section', () => ({
	run_step_section: { print_section: () => 0, print_once: () => 0 },
}))

const { run_entry_cli } = await import('./run-entry-cli')
const ISSUE = '4156'
const OK = 0
const printed: Array<string> = []

beforeEach(() => {
	printed.length = 0
	vi.spyOn(lane_ledger, 'target').mockResolvedValue(undefined)
	Object.assign(issue, { state: 'OPEN', is_human_review: false })
	josh_run_mock
		.mockReset()
		.mockResolvedValueOnce({ code: OK, out: 'fresh' })
		.mockResolvedValueOnce({ code: OK, out: 'hold' })
		.mockResolvedValue({ code: OK, out: 'under' })
	vi.spyOn(console, 'info').mockImplementation((line: string) => {
		printed.push(line)
	})
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

async function enter(value: string | undefined): Promise<string> {
	evidence.value = value
	await run_entry_cli.run([ISSUE])

	return printed.join('\n')
}

// joshuafolkken/kit#9267: an entry without a cut goes on from where the checked tree stands.
describe('run_entry_cli — the worktree’s evidence', () => {
	it('answers gate on both the stage line and the verdict', async () => {
		const out = await enter('gate')

		expect(out).toContain('start: gate')
		expect(out).toContain('verdict: gate')
		expect(out).not.toContain('implement')
	})

	it('answers implement without evidence', async () => {
		const out = await enter(undefined)

		expect(out).toContain('start: implement')
		expect(out).toContain('verdict: implement')
	})

	it('lets a human review win over the evidence', async () => {
		issue.is_human_review = true

		expect(await enter('gate')).toContain('verdict: human-review')
	})

	it('lets a closed issue win over the evidence', async () => {
		issue.state = 'CLOSED'

		expect(await enter('gate')).toContain('verdict: already-done')
	})
})
