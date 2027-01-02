#!/usr/bin/env tsx
import { parseArgs } from 'node:util'
import { git_pr } from '#scripts/gh/git-pr'
import { hook_lap } from '#scripts/hooks/hook-lap'
import { cli_body } from '#scripts/josh/cli-body'
import { run_ship_lap } from '#scripts/run/ship/run-ship-lap'
import { test_red_commit } from '#scripts/test/test-red-commit'
import { git_branch } from './git-branch'
import { git_commit } from './git-commit'
import { git_error } from './git-error'
import { git_issue, type IssueInfo } from './git-issue'
import { git_preflight } from './git-preflight'
import { git_prompt, type WorkflowConfirmations } from './git-prompt'
import { git_push } from './git-push'
import { git_staging } from './git-staging'

// Each step is a lap under the ship's commit when the ship spawned this run (joshuafolkken/kit#5831).
const { GIT_STEP } = hook_lap

const SKIP_MESSAGES = {
	commit: '💡 Commit skipped.',
	push: '💡 Push skipped.',
	pr: '💡 PR skipped.',
} as const

function display_help(): void {
	console.info(`
🚀 Git Workflow Script

Usage:
  jf-git [issue] [suffix] [options]

Arguments:
  issue             Title and issue number (e.g., "feat: add login #42")
                    If provided, the script runs in non-interactive mode.
  suffix            Optional text to append to the commit message.
                    Multiple words are joined with spaces.

Options:
  --skip-commit     Skip the commit step.
  --skip-push       Skip the push step.
  --skip-pr         Skip the PR creation step.
  --body <text>     Extra text appended after "closes #N" in the PR body.
  --body-file <p>   Read that text from a file (\`-\` = stdin); use it when it holds a backtick or \`$\`.
  -y, --yes         Run non-interactively: skip confirmations and, when no issue
                    argument is given, derive the issue info from the current branch.
  -h, --help        Display this help message.

Examples:
  jf-git "fix: bug #12" --skip-pr
  jf-git "better auth #67" "fix ci"   # commit: "better auth #67 fix ci"
  jf-git -h
	`)
}

async function execute_commit_step(
	commit_message: string,
	confirmations: WorkflowConfirmations,
): Promise<void> {
	if (confirmations.commit) {
		await run_ship_lap.timed(GIT_STEP.COMMIT, async () => {
			await git_commit.commit(commit_message)
		})
	} else {
		console.info(SKIP_MESSAGES.commit)
	}
}

async function execute_push_step(confirmations: WorkflowConfirmations): Promise<void> {
	if (confirmations.push) {
		await run_ship_lap.timed(GIT_STEP.PUSH, async () => {
			await git_push.push()
		})
	} else {
		console.info(SKIP_MESSAGES.push)
	}
}

async function execute_pr_step(
	issue_info: IssueInfo,
	confirmations: WorkflowConfirmations,
	extra_body?: string,
): Promise<void> {
	if (confirmations.pr) {
		await run_ship_lap.timed(GIT_STEP.PR, async () => {
			await git_pr.create_with_issue_info(issue_info, extra_body)
		})
	} else {
		console.info(SKIP_MESSAGES.pr)
	}
}

async function run_workflow_steps(
	issue_info: IssueInfo,
	confirmations: WorkflowConfirmations,
	commit_message_override: string = issue_info.commit_message,
	extra_body?: string,
): Promise<void> {
	const commit_message = commit_message_override

	if (confirmations.commit) {
		await run_ship_lap.timed(GIT_STEP.TEST_RED, async () => {
			await test_red_commit.assert_reproduces(issue_info.number)
		})
	}

	await execute_commit_step(commit_message, confirmations)
	await execute_push_step(confirmations)
	await execute_pr_step(issue_info, confirmations, extra_body)
}

/* eslint-disable @typescript-eslint/naming-convention */
/* oxlint-disable kit/naming-convention */
interface CliArguments {
	values: {
		'skip-commit'?: boolean
		'skip-push'?: boolean
		'skip-pr'?: boolean
		yes?: boolean
		help?: boolean
		body?: string
		'body-file'?: string
	}
	positionals: Array<string>
}
/* oxlint-enable kit/naming-convention */
/* eslint-enable @typescript-eslint/naming-convention */

function parse_cli_arguments(): CliArguments {
	return parseArgs({
		options: {
			'skip-commit': { type: 'boolean' },
			'skip-push': { type: 'boolean' },
			'skip-pr': { type: 'boolean' },
			yes: { type: 'boolean', short: 'y' },
			help: { type: 'boolean', short: 'h' },
			body: { type: 'string' },
			'body-file': { type: 'string' },
		},
		allowPositionals: true,
	})
}

async function get_workflow_confirmations(
	is_non_interactive: boolean,
	values: CliArguments['values'],
): Promise<WorkflowConfirmations> {
	if (is_non_interactive) {
		return {
			commit: values['skip-commit'] !== true,
			push: values['skip-push'] !== true,
			pr: values['skip-pr'] !== true,
		}
	}

	return await git_prompt.confirm_workflow_steps()
}

// `-y`/`--yes` (or an absent TTY) means run unattended: use the --skip-* flags instead of
// prompting, and derive issue info from the branch when no issue argument was supplied.
function is_non_interactive_mode(
	has_issue_input: boolean,
	values: CliArguments['values'],
): boolean {
	return has_issue_input || values.yes === true || !process.stdin.isTTY
}

function parse_positionals(positionals: Array<string>): {
	cli_issue_input: string | undefined
	is_auto_mode: boolean
	commit_suffix: string | undefined
} {
	const [cli_issue_input, ...suffix_parts] = positionals

	return {
		cli_issue_input,
		is_auto_mode: cli_issue_input !== undefined,
		commit_suffix: suffix_parts.length > 0 ? suffix_parts.join(' ').trim() : undefined,
	}
}

async function prepare_issue_info(
	cli_issue_input: string | undefined,
	is_non_interactive: boolean,
): Promise<IssueInfo> {
	const current_branch = await git_branch.current()
	const issue_info = await git_issue.resolve_and_display({
		cli_input: cli_issue_input,
		current_branch,
		is_non_interactive,
	})
	const actual_branch = await git_branch.check_and_create_branch(
		current_branch,
		issue_info.branch_name,
	)

	return { ...issue_info, branch_name: actual_branch }
}

function build_commit_message(
	issue_info: IssueInfo,
	commit_suffix: string | undefined,
): string | undefined {
	if (commit_suffix === undefined || commit_suffix.length === 0) return undefined

	return `${issue_info.commit_message} ${commit_suffix}`
}

// The file form exists because the PR body now carries a live-execution evidence section of commands
// and their output — text an inline double-quoted `--body` would have the shell
// evaluate first. Resolved through `cli_body`, the shared reader every `*-file` flag uses.
function resolve_pr_body(values: CliArguments['values']): string | undefined {
	return cli_body.resolve({
		inline: values.body,
		file_path: values['body-file'],
		inline_flag: '--body',
		file_flag: '--body-file',
	})
}

async function execute_workflow(
	values: CliArguments['values'],
	positionals: Array<string>,
): Promise<void> {
	const { cli_issue_input, is_auto_mode, commit_suffix } = parse_positionals(positionals)
	const is_non_interactive = is_non_interactive_mode(is_auto_mode, values)

	// Unattended, nobody can fix a precondition between stages — so all are asked before staging.
	if (is_non_interactive) {
		await run_ship_lap.timed(GIT_STEP.PREFLIGHT, async () => {
			await git_preflight.check({
				cli_input: cli_issue_input,
				will_open_pr: values['skip-pr'] !== true,
			})
		})
	}

	await run_ship_lap.timed(GIT_STEP.STAGING, async () => {
		await git_staging.check_and_confirm_staging(values.yes === true)
	})

	const issue_info = await run_ship_lap.timed(
		GIT_STEP.ISSUE,
		async () => await prepare_issue_info(cli_issue_input, is_non_interactive),
	)
	const confirmations = await get_workflow_confirmations(is_non_interactive, values)
	const commit_message = build_commit_message(issue_info, commit_suffix)

	await run_workflow_steps(issue_info, confirmations, commit_message, resolve_pr_body(values))
}

async function main(): Promise<void> {
	const { values, positionals } = parse_cli_arguments()

	if (values.help === true) {
		display_help()

		return
	}

	await execute_workflow(values, positionals)
}

try {
	await main()
	console.info('')
} catch (error) {
	git_error.handle(error)
}

const git_workflow = {
	execute_workflow,
	parse_positionals,
	get_workflow_confirmations,
	prepare_issue_info,
	is_non_interactive_mode,
	resolve_pr_body,
}

export type { CliArguments }
export { git_workflow }
