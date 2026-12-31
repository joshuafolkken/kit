import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { plain_config_file } from '#eslint/plain-config-file.js'
import { untyped_environment } from '#eslint/untyped-environment.js'
import { gate_labels } from '#scripts/gate/gate-labels'
import { project_checks } from '#scripts/gate/project-checks'
import { changed_file_scope } from '#scripts/git/changed-file-scope'
import {
	ESLINT_CACHE_FILE,
	ESLINT_CACHE_FLAGS,
	ESLINT_UNTYPED_CACHE_FILE,
	PRETTIER_CACHE_FLAGS,
} from '#scripts/josh/josh-command-types'
import { find_package_directory } from '#scripts/josh/package-directory'
import { lane_cache_run } from '#scripts/lane/lane-cache-run'
import {
	buffered_process,
	FAIL_EXIT_CODE,
	type BufferedProcessResult,
} from '#scripts/lib/buffered-process'
import { SKIP_MARKER } from '#scripts/test/skip-marker'
import { time_format } from '#scripts/time-runtime/time-format'
import { eslint_cache_dependencies, type CacheDrop } from './eslint-cache-dependencies'
import { eslint_concurrency } from './eslint-concurrency'
import { eslint_daemon, type DaemonCall, type DaemonState } from './eslint-daemon'
import { eslint_heap } from './eslint-heap'
import { eslint_reuse, type EslintReuse } from './eslint-reuse'
import { import_cycles } from './import-cycles'
import { lint_cache_fact } from './lint-cache-fact'
import { lint_gate_scope } from './lint-gate-scope'
import { lint_shard, type LintShard } from './lint-shard'
import { lint_timing } from './lint-timing'
import { linter_choice } from './linter-choice'

// This — not the `lint:eslint` map entry — is the eslint invocation `josh gate` reaches, so the
// cache flags come from the same constant the ignore rules are asserted against.
// A copy here would keep writing the old location the day that constant
// moves, with every test still green.
function eslint_args_of(shard: LintShard | undefined): ReadonlyArray<string> {
	return [
		'exec',
		'eslint',
		...lint_shard.eslint_targets(shard),
		...ESLINT_CACHE_FLAGS,
		...eslint_concurrency.from_environment(),
	]
}

const ESLINT_ARGS = eslint_args_of(undefined)

// The same targets for the linter this project runs (`linter-choice.ts`).
function linter_args_of(shard: LintShard | undefined): ReadonlyArray<string> {
	return linter_choice.uses_oxlint()
		? linter_choice.oxlint_arguments(lint_shard.eslint_targets(shard))
		: eslint_args_of(shard)
}

// Prettier's cache stays this checkout's own, never shared through `lane_cache_run` as eslint's is:
// its entries do not survive a move (`josh-command-types.ts` → `GATE_CACHE_SPECS`).
function prettier_check_args(targets: ReadonlyArray<string>): ReadonlyArray<string> {
	return ['exec', 'prettier', '--check', ...targets, ...PRETTIER_CACHE_FLAGS]
}

const PRETTIER_ARGS = prettier_check_args([lint_shard.WHOLE_TREE])

// The whole tree as this project formats it (`project_checks.prettier_targets`).
function project_prettier_args(): ReadonlyArray<string> {
	return prettier_check_args(
		project_checks.prettier_targets(process.cwd(), [lint_shard.WHOLE_TREE]),
	)
}

// `undefined` is a shard that leaves formatting to the other one (`lint-shard.ts`).
type PrettierArguments = ReadonlyArray<string> | undefined

// Not a skip notice: prettier is used here, only by the other shard.
const LEFT_TO_FORMATTING_SHARD: BufferedProcessResult = {
	output: `josh prettier: ${lint_shard.FORMATTING_SHARD_REASON}.\n`,
	exit_code: 0,
	elapsed_ms: 0,
}

function prettier_args_of(shard: LintShard | undefined): PrettierArguments {
	return lint_shard.checks_formatting(shard) ? project_prettier_args() : undefined
}

// What one eslint run is made of: the child's arguments and the cache file they name.
interface EslintRun {
	args: ReadonlyArray<string>
	cache_file: string
	warm_daemon: boolean
	call?: DaemonCall | undefined
	reuse?: EslintReuse | undefined
}

// The name a run's timing line carries and what it read (`lint-timing.ts`).
interface LintRunTiming {
	label: string
	targets: string
}

// Whether eslint may go through the checkout's warm daemon (`eslint-daemon.ts`). `josh lint:related`
// asks for it; the gate's own lint does not, so its whole-tree run stays one cold process of its own.
// `josh lint:related` names a `timing` too, so its run prints where its seconds went (joshuafolkken/kit#5712).
interface LintRunOptions {
	warm_daemon: boolean
	timing?: LintRunTiming | undefined
	// What a warm run records beside the daemon (`eslint-daemon-calls.ts`).
	call?: DaemonCall | undefined
	// The gate's own eslint reuses its `eslint` record (`eslint-reuse.ts`, joshuafolkken/kit#9492).
	reuse?: EslintReuse | undefined
}

const COLD_RUN: LintRunOptions = { warm_daemon: false }

// Whether the eslint cache was there once the lane's cache sharing had run, before eslint read it,
// how many of its entries the dependency guard dropped, and what a warm run did with the daemon
// (`eslint_daemon.run_or_cold`).
interface EslintResult extends BufferedProcessResult {
	is_cached?: boolean | undefined
	drop?: CacheDrop | undefined
	daemon?: DaemonState | undefined
}

interface LintPair {
	prettier: BufferedProcessResult
	linter: EslintResult
}

// The warm daemon when asked for and reachable, else the cold eslint it falls back to.
async function run_eslint_process(eslint: EslintRun): Promise<EslintResult> {
	if (eslint.warm_daemon) return await eslint_daemon.run_or_cold(eslint.args, eslint.call)

	return await eslint_heap.run_cold(eslint.args)
}

// The run sits inside the lane's cache sharing, between dropping the entries whose imports changed
// and recording what the fresh ones read (`eslint-cache-dependencies.ts`).
async function run_eslint(eslint: EslintRun): Promise<EslintResult> {
	const { cache_file } = eslint

	return await lane_cache_run.run(cache_file, async () => {
		const is_cached = existsSync(cache_file)
		const { result, drop } = await eslint_cache_dependencies.guard_counted(
			cache_file,
			async () => await run_eslint_process(eslint),
		)

		return { ...result, is_cached, drop }
	})
}

// execa strips the child's final newline, so each output is closed here: unclosed, the next tool's
// output, or the timing line, would start on the same line as prettier's last one.
function write_output(result: BufferedProcessResult): void {
	const { output } = result
	if (!output) return

	process.stdout.write(output.endsWith('\n') ? output : `${output}\n`)
}

function skipped(check: string, reason: string): BufferedProcessResult {
	return { output: `${project_checks.skip_notice(check, reason)}\n`, exit_code: 0, elapsed_ms: 0 }
}

async function run_prettier(
	directory: string,
	prettier_args: PrettierArguments,
): Promise<BufferedProcessResult> {
	if (prettier_args === undefined) return LEFT_TO_FORMATTING_SHARD

	const reason = project_checks.prettier_skip_reason(directory)
	if (reason !== undefined) return skipped('prettier', reason)

	return await buffered_process.run_buffered_direct(prettier_args)
}

async function run_checked_eslint(directory: string, eslint: EslintRun): Promise<EslintResult> {
	const reason = project_checks.eslint_skip_reason(directory)
	if (reason !== undefined) return skipped('eslint', reason)
	if (eslint.reuse === undefined) return await run_eslint(eslint)

	return await eslint_reuse.reusing(async () => await run_eslint(eslint), eslint.reuse)
}

async function run_checked_linter(directory: string, run: EslintRun): Promise<EslintResult> {
	if (linter_choice.uses_oxlint(directory)) {
		return await buffered_process.run_buffered_direct(run.args)
	}

	return await run_checked_eslint(directory, run)
}

function is_silent_pass(result: BufferedProcessResult): boolean {
	return result.output === '' && !buffered_process.is_process_failed(result)
}

// Only beside a skipped sibling (`project_checks.ran_notice`): a `lint` that skipped nothing keeps the
// output it always had.
function with_ran_notice(
	check: string,
	result: BufferedProcessResult,
	sibling: BufferedProcessResult,
): BufferedProcessResult {
	if (!sibling.output.includes(SKIP_MARKER) || !is_silent_pass(result)) return result

	return { ...result, output: `${project_checks.ran_notice(check)}\n` }
}

function lint_exit_code(prettier: BufferedProcessResult, linter: BufferedProcessResult): number {
	return buffered_process.is_process_failed(prettier) || buffered_process.is_process_failed(linter)
		? FAIL_EXIT_CODE
		: 0
}

// The two checks are run from here whether they were pointed at the whole tree or at one change's
// files, so `josh lint:related` reaches prettier and eslint through the same buffering, the same
// "one failure does not abort the other" reading, and the same exit code —
// and through the same basic-project skip, so a narrowed run never reaches a tool the whole-tree
// run would have skipped. The skip reasons answer nothing for a full
// project, so the one path serves both profiles.
async function run_lint_pair(
	prettier_args: PrettierArguments,
	linter_args: ReadonlyArray<string>,
	cache_file: string,
	options: LintRunOptions,
): Promise<LintPair> {
	const directory = process.cwd()
	const [prettier, linter] = await Promise.all([
		run_prettier(directory, prettier_args),
		run_checked_linter(directory, { args: linter_args, cache_file, ...options }),
	])

	return { prettier, linter }
}

function write_lint_pair({ prettier, linter }: LintPair): number {
	write_output(with_ran_notice('prettier', prettier, linter))
	write_output(with_ran_notice(linter_choice.linter_of(), linter, prettier))

	return lint_exit_code(prettier, linter)
}

function timing_line(pair: LintPair, label: string, facts: ReadonlyArray<string>): string {
	const { prettier, linter } = pair

	return lint_timing.line({
		label,
		prettier_ms: prettier.elapsed_ms,
		linter: linter_choice.linter_of(),
		linter_ms: linter.elapsed_ms,
		facts,
	})
}

// A run that never asked for the daemon, or skipped eslint, names none.
function daemon_fact(eslint: EslintResult): string {
	return eslint.daemon ?? 'cold process'
}

function cache_fact(eslint: EslintResult): string {
	return lint_cache_fact.describe(eslint.is_cached === true, eslint.drop)
}

// Oxlint has neither a daemon nor a cache to name, and `cache absent` would mark its every run cold
// (`lint_cache_fact.is_cold`).
function eslint_facts(facts: ReadonlyArray<string>): ReadonlyArray<string> {
	return linter_choice.uses_oxlint() ? [] : facts
}

// A run that names a `timing` prints its line after the linters' output: the tools' seconds, then
// what it read, the daemon it found and the cache it started from (joshuafolkken/kit#5712).
async function run_lint_checks(
	prettier_args: PrettierArguments,
	linter_args: ReadonlyArray<string>,
	cache_file: string,
	options: LintRunOptions = COLD_RUN,
): Promise<number> {
	const { timing } = options

	if (timing === undefined) {
		return write_lint_pair(await run_lint_pair(prettier_args, linter_args, cache_file, options))
	}

	const pair = await run_lint_pair(prettier_args, linter_args, cache_file, options)
	const exit_code = write_lint_pair(pair)
	const run_facts = eslint_facts([daemon_fact(pair.linter), cache_fact(pair.linter)])
	const facts = [timing.targets, ...run_facts]

	process.stdout.write(timing_line(pair, timing.label, facts))

	return exit_code
}

const NO_OUTPUT: BufferedProcessResult = { output: '', exit_code: 0, elapsed_ms: 0 }
const UNTYPED_HEADER = 'josh lint: untyped pass (SonarCloud S7780 parity) reported:\n'
const MODULE_DIRECTORY = path.dirname(fileURLToPath(import.meta.url))
const STRING_RAW_CONFIG = path.join(
	find_package_directory(MODULE_DIRECTORY),
	'eslint/string-raw-pass.config.js',
)

// A project whose config that wrapper cannot load — a TypeScript one, or one in a nested package
// alone — runs the whole untyped config instead.
function narrowing_args(): ReadonlyArray<string> {
	if (plain_config_file.locate(process.cwd()) === undefined) return []

	return ['--config', STRING_RAW_CONFIG]
}

// Oxlint needs no untyped pass: its `unicorn/prefer-string-raw` reads no types to begin with.
function runs_untyped_pass(): boolean {
	return (
		!linter_choice.uses_oxlint() && project_checks.eslint_skip_reason(process.cwd()) === undefined
	)
}

// joshuafolkken/kit#10040: the gate's second eslint pass, on the untyped config
// (`eslint/untyped.js`) over the same targets on a cache of its own. With a type program
// `unicorn/prefer-string-raw` passes what SonarCloud's S7780 reports; only the untyped run matches.
// `STRING_RAW_CONFIG` leaves it that one rule, as the typed pass has run the others.
// Run after the typed pass rather than beside it, so the two never hold the eslint heap at once,
// and never reused from the `eslint` record, which only the typed pass writes.
async function run_untyped_eslint(
	eslint_args: ReadonlyArray<string>,
	cache_file: string,
): Promise<BufferedProcessResult> {
	if (!runs_untyped_pass()) return NO_OUTPUT
	const own_cache_args = eslint_args.map((argument) =>
		argument === cache_file ? ESLINT_UNTYPED_CACHE_FILE : argument,
	)
	const args = [...own_cache_args, ...narrowing_args()]
	const { result } = await eslint_cache_dependencies.guard_counted(
		ESLINT_UNTYPED_CACHE_FILE,
		async () => await eslint_heap.run_cold(args, untyped_environment.environment()),
	)

	return result
}

function write_untyped(untyped: BufferedProcessResult, exit_code: number): number {
	if (!buffered_process.is_process_failed(untyped)) return exit_code

	write_output({ ...untyped, output: `${UNTYPED_HEADER}${untyped.output}` })

	return FAIL_EXIT_CODE
}

async function run_timed_lint_checks(
	prettier_args: PrettierArguments,
	linter_args: ReadonlyArray<string>,
	cache_file: string,
	reuse: EslintReuse,
): Promise<number> {
	const pair = await run_lint_pair(prettier_args, linter_args, cache_file, { ...COLD_RUN, reuse })
	const untyped = await run_untyped_eslint(linter_args, cache_file)
	const exit_code = write_untyped(untyped, write_lint_pair(pair))
	// A skipped pass names no time, so the line never reads as an untyped run that took none.
	const untyped_facts =
		untyped === NO_OUTPUT
			? []
			: [`untyped eslint ${time_format.format_seconds(untyped.elapsed_ms)}`]

	// joshuafolkken/kit#5116: the gate times `lint` as one step, so only this line names the long pole;
	// its cache fact says how much of a slow CI lint the dependency guard sent back to eslint (#6984).
	const facts = eslint_facts([cache_fact(pair.linter), ...untyped_facts])

	process.stdout.write(timing_line(pair, gate_labels.LINT_LABEL, facts))

	return exit_code
}

async function run_lint_parallel_checks(options: LintRunOptions = COLD_RUN): Promise<number> {
	const linter_args = linter_args_of(undefined)

	return await run_lint_checks(project_prettier_args(), linter_args, ESLINT_CACHE_FILE, options)
}

// `josh lint --changed`, the gate's lint: the branch's changed files on the gate's own caches, or the
// whole tree — or its `--shard` — where `lint-gate-scope.ts` cannot narrow. The line naming the
// decision is printed first, so a narrowed run is never read as a whole one. A narrowed run reads the
// changed files whatever the shard: both shards then lint them, which costs a repeat and loses nothing.
async function run_whole_lint_checks(
	scope_line: string,
	shard: LintShard | undefined,
): Promise<number> {
	process.stdout.write(`${scope_line}${lint_shard.describe(shard)}\n`)

	return await run_timed_lint_checks(
		prettier_args_of(shard),
		linter_args_of(shard),
		ESLINT_CACHE_FILE,
		{ record: shard === undefined },
	)
}

async function run_changed_lint_checks(shard: LintShard | undefined): Promise<number> {
	const root = await changed_file_scope.repository_root_or_cwd()
	const files = await changed_file_scope.read_changed_files(root)
	const scope = lint_gate_scope.resolve_gate_scope(files, root, process.env)
	const scope_line = lint_gate_scope.describe_scope(scope, root)

	if (scope.mode === 'all') return await run_whole_lint_checks(scope_line, shard)

	process.stdout.write(`${scope_line}\n`)
	const { prettier, linter, eslint_cache_file } = lint_gate_scope.narrowed_run(scope.files)

	return await run_timed_lint_checks(prettier, linter, eslint_cache_file, { record: true })
}

async function run_scoped_lint(
	command_arguments: ReadonlyArray<string>,
	shard: LintShard | undefined,
): Promise<number> {
	if (command_arguments.includes(lint_gate_scope.CHANGED_FLAG)) {
		return await run_changed_lint_checks(shard)
	}

	return await run_lint_checks(prettier_args_of(shard), linter_args_of(shard), ESLINT_CACHE_FILE)
}

// The import cycles are the whole tree's whatever files the run lints: a changed file's new import can
// close a cycle through unchanged ones. So they are read once, beside the shard that checks formatting.
async function run_import_cycles(shard: LintShard | undefined): Promise<BufferedProcessResult> {
	if (!lint_shard.checks_formatting(shard)) return NO_OUTPUT

	return await import_cycles.run(process.cwd())
}

// The cycle check runs in this process while eslint runs in its own, and prints after the linters.
// `josh lint` and `josh lint:related` both go through it, since a `lint:related` green stands in for
// the gate's lint (`check-related-reuse.ts`).
async function with_import_cycles(lint: Promise<number>, shard?: LintShard): Promise<number> {
	const [exit_code, cycles] = await Promise.all([lint, run_import_cycles(shard)])

	write_output(cycles)

	return buffered_process.is_process_failed(cycles) ? FAIL_EXIT_CODE : exit_code
}

async function run_lint_command(command_arguments: ReadonlyArray<string>): Promise<number> {
	const shard = lint_shard.shard_of(command_arguments)

	return await with_import_cycles(run_scoped_lint(command_arguments, shard), shard)
}

const lint_parallel = {
	run_eslint,
	run_lint_checks,
	run_lint_command,
	run_lint_parallel_checks,
	with_import_cycles,
}

export type { LintRunTiming }
export { ESLINT_ARGS, lint_parallel, PRETTIER_ARGS }
