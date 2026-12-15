#!/usr/bin/env tsx
import { fileURLToPath } from 'node:url'
import { transcript_cwd } from '#scripts/cost-runtime/transcript-cwd'
import { cli_flags } from '#scripts/lib/cli-flags'
import { cost_run_report } from '#tools/cost/cost-run-report'
import { cost_run_tree, type RunTree } from '#tools/cost/cost-run-tree'
import { time_role_waits, type RoleWaits } from './time-role-waits'
import { time_run_state } from './time-run-state'
import { time_run_state_collect } from './time-run-state-collect'

// `josh time` — where a run's wall clock went, read from Claude Code's own session transcripts and,
// for the part no transcript records, from GitHub.
//
// The wall-clock sibling of `josh cost`: same files, same discovery, the other axis. Discovery and
// reading come from `cost-transcript.ts` unchanged — a second copy of the slug rule is how one of
// the two commands quietly stops finding a project's transcripts.
//
// **Two trees, one report.** The default is the run tree; `--session <id>` reads one session and
// the units it delegated instead — a no-filing session and its producers, which run beside other
// sessions and so cannot be told apart inside the run their start falls in. The other retired report
// scopes (`--epic` / `--last` / `--period` / `--issue`) and the `--instructions` / `--top`
// modifiers stay retired; `--run` names the default tree explicitly, while `--json` shapes it,
// `--path` redirects the read and `--split-at` compares it by role before and after one instant.

const ARGV_OFFSET = 2
const FAILURE_EXIT_CODE = 1
const OK_EXIT_CODE = 0
const JSON_INDENT = 2
const USAGE =
	'Usage: josh time [--run | --session <id>] [--json] [--path <dir>] [--split-at <ISO time>]'

interface Options {
	is_json: boolean
	// The instant to split the tree at for a before/after comparison by role (e.g. a merge time), or
	// `undefined` for the tree alone.
	split_at_ms: number | undefined
	// The target project whose transcripts to read, or `undefined` for this process's own working
	// directory. From the kit checkout, `--path <dir>` points the read at
	// another project's transcripts, history and config.
	path: string | undefined
	// The session whose own transcript and delegated units make the tree, or `undefined` for the run
	// tree.
	session_id: string | undefined
}

const PARSE_ARGS_OPTIONS = {
	json: { type: 'boolean', default: false },
	run: { type: 'boolean', default: false },
	path: { type: 'string' },
	session: { type: 'string' },
	'split-at': { type: 'string' },
} as const

// `NaN` is an unparseable instant, kept apart from `undefined` (none named) so it can be refused.
function parse_instant(text: string | undefined): number | undefined {
	return text === undefined ? undefined : Date.parse(text)
}

function names_both_trees(is_run: boolean, session_id: string | undefined): boolean {
	return is_run && session_id !== undefined
}

// An unknown flag is a refusal rather than a default: a misspelled or retired flag, `--run` beside
// `--session`, or an instant that does not parse, must not quietly report a tree as though the
// mistake had been understood.
function parse_options(argv: ReadonlyArray<string>): Options | undefined {
	const values = cli_flags.values_of(argv, PARSE_ARGS_OPTIONS)

	if (values === undefined) return undefined

	const split_at_ms = parse_instant(values['split-at'])

	if (Number.isNaN(split_at_ms) || names_both_trees(values.run, values.session)) return undefined

	return { is_json: values.json, path: values.path, split_at_ms, session_id: values.session }
}

// The lines the report leads with. The run tree leads with the run state this checkout is carrying,
// read from the `run:carry` / `run:wake` records so a stopped run is surfaced at the front rather
// than buried; a session tree names its session instead. Text only — `--json` prints the record
// alone.
async function lead_lines(cwd: string, options: Options): Promise<Array<string>> {
	if (options.is_json) return []
	if (options.session_id !== undefined) return [`session tree: ${options.session_id}`]

	const facts = await time_run_state_collect.read_facts(cwd, Date.now())

	return [...time_run_state.lead_lines(facts)]
}

function load_tree(cwd: string, session_id: string | undefined): RunTree | undefined {
	if (session_id === undefined) return cost_run_tree.load(cwd, undefined)

	return cost_run_tree.load_session(cwd, session_id)
}

// The tree report is `cost-run-report.ts`'s, kept for `josh time` after `josh cost`'s readerless
// run-tree scopes were retired (#2016). A session tree adds the wait split by role; the run tree
// does not, because the split parses every transcript a second time and the run tree is the whole store.
function role_waits_of(tree: RunTree, options: Options): Array<RoleWaits> | undefined {
	return options.session_id === undefined ? undefined : time_role_waits.build(tree)
}

function report_text(tree: RunTree, options: Options, lead: ReadonlyArray<string>): string {
	const report = cost_run_report.build(
		tree.run_count,
		tree.unattributed_count,
		tree.nodes,
		options.split_at_ms,
	)
	const role_waits = role_waits_of(tree, options)

	if (options.is_json) return JSON.stringify({ ...report, role_waits }, undefined, JSON_INDENT)

	const waits = role_waits === undefined ? [] : time_role_waits.format_lines(role_waits)

	return [cost_run_report.format_report(report, lead), ...waits].join('\n')
}

function report_missing(cwd: string, session_id: string | undefined): number {
	if (session_id === undefined) return cost_run_report.report_empty(cwd)

	console.error(`josh time: no transcript of session ${session_id} was found`)

	return FAILURE_EXIT_CODE
}

async function run_tree(cwd: string, options: Options): Promise<number> {
	const tree = load_tree(cwd, options.session_id)

	if (tree === undefined) return report_missing(cwd, options.session_id)

	console.info(report_text(tree, options, await lead_lines(cwd, options)))

	return OK_EXIT_CODE
}

// **The default is this process's own working directory.** A dispatched lane child writes its
// transcript under the lane's own slug, which is all a lane searches; `--path <dir>` reads the target project instead of the process cwd.
async function run(argv: ReadonlyArray<string>, cwd: string = process.cwd()): Promise<number> {
	const options = parse_options(argv)

	if (options === undefined) {
		console.error(USAGE)

		return FAILURE_EXIT_CODE
	}

	return await run_tree(transcript_cwd.resolve(options.path, cwd), options)
}

// `process.exitCode` rather than `process.exit()`: the report is written with `console.info`, and
// `process.exit()` tears the process down before a pipe has drained — the same idiom, for the same
// reason, as `scripts/cost-runtime/cost-main.ts`.
async function main(argv: ReadonlyArray<string>): Promise<void> {
	process.exitCode = await run(argv)
}

const time_cli = {
	USAGE,
	parse_options,
	run,
}

if (process.argv[1] === fileURLToPath(import.meta.url)) void main(process.argv.slice(ARGV_OFFSET))

export type { Options }
export { time_cli }
