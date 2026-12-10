import { json_value } from '#scripts/lib/json-value'
import { z } from 'zod'

// What a handed-off child said last, read back from its log: a Claude child's `result` event, a Codex
// child's last completed `agent_message`. The log is the child's stream, one JSON event per line, under
// the launcher's own header lines, which are not JSON and are passed over.

const CLAUDE_RESULT_SCHEMA = z.object({ type: z.literal('result'), result: z.string() })
const CODEX_MESSAGE_SCHEMA = z.object({
	type: z.literal('item.completed'),
	item: z.object({ type: z.literal('agent_message'), text: z.string() }),
})
// An Issue or a pull request, the two things a workflow creates and the brief asks the child to name.
const GITHUB_URL_PATTERN = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(?:issues|pull)\/\d+/gu
const ISSUE_PATH = '/issues/'

function message_of(line: string): string | undefined {
	const value = json_value.parse_or_undefined(line)

	return (
		CLAUDE_RESULT_SCHEMA.safeParse(value).data?.result ??
		CODEX_MESSAGE_SCHEMA.safeParse(value).data?.item.text
	)
}

function final_message(log: string): string | undefined {
	return log
		.split('\n')
		.map((line) => message_of(line))
		.findLast((message) => message !== undefined)
}

function github_urls(text: string): ReadonlyArray<string> {
	return [...new Set(text.match(GITHUB_URL_PATTERN))]
}

// Whether the message names a created Issue — a pull request URL alone does not.
function names_issue(message: string | undefined): boolean {
	if (message === undefined) return false

	return github_urls(message).some((url) => url.includes(ISSUE_PATH))
}

// A `kickoff new` child's work ends at its final message naming the filed Issue: the filing and the plan
// come before it, so the parent answers there and leaves the child's exit to it (joshuafolkken/kit#9616).
// Only Claude's `result` event is terminal: a Codex `agent_message` can come mid-run, so it never
// settles.
function settles(line: string): boolean {
	return names_issue(
		CLAUDE_RESULT_SCHEMA.safeParse(json_value.parse_or_undefined(line)).data?.result,
	)
}

const run_handoff_final = { final_message, github_urls, names_issue, settles }

export { run_handoff_final }
