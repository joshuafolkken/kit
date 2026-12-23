#!/usr/bin/env tsx
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { base_tree } from '#scripts/git/base-tree'
import { change_base } from '#scripts/git/change-base'
import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { cli_entry } from '#scripts/lib/cli-entry'
import { cli_flags } from '#scripts/lib/cli-flags'
import { COMMAND_TIMEOUT_MS } from '#scripts/lib/timeouts'
import { observation_ledger_home } from '#scripts/observations/observation-ledger-home'
import type { Hunk } from '#scripts/test/test-pinned-logic'
import { execa } from 'execa'
import { prose_stale_read } from './prose-stale-read'
import { prose_stale_scan } from './prose-stale-scan'
import { review_finding_ledger } from './review-finding-ledger'
import { review_interaction } from './review-interaction'
import { review_level_here } from './review-level-here'
import { review_record_store, type RecordKey } from './review-record-store'
import { review_untouched_readers } from './review-untouched-readers'
import { selfcheck_commands, type ProbeResult, type Runner } from './selfcheck-commands'
import { selfcheck_dismiss, type Dismissal } from './selfcheck-dismiss'
import { selfcheck_report, type Sections } from './selfcheck-report'

// `josh review:selfcheck` — the self-check's questions 2, 4 and 10 (`prompts/review.md`) in one call
// (joshuafolkken/kit#5540): `prose:stale`'s scan, the readers outside the diff `review:brief` lists, and
// each `pnpm josh …` an added line writes run in a scratch worktree at HEAD with the change copied in.
// The diff runs from the change base to the working tree; an untracked file counts as wholly added.
// Exit 0 pass, 1 a stale mention or a failed command, 2 when the base or a search could not be read.

const USAGE =
	'Usage: josh review:selfcheck [--interaction-answered] [--dismiss <path>:<line>[:<word>]=<reason>]...'
const ANSWERED_FLAG = '--interaction-answered'
const NO_KEY = 'review:selfcheck: detached HEAD — no branch to record under, so nothing is recorded'
const NOT_A_VERDICT =
	' (no issue branch: `wip:verdict` still needs the attested interaction review)'
const NO_BASE = 'review:selfcheck: no change base — fetch the default branch, then re-run'
const TREE_PREFIX = 'josh-selfcheck-'
// The parent `pnpm josh` run's own script context, which would pin the child to the lane's root.
const INHERITED_SCRIPT_KEY = /^(?:npm_|INIT_CWD$|PNPM_SCRIPT_SRC_DIR$)/u
// `process.argv` holds the runtime and the script before the command's own arguments.
const FIRST_ARGUMENT = 2

// `--dismiss` and its value.
const DISMISS_ARITY = 2

interface Options {
	is_answered: boolean
	dismissals: Array<Dismissal>
}

async function untracked_hunks(root: string): Promise<Array<Hunk>> {
	const listed = await git_spawn.read(['-C', root, 'ls-files', '--others', '--exclude-standard'])
	const files = listed.split('\n').filter((file) => file !== '')

	return await Promise.all(
		files.map(async (file) => {
			const text = await readFile(path.join(root, file), 'utf8')
			const new_lines = text.split('\n')

			return { file, new_start: 1, new_count: new_lines.length, old_lines: [], new_lines }
		}),
	)
}

async function change_hunks(root: string, base: string): Promise<Array<Hunk>> {
	return [...(await prose_stale_read.read_hunks(root, base)), ...(await untracked_hunks(root))]
}

function child_environment(): NodeJS.ProcessEnv {
	const entries = Object.entries(process.env).filter(([key]) => !INHERITED_SCRIPT_KEY.test(key))

	return Object.fromEntries(entries)
}

async function exec(args: ReadonlyArray<string>, cwd: string): Promise<ProbeResult> {
	const result = await execa('pnpm', ['josh', ...args], {
		cwd,
		input: '',
		all: true,
		reject: false,
		extendEnv: false,
		env: child_environment(),
		timeout: COMMAND_TIMEOUT_MS,
	})

	return { exit_code: result.timedOut ? undefined : result.exitCode, output: result.all }
}

function runner_in(tree: string): Runner {
	return {
		tree,
		exec,
		is_path: (argument) =>
			/[./]/u.test(argument) && !argument.startsWith('-') && existsSync(path.join(tree, argument)),
	}
}

// The scratch tree is a worktree at HEAD with every changed file copied in; it is removed after.
async function run_commands(
	root: string,
	hunks: ReadonlyArray<Hunk>,
): Promise<Sections['commands']> {
	const commands = selfcheck_commands.extract(hunks)

	if (commands.length === 0) return { lines: [], failed: 0 }

	const present = [...new Set(hunks.map((hunk) => hunk.file))].filter((file) =>
		existsSync(path.join(root, file)),
	)

	return await base_tree.with_tree(TREE_PREFIX, 'HEAD', async ({ tree }) => {
		await base_tree.copy_in(tree, present)

		return await selfcheck_commands.run(commands, runner_in(tree))
	})
}

async function sections(root: string, base: string): Promise<Sections> {
	const hunks = await change_hunks(root, base)
	const paths = [...new Set(hunks.map((hunk) => hunk.file))]
	const stale = prose_stale_scan.report(await prose_stale_read.references(root, hunks))
	const readers = await review_untouched_readers.read({ root, base, paths })
	const interaction = review_interaction.due_paths(paths, root)

	return { stale, readers, interaction, commands: await run_commands(root, hunks) }
}

function refuse(message: string): number {
	console.error(message)

	return selfcheck_report.FAILED_EXIT
}

async function read_key(): Promise<RecordKey | undefined> {
	return review_record_store.key_of_branch(await git_command.branch())
}

// **`--interaction-answered` records the q4 interaction answers as the branch's `- ri:none` round**
// (joshuafolkken/kit#5832), so `review_interaction.status` answers `ok` and neither `run:review` nor the
// ship's `review_stage` launches the separate interaction reviewer. Only a passing, due self-check records.
// A branch that names no issue records it too, but `wip:verdict` still asks for the attested review.
async function record_answer(due: ReadonlyArray<string>, exit_code: number): Promise<void> {
	if (exit_code !== 0 || due.length === 0) return
	const key = await read_key()

	if (key === undefined) {
		console.error(NO_KEY)

		return
	}

	const date = observation_ledger_home.ledger_date(new Date())
	const line = review_finding_ledger.zero_round_line(date, key, 'interaction')
	const note = typeof key === 'string' ? NOT_A_VERDICT : ''

	await review_record_store.append(key, [line])
	console.info(`review:selfcheck: interaction answers recorded — ${line}${note}`)
}

// The dismissed stale lines go on the branch's review record, where `review:brief` lists them.
async function record_dismissals(root: string, dismissed: ReadonlyArray<Dismissal>): Promise<void> {
	if (dismissed.length === 0) return

	for (const { target, reason } of dismissed) {
		console.info(`review:selfcheck: dismissed ${target} — ${reason}`)
	}

	const key = await read_key()

	if (key === undefined) {
		console.error(NO_KEY)

		return
	}

	await review_record_store.append(key, await selfcheck_dismiss.record_lines(root, dismissed))
}

function unmatched_message(unmatched: ReadonlyArray<Dismissal>): string {
	const targets = unmatched.map((dismissal) => dismissal.target).join(', ')

	return `review:selfcheck: no stale line matches --dismiss ${targets} — a line holding two stale terms is dismissed one term at a time, as <path>:<line>:<word>`
}

// The branch's dismissals still current on the tree: a bare re-run (`wip:finish`'s) honours them.
async function read_recorded(root: string): Promise<Array<Dismissal>> {
	return await selfcheck_dismiss.recorded(root, await read_key())
}

// The found sections with `--dismiss` applied to q2: a dismissal no stale line matches is refused. The
// recorded ones are applied after, neither refused nor recorded again.
async function finish(root: string, found: Sections, options: Options): Promise<number> {
	const applied = selfcheck_dismiss.apply(found.stale, options.dismissals)

	if (applied.unmatched.length > 0) return refuse(unmatched_message(applied.unmatched))

	const { stale } = selfcheck_dismiss.apply(applied.stale, await read_recorded(root))
	const { text, exit_code } = selfcheck_report.report({ ...found, stale })

	console.info(text)
	await record_dismissals(root, applied.dismissed)
	if (options.is_answered) await record_answer(found.interaction, exit_code)

	return exit_code
}

async function report_change(base: string, options: Options): Promise<number> {
	const root = await git_spawn.read(['rev-parse', '--show-toplevel'])

	return await finish(root, await sections(root, base), options)
}

// The arguments left once `--interaction-answered` is taken out, read as `--dismiss <value>` pairs.
function read_dismissals(rest: ReadonlyArray<string>): Array<Dismissal> | undefined {
	const flags = rest.filter((_argument, index) => index % DISMISS_ARITY === 0)
	const parsed = flags.map((flag, index) =>
		flag === selfcheck_dismiss.FLAG
			? selfcheck_dismiss.parse(rest[index * DISMISS_ARITY + 1] ?? '')
			: undefined,
	)

	return parsed.every((dismissal) => dismissal !== undefined) ? parsed : undefined
}

// `--interaction-answered` at most once, `--dismiss <value>` any number of times; undefined otherwise.
function read_options(argv: ReadonlyArray<string>): Options | undefined {
	const answered = argv.filter((argument) => argument === ANSWERED_FLAG).length
	const dismissals = read_dismissals(argv.filter((argument) => argument !== ANSWERED_FLAG))

	if (dismissals === undefined || answered > 1) return undefined

	return { is_answered: answered === 1, dismissals }
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
	const options = read_options(argv)

	if (cli_flags.is_help_request(argv)) return cli_flags.answer_usage(argv, USAGE)
	if (options === undefined) return refuse(USAGE)

	const base = await change_base.resolved()

	if (base === undefined) return refuse(NO_BASE)

	if (await review_level_here.is_low()) {
		console.info(`review:selfcheck: ${review_level_here.LOW_LINE} — no self-check is due`)

		return 0
	}

	return await report_change(base, options)
}

// A git call that throws exits 2, never 1's "found".
async function guarded(argv: ReadonlyArray<string>): Promise<number> {
	try {
		return await run(argv)
	} catch (error) {
		return refuse(`review:selfcheck: ${String(error)}`)
	}
}

if (cli_entry.is_main(import.meta.url)) {
	process.exitCode = await guarded(process.argv.slice(FIRST_ARGUMENT))
}

const selfcheck_cli = {
	change_hunks,
	child_environment,
	finish,
	guarded,
	record_answer,
	run,
	sections,
	untracked_hunks,
}

export { selfcheck_cli }
