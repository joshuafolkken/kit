import { run_handoff_launch } from '#scripts/run/handoff/run-handoff-launch'
import { run_ship_review } from '#scripts/run/ship/run-ship-review'
import { describe, expect, it } from 'vitest'
import { cost_audit_kind } from './cost-audit-kind'

const REVIEW_PROMPT = 'Run a /code-review of this checkout'
// joshuafolkken/kit#4863: the prompt `josh run:review` prints beside a brief file, which the brief no
// longer travels in.
const BRIEF_FILE_PROMPT = run_ship_review.round_one_opening('/briefs/brief.md', 'initial')
// joshuafolkken/kit#6898: a `josh run:handoff` child opens with its keyword, and the wording an earlier
// preamble used still names the same origin.
const HANDOFF_PROMPT = run_handoff_launch.prompt_of(
	{ kind: 'workflow', keyword: 'kickoff', line: 'kickoff new', brief_file: 'b' },
	'File the CSV export.',
	run_handoff_launch.scratch_directory('kickoff', 1),
)
const RETROSPECTIVE_HANDOFF_PROMPT = run_handoff_launch.prompt_of(
	{ kind: 'workflow', keyword: 'retrospective', line: 'retrospective', brief_file: 'b' },
	'Review the run.',
	run_handoff_launch.scratch_directory('retrospective', 1),
)
const KICKOFF_HANDOFF = 'handoff:kickoff'
const WAKE_PROMPT = 'backlogrun\nDriver handoff: Driver result: judge'
const CONVERSATION_PROMPT = 'Why is the CPU at 100%?'
const EARLIER_HANDOFF_PROMPT =
	'kickoff new\n\nHanded over by a consultation session through `josh run:handoff`; the brief below is what was agreed there.'

describe('cost_audit_kind.kind_of — the kind is read off the opening prompt', () => {
	it.each([
		[REVIEW_PROMPT, false, 'review'],
		[REVIEW_PROMPT, true, 'review'],
		[BRIEF_FILE_PROMPT, true, 'review'],
		['Investigate how the gate works', true, 'subagent'],
		['Resuming the lane child for issue #3923', false, 'resume'],
		[WAKE_PROMPT, false, 'wake'],
		// joshuafolkken/kit#5920: the `needs-human-review` section a hand-off carries names `/code-review`.
		[
			'backlogrun\nDriver handoff: Driver result: merge human-review #1\n/code-review',
			false,
			'wake',
		],
		['fullrun #3930', false, 'fullrun'],
		['backlogrun', false, 'backlogrun'],
		['kickoff #123', false, 'kickoff'],
		// joshuafolkken/kit#8891: a hand-off child is split by the keyword its prompt opens with.
		[HANDOFF_PROMPT, false, KICKOFF_HANDOFF],
		[EARLIER_HANDOFF_PROMPT, false, KICKOFF_HANDOFF],
		[`${HANDOFF_PROMPT}\nTighten the /code-review round cap.`, false, KICKOFF_HANDOFF],
		[RETROSPECTIVE_HANDOFF_PROMPT, false, 'handoff:retrospective'],
		['fullrun #5\n\nHanded over through `josh run:handoff`.', false, 'handoff:fullrun'],
		['Handed over through `josh run:handoff`.', false, 'handoff'],
		[CONVERSATION_PROMPT, false, cost_audit_kind.CONVERSATION],
		['', false, cost_audit_kind.CONVERSATION],
	])('reads %j (delegated: %s) as %s', (prompt, is_delegated, kind) => {
		expect(cost_audit_kind.kind_of(prompt, is_delegated)).toBe(kind)
	})
})

describe('cost_audit_kind.is_wake — only a supervisor wake carries the driver hand-off', () => {
	it.each([
		[WAKE_PROMPT, true],
		[CONVERSATION_PROMPT, false],
		['', false],
	])('reads %j as wake: %s', (prompt, expected) => {
		expect(cost_audit_kind.is_wake(prompt)).toBe(expected)
	})
})
