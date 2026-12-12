import { agent_session_role } from '#scripts/agent/agent-session-role'
import { inert_heredoc } from '#scripts/rules/inert-heredoc'

// joshuafolkken/kit#9539: the `pnpm josh` commands a role's instructions tell it to run pass the
// session-scope check, which cannot verify a heredoc's write targets. A reviewer is told to run
// `review:attest` (`.claude/agents/reviewer.md`, the attestation step) and `review:submit` (the
// findings step), and was refused for doing as told.
//
// The call is one of them and nothing else: an optional `cd <dir> &&`, plain words with no expansion,
// redirect, pipe or chain, and an optional quoted heredoc that ends the call (`inert-heredoc.ts`).
const REVIEWER_CALL =
	/^(?:cd [\w./@-]+ && )?pnpm josh review:(?:submit|attest)(?: [\w./@=:-]+)*(?: <<'\w+')?$/u

function is_reviewer_call(command: string): boolean {
	const head = inert_heredoc.head_of(command) ?? command

	return !head.includes('\n') && REVIEWER_CALL.test(head.trim())
}

function allows(command: string, source: Readonly<Record<string, string | undefined>>): boolean {
	return agent_session_role.is_reviewer(source) && is_reviewer_call(command)
}

const role_command = { allows }

export { role_command }
