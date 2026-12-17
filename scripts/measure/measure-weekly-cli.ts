#!/usr/bin/env tsx
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { git_gh_issue_write } from '#scripts/gh/git-gh-issue-write'
import { hook_ledger } from '#scripts/hooks/hook-ledger'
import { hook_ledger_read } from '#scripts/hooks/hook-ledger-read'
import { issue_cite } from '#scripts/issue/issue-cite'
import { issue_not_before } from '#scripts/issue/issue-not-before'
import { issue_not_before_label } from '#scripts/issue/issue-not-before-label'
import { issue_number_shape } from '#scripts/issue/issue-number-shape'
import { issue_read_cli } from '#scripts/issue/issue-read-cli'
import { role_rules_cli } from '#scripts/rules/role-rules-cli'
import { measure_weekly, type DatedBody, type WeeklyReport } from './measure-weekly'

// `josh measure:weekly <issue>` (joshuafolkken/kit#9568) — the standing weekly measurement Issue's
// run: one comment comparing the hook ledger's last 7 days with last week's and listing the prospects
// that fell short, then the body's start time moved a week on so the Issue waits again. It never
// closes the Issue.

const ARGV_OFFSET = 2
const USAGE = 'Usage: josh measure:weekly <issue>'
const NO_LEDGER = 'josh measure:weekly: no hook ledger outside a git repository'
const UNREADABLE = 'josh measure:weekly: could not read open issue'
const PERIOD_DAYS = 7
const MS_PER_DAY = 86_400_000
const OPEN_STATE = 'OPEN'
const RULE_VALUE_COMMAND = ['--silent', 'josh', 'rule:value']
const RULE_VALUE_BUFFER = 16_777_216
const ROLE_RULES_FAILED =
	'measure:weekly: the comment is posted and the Issue re-armed; role:rules failed — rerun only `pnpm josh role:rules`:'

interface WeeklyContext {
	now: Date
	directory: string | undefined
	rule_value: () => Promise<string>
	// `josh role:rules` (joshuafolkken/kit#9871), run after the comment; its exit is the run's.
	role_rules: () => Promise<number>
}

interface OpenIssue {
	body: string
	comments: ReadonlyArray<DatedBody>
}

async function read_rule_value(): Promise<string> {
	const { stdout } = await promisify(execFile)('pnpm', RULE_VALUE_COMMAND, {
		maxBuffer: RULE_VALUE_BUFFER,
	})

	return stdout
}

function default_context(): WeeklyContext {
	return {
		now: new Date(),
		directory: hook_ledger.ledger_directory(),
		rule_value: read_rule_value,
		role_rules: async () => await role_rules_cli.run([]),
	}
}

// Only trusted comments are read: a prospect or last week's counts is never taken from a stranger.
async function read_open(issue: string): Promise<OpenIssue | undefined> {
	const result = await issue_read_cli.read_issue(issue)

	if (result.kind !== 'issue' || result.content.fields.state !== OPEN_STATE) return undefined

	const comments = (result.content.comments ?? []).filter((comment) => comment.is_trusted === true)

	return { body: result.content.fields.body, comments }
}

async function report_of(
	open: OpenIssue,
	directory: string,
	context: WeeklyContext,
): Promise<WeeklyReport> {
	const [lines, rule_value] = await Promise.all([
		hook_ledger_read.read_lines(directory, PERIOD_DAYS, context.now),
		context.rule_value(),
	])

	return {
		date: context.now.toISOString().split('T', 1)[0] ?? '',
		counts: measure_weekly.counts_of(lines),
		previous: measure_weekly.previous_counts(open.comments),
		prospects: measure_weekly.prospects_of(open.comments, context.now),
		rule_value,
	}
}

// The start time a week on, and the `not-before` label put back now rather than at the next scan.
async function rearm(issue: string, body: string, now: Date): Promise<string> {
	const at_ms = now.getTime() + PERIOD_DAYS * MS_PER_DAY
	const next = issue_not_before.with_date(body, at_ms)

	await git_gh_issue_write.issue_edit_body(issue, next)
	await issue_not_before_label.sync([{ number: Number(issue), body: next }], now.getTime())

	return new Date(at_ms).toISOString()
}

function refused(message: string): number {
	console.error(message)

	return 1
}

// The comment is posted and the Issue re-armed before it, so a failure names the one step to rerun.
async function role_rules_after(context: WeeklyContext): Promise<number> {
	try {
		return await context.role_rules()
	} catch (error) {
		console.error(`${ROLE_RULES_FAILED} ${String(error)}`)

		return 1
	}
}

async function measure(issue: string, directory: string, context: WeeklyContext): Promise<number> {
	const open = await read_open(issue)

	if (open === undefined) return refused(`${UNREADABLE} ${issue_cite.plain_for('terminal', issue)}`)

	const comment = measure_weekly.comment_of(await report_of(open, directory, context))
	const url = await git_gh_issue_write.issue_comment(issue, comment)
	const next = await rearm(issue, open.body, context.now)

	console.info(`${url}\nnot before: ${next}`)

	return await role_rules_after(context)
}

async function run(
	argv: ReadonlyArray<string>,
	context: WeeklyContext = default_context(),
): Promise<number> {
	const issue = issue_number_shape.single_of(argv)

	if (issue === undefined) return refused(USAGE)
	if (context.directory === undefined) return refused(NO_LEDGER)

	return await measure(issue, context.directory, context)
}

async function main(argv: ReadonlyArray<string>): Promise<void> {
	process.exitCode = await run(argv)
}

const measure_weekly_cli = { run }

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(ARGV_OFFSET))

export { measure_weekly_cli }
export type { WeeklyContext }
