#!/usr/bin/env tsx
import { repo_party } from '#scripts/discovery/repo-party'
import { epic_parse } from '#scripts/epic/epic-parse'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { issue_number_shape } from '#scripts/issue/issue-number-shape'
import { issue_state } from '#scripts/issue/issue-state'
import { session_cite } from '#scripts/issue/session-cite'
import { cli_body } from '#scripts/josh/cli-body'
import { lane_paths } from '#scripts/lane/lane-paths'
import { cli_entry } from '#scripts/lib/cli-entry'
import { cli_flags } from '#scripts/lib/cli-flags'
import { error_text } from '#scripts/lib/error-message'

// `josh issue:close <N> --reason-file <path>` — closes an Issue whose measurement or decision is done
// as `completed`, once a person approved it (joshuafolkken/kit#10064): the reason comment first, then
// the close, through the shared `issue_close`, so the close never lands uncited. A close that fails
// after the comment landed leaves the Issue open with the comment; a rerun posts the reason again.
// `gh issue close` stays refused by `implementation-shell-deny.ts`, whose refusal names this command.
//
// It refuses with nothing written when the reason file is missing or empty, it runs inside a lane (a
// lane child exits through `run:park` / `issue:premise-unmet` / `issue:already-done`, never by closing
// its Issue as done), the Issue is already closed or its state was not read, or the write target
// (`GH_REPO`, else this checkout) is not known to be ours — a third-party tracker is Tier C.

const ARGV_OFFSET = 2
const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const USAGE = 'Usage: josh issue:close <issue-number> --reason-file <path>'
const OPTIONS = { 'reason-file': { type: 'string' } } as const

interface CloseRequest {
	issue_number: string
	reason: string
}

function parse_request(argv: ReadonlyArray<string>): CloseRequest | undefined {
	const parsed = cli_flags.arguments_of(argv, OPTIONS)
	if (parsed === undefined) return undefined
	const issue_number = issue_number_shape.single_of(parsed.positionals)
	const file_path = parsed.values['reason-file']
	if (issue_number === undefined || file_path === undefined) return undefined
	const reason = cli_body.read_file_or_stdin(file_path).trim()
	if (reason.length === 0) throw new Error(`Reason file is empty: ${file_path}`)

	return { issue_number, reason }
}

function resolve_request(argv: ReadonlyArray<string>): CloseRequest | undefined {
	try {
		const request = parse_request(argv)
		if (request === undefined) console.error(USAGE)

		return request
	} catch (error) {
		console.error(error_text.message_of(error))

		return undefined
	}
}

// Every owner the write could land on must be ours: one unread owner refuses like a third party.
function is_first_party_target(): boolean {
	const session_owner = repo_party.current_owner()
	const owners = repo_party.placeholder_owners()

	return (
		owners.length > 0 &&
		owners.every((owner) => repo_party.classify(session_owner, owner) === repo_party.FIRST_PARTY)
	)
}

async function state_refusal(issue_number: string): Promise<string | undefined> {
	const json = await git_gh_command.issue_get_state_and_relations(issue_number)
	const state = json === undefined ? undefined : issue_state.parse_issue_state(json)?.state
	if (state === undefined) return 'its state was not read'

	return epic_parse.is_state_closed(state) ? 'it is already closed' : undefined
}

async function refusal_of(issue_number: string): Promise<string | undefined> {
	if (lane_paths.lane_issue_of(process.cwd(), process.env) !== undefined) {
		return 'it runs inside a lane — a completed close is a person-approved step for the primary checkout, not a lane exit'
	}

	if (!is_first_party_target()) {
		return 'the target repository is not known to be ours — a third-party tracker is Tier C'
	}

	return await state_refusal(issue_number)
}

async function close(request: CloseRequest): Promise<number> {
	const cite = session_cite.issue(request.issue_number)
	const refusal = await refusal_of(request.issue_number)

	if (refusal !== undefined) {
		console.error(`Issue ${cite} not closed: ${refusal}; nothing written`)

		return FAILURE_EXIT_CODE
	}

	if (!(await git_gh_command.issue_close(request.issue_number, request.reason))) {
		console.error(`Issue ${cite} left open: the reason comment or the close failed`)

		return FAILURE_EXIT_CODE
	}

	console.info(`Issue ${cite} closed as completed`)

	return SUCCESS_EXIT_CODE
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
	const request = resolve_request(argv)

	return request === undefined ? FAILURE_EXIT_CODE : await close(request)
}

async function main(argv: ReadonlyArray<string>): Promise<void> {
	process.exitCode = await run(argv)
}

const issue_close_cli = { run }

if (cli_entry.is_main(import.meta.url)) await main(process.argv.slice(ARGV_OFFSET))

export { issue_close_cli }
