import { read_unwrapped } from '#scripts/document/ai-document-fixture'
import { time_transcript_line } from '#scripts/time-runtime/time-transcript-line'
import { describe, expect, it } from 'vitest'
import { delivered_rules } from './delivered-rules'
import { rule_list } from './rule-list'

// joshuafolkken/kit#1319: **the place a run is told to write was the place it was never told to
// read.** This repository records a Tier A decision, a dropped review finding, a split agreement and
// a batch decision's answer as Issue *comments*, while every `#N` entry point was told only to read the
// Issue. A body never says it has been superseded, so the mistake is silent: on
// joshuafolkken/kit#1304 neither review round, nor the verification gate, nor CI noticed that part of
// the work had been handed to joshuafolkken/kit#1307 seventeen minutes before implementation began.
//
// **The rule has two halves and both have to hold.** The procedure lives in the workflow skill,
// because a session that runs no hooks — Codex, Gemini CLI, Cursor, a Claude Code with the switch
// off — still owes the read; the delivered row makes it hard to walk past inside Claude Code. A
// suite over one half would let the other be reverted while this stayed green.
//
// Every marker is matched against `read_unwrapped`, so a hand-wrap moved by a formatter does not
// fail a test for a reason that has nothing to do with the rule.

const WORKFLOW_SKILL = '.claude/skills/workflow-commands/SKILL.md'
// joshuafolkken/kit#3174: the entry sequence `fullrun` and `halfrun` share lives in one file.
const ENTRY_SEQUENCE_SKILL = '.claude/skills/workflow-commands/entry-sequence.md'
const KICKOFF_SKILL = '.claude/skills/workflow-commands/kickoff.md'
const ISSUE_ROUTE = '…/issues/<N>'

const ENTRY_POINTS = [ENTRY_SEQUENCE_SKILL, KICKOFF_SKILL]

describe('`issue-comments.md` — the procedure every `#N` entry point owes', () => {
	it('leaves the SKILL.md stub pointing at the companion', () => {
		expect(read_unwrapped(WORKFLOW_SKILL)).toContain('issue-comments.md')
	})
})

describe('the `#N` entry points point at the procedure', () => {
	it.each(ENTRY_POINTS)('%s points at `issue-comments.md`', (document) => {
		expect(read_unwrapped(document)).toContain('`issue-comments.md`')
	})
})

describe('the delivered row that makes the step hard to walk past', () => {
	it('is enumerated, so the refusal has somewhere to come from', () => {
		expect(delivered_rules.DELIVERED_RULES.map((rule) => rule.id)).toContain('issue-comments')
	})

	// A read that already carries the comments must pass, or obeying the rule would wedge the run.
	it('fires on the body-only read and not on the read it asks for', () => {
		expect(delivered_rules.is_body_only_issue_read('gh issue view 1319')).toBe(true)
		expect(delivered_rules.is_body_only_issue_read('gh issue view 1319 --comments')).toBe(false)
	})

	it('pnpm josh rule:list documents the trigger', () => {
		expect(rule_list.render()).toContain(ISSUE_ROUTE)
	})

	// joshuafolkken/kit#3570: the refusal leads with the call that fixes it, the reason after, and the
	// label before the call keeps the guard attributed as itself rather than as `pnpm josh issue`.
	it('opens with the reissue command on its first line', () => {
		const [first_line] = delivered_rules.ISSUE_COMMENTS_REASON.split('\n', 1)

		expect(first_line).toBe('⛔ issue comments: pnpm josh issue:read <N>')
		expect(time_transcript_line.guard_from_refusal(delivered_rules.ISSUE_COMMENTS_REASON)).toBe(
			'issue comments',
		)
	})
})
