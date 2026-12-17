import { rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { read_repo_file, RULE_DELIVERY_RATIONALE } from '#scripts/document/ai-document-fixture'
import { hook_context } from '#scripts/hooks/hook-context'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { time_transcript_line } from '#scripts/time-runtime/time-transcript-line'
import { temporary_directory } from '#tools/test/temporary-directory'
import { time_transcript_fixture } from '#tools/time/time-transcript-fixture'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { delivered_rules } from './delivered-rules'
import { rule_body_guard } from './rule-body-guard'
import { rule_list } from './rule-list'

// joshuafolkken/kit#2272: the residency questions have to be delivered at the edit that writes a rule
// into prose, and only there. This suite pins both halves — the append fires, and the three edits that
// are not an append (typo, link swap, deletion) stay silent, the wrong-turn firing `rule-delivery.md`
// calls worse than no hook.

const EDIT = 'Edit'
const WRITE = 'Write'
const BASH = 'Bash'
const RULE_ID = 'rule-body'
const NOW_MS = 1_700_000_000_000
const A_LATER_CALL_MS = NOW_MS + 60_000
const CLAUDE_PATH = '/repo/CLAUDE.md'
const SCRIPT_PATH = '/repo/scripts/foo.ts'
const NEW_PROMPT_PATH = '/repo/prompts/new-rule.md'

function empty_output(): string {
	return ''
}

const RULE_DELIVERY = 'prompts/collaboration-workflow/rule-delivery.md'
const RESIDENCY = 'prompts/collaboration-workflow/residency.md'
const FIRING_SUITE = 'scripts/rules/rule-body-guard.test.ts'
const ORACLE_LIST = 'oracle:list'
const RUN_STEP = 'run:step'
const REASON = rule_body_guard.RULE_BODY_REASON

// A full sentence of rule prose — past the threshold, so adding it is an append.
const RULE_SENTENCE =
	'A run that files a second Issue folds it into the first by default, ' +
	'and states the overage when it does not, so the backlog cannot grow two entries where one would do.'
// A link whose only change is the URL: stripped, the two read identically.
const LINK_OLD = 'See [docs](https://example.com/a) for the rule and its rationale.'
const LINK_NEW = 'See [docs](https://example.com/b) for the rule and its rationale.'
// A one-character typo fix on an existing line — the misspelling is the fixture, so it is ignored.
// cspell:ignore alwyas
const TYPO_OLD = 'The agent must alwyas read the comments before it implements the Issue.'
const TYPO_NEW = TYPO_OLD.replace('alwyas', 'always')

const make_directory = temporary_directory('suite')
const WORK_DIRECTORY = make_directory('rule-body-guard-')
const ENTRY_DIRECTORY = process.cwd()
const WRITTEN_TRANSCRIPTS = new Set<string>()

function edit_call(file_path: string, old_string: string, new_string: string): GuardedCall {
	return { name: EDIT, input: { file_path, old_string, new_string } }
}

function edit_payload(name: string, old_string: string, new_string: string, history = ''): string {
	const transcript = path.join(WORK_DIRECTORY, `${name}.jsonl`)

	writeFileSync(transcript, history)
	WRITTEN_TRANSCRIPTS.add(transcript)

	const tool_input = { file_path: CLAUDE_PATH, old_string, new_string }

	return JSON.stringify({
		hook_event_name: 'PreToolUse',
		transcript_path: transcript,
		tool_name: EDIT,
		tool_input,
	})
}

// A transcript tail carrying prior `pnpm josh oracle:list` / `pnpm josh run:step` calls — the record
// the placement stand-down reads. `run:step` takes an issue-number argument; `oracle:list` takes none.
const { BRANCH, josh_call_line } = time_transcript_fixture
const ORACLE_LIST_CALL = josh_call_line(1, BRANCH, 'pnpm josh oracle:list')
const RUN_STEP_CALL = josh_call_line(2, BRANCH, 'pnpm josh run:step 2324')

function placement_tail(): string {
	return [ORACLE_LIST_CALL, RUN_STEP_CALL].join('\n')
}

beforeEach(() => {
	process.env[delivered_rules.SWITCH_ENV_KEY] = ''
	Reflect.deleteProperty(process.env, lane_child_marker.KEY)
	process.chdir(WORK_DIRECTORY)
})

afterAll(() => {
	process.chdir(ENTRY_DIRECTORY)

	for (const transcript of WRITTEN_TRANSCRIPTS) {
		rmSync(delivered_rules.delivery_path(RULE_ID, transcript), { force: true })
	}
})

describe('is_rule_document', () => {
	it.each([
		[CLAUDE_PATH, true],
		['CLAUDE.md', true],
		['/repo/prompts/collaboration-workflow/residency.md', true],
		['/repo/.claude/skills/workflow-commands/SKILL.md', true],
		[SCRIPT_PATH, false],
		['/repo/docs/readme.md', false],
		['/repo/my-prompts/x.md', false],
	])('classifies %j as %s', (file_path, expected) => {
		expect(rule_body_guard.is_rule_document(file_path)).toBe(expected)
	})
})

describe('writes_rule_prose — the append fires, the three non-appends do not', () => {
	it('fires on an edit that appends a rule sentence to a rule document', () => {
		const call = edit_call(CLAUDE_PATH, '', `- **New rule.** ${RULE_SENTENCE}`)

		expect(rule_body_guard.writes_rule_prose(call)).toBe(true)
	})

	// A typo fix leaves the net length unchanged, so it is not an append.
	it('says nothing about a typo fix', () => {
		expect(rule_body_guard.writes_rule_prose(edit_call(CLAUDE_PATH, TYPO_OLD, TYPO_NEW))).toBe(
			false,
		)
	})

	// A link swap changes only the URL, which the prose measure strips from both sides.
	it('says nothing about a link swap', () => {
		const call = edit_call(CLAUDE_PATH, LINK_OLD, LINK_NEW)

		expect(rule_body_guard.writes_rule_prose(call)).toBe(false)
	})

	// A deletion removes prose, so the net addition is negative.
	it('says nothing about a deletion', () => {
		const call = edit_call(CLAUDE_PATH, RULE_SENTENCE, '')

		expect(rule_body_guard.writes_rule_prose(call)).toBe(false)
	})

	// The same append to a file that is not a rule document is out of scope.
	it('says nothing about an append to a non-rule file', () => {
		expect(rule_body_guard.writes_rule_prose(edit_call(SCRIPT_PATH, '', RULE_SENTENCE))).toBe(false)
	})

	// Only Edit and Write carry a file edit; a Bash call is never this rule's trigger.
	it('says nothing about a non-edit tool', () => {
		const call = { name: BASH, input: { command: RULE_SENTENCE } }

		expect(rule_body_guard.writes_rule_prose(call)).toBe(false)
	})
})

describe('writes_rule_prose — Write reads the existing file for its old text', () => {
	// A new file has no existing text, so its whole body is added.
	it('fires on a Write that creates a new rule document', () => {
		const call = { name: WRITE, input: { file_path: NEW_PROMPT_PATH, content: RULE_SENTENCE } }

		expect(rule_body_guard.writes_rule_prose(call, empty_output)).toBe(true)
	})

	// A rewrite that adds little over the existing text is not an append.
	it('says nothing about a Write that barely grows an existing file', () => {
		const call = {
			name: WRITE,
			input: { file_path: NEW_PROMPT_PATH, content: `${RULE_SENTENCE} X.` },
		}

		expect(rule_body_guard.writes_rule_prose(call, () => RULE_SENTENCE)).toBe(false)
	})
})

describe('delivered_rules.delivery — end to end through the enumeration', () => {
	it('delivers the rule on an edit that writes a rule into prose', () => {
		expect(delivered_rules.delivery(edit_payload('append', '', RULE_SENTENCE), NOW_MS)).toBe(REASON)
	})

	// Once per run: the second edit of the same run is not refused again.
	// Once per run let the reissued edit land with neither question answered (joshuafolkken/kit#2807).
	it('keeps refusing the reissued edit until both placement commands ran', () => {
		const payload = edit_payload('append-repeat', '', RULE_SENTENCE)

		expect(delivered_rules.delivery(payload, NOW_MS)).toBe(REASON)
		expect(delivered_rules.delivery(payload, A_LATER_CALL_MS)).toBe(REASON)
	})

	it('says nothing about a typo fix in a rule document', () => {
		expect(
			delivered_rules.delivery(edit_payload('typo', TYPO_OLD, TYPO_NEW), NOW_MS),
		).toBeUndefined()
	})

	it('says nothing when the switch is off', () => {
		process.env[delivered_rules.SWITCH_ENV_KEY] = 'off'

		expect(delivered_rules.delivery(edit_payload('off', '', RULE_SENTENCE), NOW_MS)).toBeUndefined()
	})

	// Exactly one enumeration row claims the edit, so no delivery is silently dropped.
	it('is claimed by exactly one rule in the enumeration', () => {
		const call = edit_call(CLAUDE_PATH, '', RULE_SENTENCE)
		const context = hook_context.from_process()
		const claiming = delivered_rules.DELIVERED_RULES.filter((rule) =>
			rule.is_trigger(call, context),
		)

		expect(claiming).toHaveLength(1)
	})
})

describe('delivered_rules.delivery — the placement-verdict stand-down (joshuafolkken/kit#2324)', () => {
	// Both placement oracles answered earlier in the run: the edit passes on the record, not the reminder.
	it('stands down once oracle:list and run:step are both on the tail', () => {
		const payload = edit_payload('answered', '', RULE_SENTENCE, placement_tail())

		expect(delivered_rules.delivery(payload, NOW_MS)).toBeUndefined()
	})

	// Only one answered: the record is incomplete, so the edit is still refused.
	it('still refuses when only oracle:list is on the tail', () => {
		const payload = edit_payload('half-answered', '', RULE_SENTENCE, ORACLE_LIST_CALL)

		expect(delivered_rules.delivery(payload, NOW_MS)).toBe(REASON)
	})
})

describe('answered_placement — read off the tail', () => {
	const CALL: GuardedCall = { name: EDIT, input: { file_path: CLAUDE_PATH } }

	it('is true when both placement oracles ran', () => {
		expect(rule_body_guard.answered_placement(placement_tail(), CALL)).toBe(true)
	})

	it('is false when neither ran', () => {
		expect(rule_body_guard.answered_placement('', CALL)).toBe(false)
	})

	it('accepts run:next as the ordering-question answer', () => {
		const run_next = josh_call_line(2, BRANCH, 'pnpm josh run:next 1')
		const tail = [ORACLE_LIST_CALL, run_next].join('\n')

		expect(rule_body_guard.answered_placement(tail, CALL)).toBe(true)
	})
})

describe('RULE_BODY_REASON — what the refusal states', () => {
	it.each([
		// Question 0 and the command that answers it.
		['question 0'],
		[`pnpm josh ${ORACLE_LIST}`],
		// The ordering question and the driver it names.
		['the ordering question'],
		[`pnpm josh ${RUN_STEP}`],
		// A no-filing producer has no Issue, so the driver answers `unknown` — still an answer.
		['ending in `unknown` is fine without an Issue'],
		// The criterion and the delivery enumeration, as pointers rather than restated procedure.
		[RESIDENCY],
		[RULE_DELIVERY],
		// That it repeats until both commands ran, and the reissue that lands the edit afterwards.
		['refused until both commands are on the transcript'],
		['reissue this'],
	])('carries %j', (marker) => {
		expect(REASON).toContain(marker)
	})

	// The ledger names a refusal by its opening up to the colon; the former opening still counts.
	it('opens with the rule name and keeps the former opening', () => {
		expect(REASON.startsWith('⛔ rule written into prose: ')).toBe(true)
		const former = rule_body_guard.ROW.former_reasons.map((reason) =>
			time_transcript_line.guard_from_refusal(reason),
		)

		expect(former).toStrictEqual([
			'rule written into prose (CLAUDE.md, `prompts/**`, skills). Answer question 0 (`pnpm josh oracle',
		])
	})
})

describe(`pnpm josh rule:list — the enumeration names this rule`, () => {
	const content = rule_list.render()

	it.each([EDIT, ORACLE_LIST])('states %j', (marker) => {
		expect(content).toContain(marker)
	})

	it('leaves the firing suite to the rationale', () => {
		expect(read_repo_file(RULE_DELIVERY_RATIONALE)).toContain(FIRING_SUITE)
	})
})

// joshuafolkken/kit#6973: the row is asked with the call alone, so the hook context never lands on
// the trigger's own `read` seam.
describe('the delivered rule-body row', () => {
	it('reads a new rule document through its own seam under a hook context', () => {
		const row = delivered_rules.DELIVERED_RULES.find((rule) => rule.id === RULE_ID)
		const call = { name: WRITE, input: { file_path: NEW_PROMPT_PATH, content: RULE_SENTENCE } }

		expect(row?.is_trigger(call, hook_context.from_process())).toBe(true)
	})
})

describe(`${RESIDENCY} — the single source of the criterion`, () => {
	const content = read_repo_file(RESIDENCY)

	// The reason points here for both questions; the doc has to carry the commands they name.
	it.each([ORACLE_LIST, RUN_STEP])('states %j', (marker) => {
		expect(content).toContain(marker)
	})
})
