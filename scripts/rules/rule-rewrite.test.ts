import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { large_reads } from '#scripts/delegation/large-read-guard'
import type { HookContext } from '#scripts/hooks/hook-context'
import { hook_context_fixture } from '#tools/hooks/hook-context-fixture'
import { temporary_directory } from '#tools/test/temporary-directory'
import { time_transcript_fixture } from '#tools/time/time-transcript-fixture'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { agent_model } from './agent-model'
import { delivered_rules } from './delivered-rules'
import { hook_context_line } from './hook-context-line'
import { issue_comments } from './issue-comments'
import { lane_background } from './lane-background'
import { piped_verification } from './piped-verification'
import { poll_loop } from './poll-loop'
import { rule_rewrite } from './rule-rewrite'
import { rule_value_fixture } from './rule-value-fixture'

// The call a `PreToolUse` hook runs in place of a mechanically fixable refusal (joshuafolkken/kit#3920).
// The hook's envelope is pinned in `pretool-guard.test.ts`; this suite pins the input each row makes.

const BASH = 'Bash'
const BODY_READ = 'gh api repos/o/r/issues/7 --jq .body'
const COMMENTS_READ = 'gh api --paginate repos/o/r/issues/7/comments --jq'
const PIPED_LINT = 'pnpm josh lint:related 2>&1 | tail -5'
const DESCRIPTION = 'Read the Issue'
const TRANSCRIPT_FILE = 'transcript.jsonl'
const LINE_BYTES = 100
// Lines enough to pass the large-read budget, so a `limit` leaves some out.
const LARGE_LINES = Math.ceil(large_reads.LARGE_READ_BYTES / LINE_BYTES) + 1
const COMMENTS_TAIL = time_transcript_fixture.josh_call_line(
	0,
	time_transcript_fixture.BRANCH,
	`${COMMENTS_READ} .`,
)

function no_tail(): string {
	return ''
}

function comments_tail(): string {
	return COMMENTS_TAIL
}

const make_directory = temporary_directory()

function transcript(lines: ReadonlyArray<string>): string {
	const directory = make_directory('rule-rewrite-')
	const transcript_path = path.join(directory, TRANSCRIPT_FILE)

	writeFileSync(transcript_path, `${['{"type":"user"}', ...lines].join('\n')}\n`)

	return transcript_path
}

function bash_payload(command: string, transcript_path = transcript([])): string {
	return JSON.stringify({ tool_name: BASH, tool_input: { command }, transcript_path })
}

afterEach(() => {
	vi.unstubAllEnvs()
})

describe('issue_comments.comments_input', () => {
	it("prepends the same Issue's comments read, keeping the typed line last and the other fields", () => {
		const input = { command: BODY_READ, description: DESCRIPTION }
		const rewritten = issue_comments.comments_input({ name: BASH, input }, no_tail)

		expect(rewritten?.['description']).toBe(DESCRIPTION)
		expect(String(rewritten?.['command'])).toMatch(
			new RegExp(String.raw`^${COMMENTS_READ} .*\n${BODY_READ}$`, 'u'),
		)
	})

	it('rewrites nothing once the comments are on the tail', () => {
		const call = { name: BASH, input: { command: BODY_READ } }

		expect(issue_comments.comments_input(call, comments_tail)).toBeUndefined()
	})

	it('rewrites nothing for `gh issue view` or a non-Bash call', () => {
		const view = { name: BASH, input: { command: 'gh issue view 7' } }
		const read = { name: 'Read', input: { file_path: 'a.ts' } }

		expect(issue_comments.comments_input(view, no_tail)).toBeUndefined()
		expect(issue_comments.comments_input(read, no_tail)).toBeUndefined()
	})
})

describe('issue_comments.comments_input — where the line opens', () => {
	// A prepended read would run in another cwd than the body read, or run text that was only quoted.
	it.each([
		[`cd ../other && ${BODY_READ}`],
		[`(${BODY_READ})`],
		[`cat > f <<'EOF'\n${BODY_READ}\nEOF`],
		[`echo '${BODY_READ}'`],
	])('rewrites nothing for %j, which does not open with the body read', (command) => {
		expect(
			issue_comments.comments_input({ name: BASH, input: { command } }, no_tail),
		).toBeUndefined()
	})

	it('rewrites a line that opens with the body read and chains on', () => {
		const command = `${BODY_READ} && echo done`
		const rewritten = issue_comments.comments_input({ name: BASH, input: { command } }, no_tail)

		expect(String(rewritten?.['command'])).toMatch(
			new RegExp(String.raw`\n${BODY_READ} && echo done$`, 'u'),
		)
	})
})

describe('rule_rewrite.rewrite', () => {
	it('carries the rewritten input in the payload it returns', () => {
		const rewrite = rule_rewrite.rewrite(bash_payload(BODY_READ))

		expect(rewrite?.note).toBe(issue_comments.COMMENTS_NOTE)
		expect(JSON.parse(rewrite?.payload ?? '{}')).toMatchObject({ tool_input: rewrite?.input })
	})

	it('folds every rewriting row over one line, joining their notes in row order', () => {
		// An empty environment, so a run inside a lane child does not add the started-child timeout.
		const rewrite = rule_rewrite.rewrite(
			bash_payload(`${BODY_READ} && ${PIPED_LINT}`),
			hook_context_fixture.of(tmpdir(), {}),
		)

		expect(String(rewrite?.input['command'])).toContain(`(set -o pipefail; ${PIPED_LINT})`)
		expect(String(rewrite?.input['command'])).toContain(COMMENTS_READ)
		expect(rewrite?.note).toBe(
			`${issue_comments.COMMENTS_NOTE}\n\n${piped_verification.PIPEFAIL_NOTE}`,
		)
	})

	it('rewrites nothing once the comments read is on the transcript', () => {
		const transcript_path = transcript([COMMENTS_TAIL])

		expect(rule_rewrite.rewrite(bash_payload(BODY_READ, transcript_path))).toBeUndefined()
	})

	it('rewrites nothing while the rule guard is switched off', () => {
		vi.stubEnv(delivered_rules.SWITCH_ENV_KEY, 'off')

		expect(rule_rewrite.rewrite(bash_payload(BODY_READ))).toBeUndefined()
	})

	it('reads a transcript it cannot open as an empty tail rather than throwing', () => {
		const missing = path.join(tmpdir(), 'rule-rewrite-missing', TRANSCRIPT_FILE)

		expect(rule_rewrite.rewrite(bash_payload(BODY_READ, missing))?.note).toBe(
			issue_comments.COMMENTS_NOTE,
		)
	})
})

function large_read_payload(): { payload: string; context: HookContext } {
	const file_path = path.join(make_directory('rule-rewrite-large-'), 'large.md')

	writeFileSync(file_path, `${'x'.repeat(LINE_BYTES - 1)}\n`.repeat(LARGE_LINES))
	const payload = JSON.stringify({
		tool_name: 'Read',
		tool_input: { file_path },
		transcript_path: transcript([]),
	})

	return { payload, context: hook_context_fixture.of(path.dirname(file_path), {}) }
}

// joshuafolkken/kit#9535: the subagent rows reach the call through the fold; the large-read rewrite
// waits for the guards' verdict.
describe('rule_rewrite.rewrite — the subagent and large-read rewrites', () => {
	it('gives a general-purpose dispatch with no model the routine one', () => {
		const tool_input = { prompt: DESCRIPTION, subagent_type: 'general-purpose' }
		const payload = JSON.stringify({
			tool_name: 'Agent',
			tool_input,
			transcript_path: transcript([]),
		})
		const rewrite = rule_rewrite.rewrite(payload)

		expect(rewrite?.input).toEqual({ ...tool_input, model: agent_model.DEFAULT_MODEL })
		expect(rewrite?.note).toBe(agent_model.AGENT_MODEL_NOTE)
	})

	it('leaves a whole read of a large file whole for the guards to judge', () => {
		const { payload, context } = large_read_payload()

		expect(rule_rewrite.rewrite(payload, context)).toBeUndefined()
	})
})

// A started child's foreground josh check with no `timeout` runs with the harness maximum, so the
// harness never backgrounds it at 120 s and the child has no task to write a poll loop over.
describe('rule_rewrite.rewrite — the started-child check timeout', () => {
	const LANE_CHECK = 'pnpm josh run:chain 9958'

	it('gives a lane child’s untimed check `timeout: 600000` with the poll-loop note', () => {
		const context = hook_context_fixture.of(tmpdir(), { JOSH_LANE_CHILD: '9958' })
		const rewrite = rule_rewrite.rewrite(bash_payload(LANE_CHECK), context)

		expect(rewrite?.input).toEqual({
			command: LANE_CHECK,
			timeout: lane_background.FOREGROUND_TIMEOUT_MS,
		})
		expect(rewrite?.note).toBe(poll_loop.STARTED_CHILD_TIMEOUT_NOTE)
	})

	it('leaves the same check in an interactive session as typed', () => {
		const context = hook_context_fixture.of(tmpdir(), {})

		expect(rule_rewrite.rewrite(bash_payload(LANE_CHECK), context)).toBeUndefined()
	})
})

describe('rule_rewrite.after_verdict', () => {
	it('gives a whole read of a large file a limit', () => {
		const { payload, context } = large_read_payload()

		expect(rule_rewrite.after_verdict(payload, undefined, context)?.input).toHaveProperty('limit')
	})

	it("keeps the rows' rewrite and its note when no limit applies", () => {
		const rows = rule_rewrite.rewrite(bash_payload(BODY_READ))

		expect(rule_rewrite.after_verdict(rows?.payload ?? '', rows)).toStrictEqual(rows)
	})

	it("puts the large-read note after the rows' note", () => {
		const { payload, context } = large_read_payload()
		const rows = { payload, input: {}, note: DESCRIPTION }

		expect(rule_rewrite.after_verdict(payload, rows, context)?.note).toMatch(
			new RegExp(String.raw`^${DESCRIPTION}\n\nℹ large read`, 'u'),
		)
	})
})

function context_line(content: string): string {
	const attachment = { type: hook_context_line.HOOK_CONTEXT_TYPE, content: [content] }

	return JSON.stringify({ type: 'attachment', timestamp: rule_value_fixture.TIMESTAMP, attachment })
}

describe('rule_value.measure — a folded note', () => {
	it.each(['issue-comments', 'piped-verification'])('credits %s with its rewrite', (id) => {
		const note = rule_rewrite.rewrite(bash_payload(`${BODY_READ} && ${PIPED_LINT}`))?.note ?? ''
		const text = `${rule_value_fixture.session('ls')}\n${context_line(note)}`

		expect(rule_value_fixture.reading_for(id, [[text]]).rewrites).toBe(1)
	})
})
