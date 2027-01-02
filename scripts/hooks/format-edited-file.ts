#!/usr/bin/env tsx
import { existsSync } from 'node:fs'
import path from 'node:path'
import { direct_launch, type LocalLaunch } from '#scripts/build/local-bin'
import { ESLINT_EDIT_CACHE_FLAGS } from '#scripts/josh/josh-command-types'
import { json_value } from '#scripts/lib/json-value'
import { HOOK_PROCESS_TIMEOUT_MS } from '#scripts/lib/timeouts'
import { eslint_daemon } from '#scripts/lint/eslint-daemon'
import { eslint_daemon_calls } from '#scripts/lint/eslint-daemon-calls'
import { eslint_trim } from '#scripts/lint/eslint-trim'
import { format_steps } from '#scripts/lint/format-steps'
import { linter_choice } from '#scripts/lint/linter-choice'
import { time_density_hook } from '#scripts/time-runtime/time-density-hook'
import { execa } from 'execa'
import { z } from 'zod'
import { edited_cspell } from './edited-cspell'
import { rewrite_notice } from './format-rewrite-notice'
import { unplanned_edit } from './unplanned-edit'

// Claude Code hands a `PostToolUse` hook the tool call as JSON on stdin; for `Edit` and `Write` the
// edited path is `tool_input.file_path`. Everything else in the payload is ignored, and a payload
// that does not carry a path is a no-op rather than an error — this hook runs after the edit has
// already been applied and must never turn a successful edit into a failure.
const hook_payload_schema = z.object({
	tool_input: z.object({ file_path: z.string().min(1) }).optional(),
})

// What prettier is asked to write. Kept explicit rather than deferring to `--ignore-unknown` alone
// so the hook's cost is bounded by a list that can be read, and so a path this project has no
// opinion about never spawns a process at all.
const PRETTIER_EXTENSIONS = new Set([
	'.ts',
	'.tsx',
	'.js',
	'.jsx',
	'.mjs',
	'.cjs',
	'.svelte',
	'.json',
	'.jsonc',
	'.md',
	'.yml',
	'.yaml',
	'.css',
	'.html',
])

// The linter only runs where the config has rules to apply. A `--fix` pass on a `.md` or `.yml` file
// costs a process start to do nothing.
const LINT_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.svelte'])

// Never this project's to format, however the edit reached them. Split in two because depth means
// different things: an installed package or a git internal is off-limits wherever it sits, while
// `dist` and `build` name build output only at the top level — `src/routes/build/+page.ts` is
// ordinary source, and excluding it by name would switch the hook off for a real part of the tree.
const EXCLUDED_ANYWHERE = new Set(['node_modules', '.git'])
const EXCLUDED_AT_ROOT = new Set(['dist', 'build'])
const PARENT_SEGMENT = '..'

// The formatters are launched directly (`direct_launch`) rather than through `pnpm exec`. This
// runs on every edit, and each `pnpm exec` is another process start on a chain that already holds
// `pnpm josh` and tsx — the two saved are the ones this file controls.
const PRETTIER_BIN = 'prettier'
const PRETTIER_ARGUMENTS: ReadonlyArray<string> = ['--write', '--ignore-unknown']
// `--no-error-on-unmatched-pattern` covers a file the eslint config does not cover: the hook has
// nothing to say about it, and a non-zero exit here would be reported as a failed hook.
//
// The cache flags are not here to make the hook faster — they are here to stop it destroying the
// gate's cache. ESLint started *without* `--cache` deletes the file at
// `--cache-location`, so this hook wiped `.eslintcache` on every edit and the gate's lint ran cold
// every time. Passing them points that deletion, and the hook's own reads and writes, at a location
// of its own — its own rather than the gate's because the two run concurrently, and each eslint run
// rewrites its cache file whole from the copy it loaded at start-up. `ESLINT_EDIT_CACHE_FLAGS` is
// single-sourced beside the gate's so the two locations cannot drift into being the same file.
const ESLINT_BIN = 'eslint'
const ESLINT_ARGUMENTS: ReadonlyArray<string> = [
	'--fix',
	'--no-error-on-unmatched-pattern',
	...ESLINT_EDIT_CACHE_FLAGS,
]
// eslint is what this hook spends its time on, and almost none of it is the file: measured on this
// repository, one `eslint --fix` on a single TypeScript file takes 1.70s of a 2.50s hook, and a
// second lint inside the same process takes 0.13s. The 1.6s difference is the flat config, its
// plugins and the type-aware program, rebuilt from nothing on every edit. `eslint_d` keeps one warm
// eslint — the *project's* own eslint, held to that by `ESLINT_D_MISS=fail` below rather than by
// hope — behind a socket and forwards the same arguments to it, which is why the fixed output is
// identical rather than merely similar. The config entry file is re-read per request; the modules it
// imports are not, which `plan_daemon_restart` below is the answer to. The daemon exits after 15
// minutes of inactivity.
const { ESLINT_DAEMON } = eslint_daemon
const DAEMON_RESTART = 'restart'
// Oxlint runs cold on every edit, so its route reads and writes none of the daemon's records.
const OXLINT_BIN = 'oxlint'
const LINTER_BINS: ReadonlySet<string> = new Set([ESLINT_BIN, OXLINT_BIN])
// The `exec oxlint` that `linter_choice.oxlint_arguments` leads with.
const PNPM_EXEC_LENGTH = 2

// The problems eslint could not auto-fix are handed to the model verbatim from eslint's own stdout —
// its default formatter already prints the file, the `line:col`, and the rule name. A header names what the block is, since additionalContext arrives
// with no framing of its own; it points at the named lines, the fix this edit owes.
const DIAGNOSTIC_HEADER =
	'The edit hook could not auto-fix these lint problems; fix the named lines in this file now:'
// additionalContext rides back on an edit, so an unbounded lint dump would balloon the run's
// context. Past this many characters the block is cut and marked. One place, so the bound is read
// rather than guessed.
const MAX_DIAGNOSTIC_CHARS = 4000
const DIAGNOSTIC_TRUNCATION_NOTICE = '\n…(diagnostics truncated)'
// The density line first, then the lint problems, with a blank line between them when both are
// present.
const SECTION_SEPARATOR = '\n\n'

interface FormatCommand {
	bin: string
	command_arguments: ReadonlyArray<string>
}

// The two ways this hook can reach a formatter, fastest first — a warm daemon, then the direct launch
// (`direct_launch`: the package's CLI under this node, the shim, `pnpm exec` when neither is
// installed). The direct launch exists because the daemon can be absent, so a project without the
// daemon behaves exactly as it did before it was introduced. `daemon_cli` is declared rather than
// optional: `exactOptionalPropertyTypes` makes an absent key and an explicit `undefined` different
// types, and every caller here computes the value rather than omitting it.
interface BinRoutes {
	daemon_cli: string | undefined
	launch: LocalLaunch
}

// What one spawn answered. The exit code alone cannot say whether a formatter ran, because
// `eslint --fix` exits non-zero whenever something it could not fix remains — its ordinary outcome
// on a half-written file. The stdout the spawn captured is what separates the two: eslint prints the
// problems it is exiting non-zero about, while a daemon that could not start prints its reason to
// stderr and leaves stdout empty. It is kept whole rather than reduced to a boolean because the
// problems eslint could not fix are reported to the model from it.
interface CommandOutcome {
	exit_code: number
	stdout: string
}

type CommandRunner = (command: FormatCommand, project_root: string) => Promise<CommandOutcome>

function parse_edited_path(raw_payload: string): string | undefined {
	return json_value.parse_with(raw_payload, hook_payload_schema)?.tool_input?.file_path
}

// Read against the path relative to the project root, never the absolute one: a checkout that lives
// under a directory called `build` or `dist` would otherwise have the hook silently switched off for
// every file in it.
function is_excluded(relative_path: string): boolean {
	const segments = relative_path.split(path.sep)

	return (
		segments.some((segment) => EXCLUDED_ANYWHERE.has(segment)) ||
		EXCLUDED_AT_ROOT.has(segments[0] ?? '')
	)
}

// Claude Code runs a hook from the project directory, and this project's prettier and eslint config
// is the only config the hook has. An edit can still land outside that tree — a session may carry
// additional working directories, and paths in another checkout or a home-directory config file are
// governed by their own rules — so a path that is not under the root is left alone rather than
// rewritten to kit's taste.
// Returns the path relative to the root, or nothing when the file is not under it. The first
// segment is compared to `..` rather than tested as a prefix: `..config.ts` is a file in the root,
// not a step above it.
function relative_to_root(project_root: string, file_path: string): string | undefined {
	const relative = path.relative(path.resolve(project_root), path.resolve(file_path))
	const is_inside_root =
		relative !== '' && relative.split(path.sep)[0] !== PARENT_SEGMENT && !path.isAbsolute(relative)

	return is_inside_root ? relative : undefined
}

// One question, asked before any list is built: is this a file this project formats at all?
function is_formattable(file_path: string, project_root: string): boolean {
	const relative = relative_to_root(project_root, file_path)

	return relative !== undefined && !is_excluded(relative) && existsSync(file_path)
}

// Oxlint where the project configures it, ESLint otherwise (`linter-choice.ts`). Both leave a file
// their configuration ignores alone and exit zero.
function lint_command(file_path: string, project_root: string): FormatCommand {
	if (!linter_choice.uses_oxlint(project_root)) {
		return { bin: ESLINT_BIN, command_arguments: [...ESLINT_ARGUMENTS, file_path] }
	}

	const oxlint_arguments = linter_choice.oxlint_arguments([file_path]).slice(PNPM_EXEC_LENGTH)

	return { bin: OXLINT_BIN, command_arguments: [...oxlint_arguments, '--fix'] }
}

// Returns the commands to run, in order. The linter goes first and prettier last so prettier has the
// final word: an `--fix` that removes a now-unused disable directive leaves the whitespace behind
// it, and running in the other order shipped exactly that — a file the hook had just "formatted"
// that `prettier --check` then rejected. An empty list means the hook has nothing to do: the file is
// outside the project, gone by the time the hook ran, or of a kind nothing formats.
function plan_commands(file_path: string, project_root: string): ReadonlyArray<FormatCommand> {
	if (!is_formattable(file_path, project_root)) return []

	const extension = path.extname(file_path).toLowerCase()
	const commands: Array<FormatCommand> = []

	if (LINT_EXTENSIONS.has(extension)) commands.push(lint_command(file_path, project_root))

	if (PRETTIER_EXTENSIONS.has(extension)) {
		commands.push({ bin: PRETTIER_BIN, command_arguments: [...PRETTIER_ARGUMENTS, file_path] })
	}

	return commands
}

// The daemon when it is installed, the direct launch otherwise. A workspace sub-package keeps its
// binaries somewhere other than the root's `node_modules/.bin`, and with output ignored a missing
// shim would otherwise make the hook a permanent silent no-op rather than a slower one — which is
// why the direct launch still ends in `pnpm exec`. Kept pure and separate from the disk lookups so
// the choice itself is what the unit tests read.
function select_invocation(command: FormatCommand, routes: BinRoutes): FormatCommand {
	if (routes.daemon_cli !== undefined) {
		return {
			bin: process.execPath,
			command_arguments: [routes.daemon_cli, ...command.command_arguments],
		}
	}

	return { bin: routes.launch.file, command_arguments: routes.launch.args }
}

// Only eslint has a daemon here. prettier costs 0.21s against eslint's 1.70s, so a second warm
// process would buy little and double what can go stale. `eslint_d` itself is in the set because the
// restart below is addressed to the daemon rather than to a formatter.
const DAEMON_BINS: ReadonlySet<string> = new Set([ESLINT_BIN, ESLINT_DAEMON])

function resolve_daemon_cli(bin: string, project_root: string): string | undefined {
	if (!DAEMON_BINS.has(bin)) return undefined

	return eslint_daemon.resolve_daemon_cli(project_root)
}

// Only the config *entry file* is re-read per request: ESLint cache-busts `eslint.config.js` by
// appending its mtime to the import URL, and the modules that file imports carry no such query, so a
// long-lived daemon keeps the rule modules it loaded first. Edit `eslint/rules/naming-convention.js`
// and then any source file, and it would be auto-fixed against the pre-edit rules for as long as the
// daemon lives — an author testing a rule change would read that as the rule being broken. Restarting
// after an edit to a config input is what makes the whole config current, not just its first file.
function plan_daemon_restart(
	file_path: string,
	project_root: string,
): ReadonlyArray<FormatCommand> {
	const relative = relative_to_root(project_root, file_path)

	if (
		relative === undefined ||
		!eslint_daemon.is_config_input(relative) ||
		resolve_daemon_cli(ESLINT_DAEMON, project_root) === undefined
	) {
		return []
	}

	return [{ bin: ESLINT_DAEMON, command_arguments: [DAEMON_RESTART] }]
}

// The routes to try, fastest first. The second entry is the one that has always been here, and it
// is what a project with no daemon runs directly — resolving the daemon is not the same as it
// starting, so the slower route stays reachable rather than being replaced.
function resolve_invocations(
	command: FormatCommand,
	project_root: string,
): ReadonlyArray<FormatCommand> {
	const routes: BinRoutes = {
		daemon_cli: resolve_daemon_cli(command.bin, project_root),
		launch: direct_launch(project_root, ['exec', command.bin, ...command.command_arguments]),
	}
	const without_daemon = select_invocation(command, { ...routes, daemon_cli: undefined })

	if (routes.daemon_cli === undefined) return [without_daemon]

	return [select_invocation(command, routes), without_daemon]
}

// A daemon that resolved on disk can still fail to start — a blocked loopback bind, a watch-limit
// refusal, a read-only store it cannot write its own config into — and it says so on stderr while
// exiting non-zero with nothing on stdout. `ESLINT_D_MISS=fail` below lands in the same shape.
// Without this the hook would silently stop fixing anything with eslint wherever the daemon cannot
// run, which is the "permanent silent no-op rather than a slower one" the shim fallback exists to
// prevent, reintroduced one level up.
function is_start_failure(outcome: CommandOutcome): boolean {
	return outcome.exit_code !== 0 && outcome.stdout.length === 0
}

// `cwd` is not decoration: the daemon runs each request under the cwd of the process that forwarded
// it, so it is what decides which eslint installation and which flat config answer.
// `ESLINT_D_MISS=fail` refuses the bundled eslint the daemon would otherwise fall back to when the
// project's own is not resolvable — the hook must format with the project's eslint or not at all,
// and a refusal here is a start failure, which the caller retries on the slower route.
// Every route lints without a type program (`eslint/untyped.js`) and under the daemon's own heap,
// the daemon this may start included (`eslint_daemon.launch_options`).
async function spawn_invocation(
	invocation: FormatCommand,
	project_root: string,
): Promise<CommandOutcome> {
	const result = await execa(invocation.bin, [...invocation.command_arguments], {
		reject: false,
		cwd: project_root,
		...eslint_daemon.launch_options(invocation.command_arguments[0], project_root),
		stdout: 'pipe',
		stderr: 'ignore',
		timeout: HOOK_PROCESS_TIMEOUT_MS,
	})

	return { exit_code: result.exitCode ?? 1, stdout: result.stdout }
}

// One planned command, tried down its routes. A route is retried only when the one before it failed
// to start — never when the formatter itself reported problems, which is its normal way of exiting.
async function run_command(command: FormatCommand, project_root: string): Promise<CommandOutcome> {
	let outcome: CommandOutcome = { exit_code: 0, stdout: '' }

	for (const invocation of resolve_invocations(command, project_root)) {
		// eslint-disable-next-line no-await-in-loop -- a fallback route runs only when the previous one failed to start
		outcome = await spawn_invocation(invocation, project_root)
		if (!is_start_failure(outcome)) return outcome
	}

	return outcome
}

// A linter's stdout is diagnostics only when it exited non-zero with something to say. A start
// failure (non-zero, empty) has already been retried and carries no problems, and prettier's stdout
// is the list of files it wrote rather than anything to act on.
function linter_unfixed(command: FormatCommand, outcome: CommandOutcome): string | undefined {
	if (!LINTER_BINS.has(command.bin) || outcome.exit_code === 0 || outcome.stdout.length === 0) {
		return undefined
	}

	return outcome.stdout
}

// The block the model reads: the header, then eslint's own output, cut to the bound so a large lint
// dump cannot balloon the run's context. `undefined` when eslint had nothing left unfixed, so the
// ordinary edit adds nothing to additionalContext.
function format_diagnostics(unfixed: string | undefined): string | undefined {
	if (unfixed === undefined) return undefined

	const is_over = unfixed.length > MAX_DIAGNOSTIC_CHARS
	const body = is_over
		? `${unfixed.slice(0, MAX_DIAGNOSTIC_CHARS)}${DIAGNOSTIC_TRUNCATION_NOTICE}`
		: unfixed

	return `${DIAGNOSTIC_HEADER}\n${body}`
}

// The fixes eslint could apply are applied silently, as before; what it could not fix is returned so
// the model sees it on this edit rather than at the gate. A `PostToolUse`
// hook still reports no failure — the edit already landed, and returning the problems is not the same
// as failing the write.
// Runs the planned commands in order, returning the linter's last unfixed output. Empty until it
// reports something it could not fix; `linter_unfixed` never returns an empty string, so '' stays the
// "nothing to report" sentinel.
async function collect_unfixed(
	plan: ReadonlyArray<FormatCommand>,
	runner: CommandRunner,
	project_root: string,
): Promise<string> {
	const results = await format_steps.in_order(plan, async (command) => {
		try {
			return linter_unfixed(command, await runner(command, project_root))
		} catch {
			// One formatter failing to start is not a reason to skip the next: prettier runs last, and
			// it is the one whose output the project's own lint step checks. The failure is not recorded:
			// that step reports a formatter that is broken, so a record per edit would only repeat it.
			return ''
		}
	})

	return results.findLast(Boolean) ?? ''
}

// The edited file as the daemon read it, or nothing when no eslint command linted it — a `.json`
// module prettier alone formats is still in the type program, and a refreshed record would hide its
// old copy there (joshuafolkken/kit#4867).
function linted_path(
	plan: ReadonlyArray<FormatCommand>,
	file_path: string,
	project_root: string,
): string | undefined {
	if (plan.every((command) => command.bin !== ESLINT_BIN)) return undefined

	return relative_to_root(project_root, file_path)
}

// The lint as the daemon's call record counts it, then the daemon restarted once it has grown
// heavy (joshuafolkken/kit#7246).
async function record_lint(project_root: string): Promise<void> {
	const call = { caller: eslint_daemon_calls.DAEMON_CALLER.EDIT_HOOK, files: 1 }

	eslint_daemon.record_call(project_root, call)
	await eslint_trim.trim(project_root)
}

async function format_beside_daemon(
	file_path: string,
	runner: CommandRunner,
	project_root: string,
): Promise<string> {
	const plan = [
		...plan_commands(file_path, project_root),
		...plan_daemon_restart(file_path, project_root),
	]
	const daemon_before = eslint_daemon.read_record(project_root)
	const unfixed = await collect_unfixed(plan, runner, project_root)
	const linted = linted_path(plan, file_path, project_root)

	eslint_daemon.remember_after_edit(project_root, daemon_before, linted)
	if (linted !== undefined) await record_lint(project_root)

	return unfixed
}

async function format_edited_file(
	raw_payload: string,
	runner: CommandRunner,
	project_root: string,
): Promise<string | undefined> {
	const file_path = parse_edited_path(raw_payload)

	if (file_path === undefined) return undefined

	const unfixed = linter_choice.uses_oxlint(project_root)
		? await collect_unfixed(plan_commands(file_path, project_root), runner, project_root)
		: await format_beside_daemon(file_path, runner, project_root)

	return format_diagnostics(unfixed === '' ? undefined : unfixed)
}

// Provider adapters use the same live runner as the direct Claude hook without exporting that
// implementation detail or recreating its fallback sequence.
async function format_edited_payload(
	raw_payload: string,
	project_root: string,
): Promise<string | undefined> {
	return await format_edited_file(raw_payload, run_command, project_root)
}

// The one hook event this file is wired to, and the value the envelope below has to name.
const HOOK_EVENT_NAME = 'PostToolUse'

// The live round-trip density line, riding this hook rather than one of its own
//  — a `PostToolUse` matcher covering every tool would add a process start to
// all ~250 calls of a run.
//
// **A `PostToolUse` hook's plain stdout never reaches the model**; only `additionalContext` inside
// the documented envelope does, which is why the line cannot simply be printed. `undefined` when
// there is nothing to say, so the ordinary edit writes nothing at all to stdout and the payload the
// harness parses stays empty.
// Both the density line and eslint's unfixed problems reach the model the same way — as
// additionalContext on this one hook — and a `PostToolUse` hook's stdout carries a single envelope,
// so the two are joined into one rather than written twice: a second JSON object on stdout would
// leave the harness unable to parse either. No `permissionDecision` is ever set, so returning the
// problems does not turn the edit into a failure.
function build_envelope(additional_context: string): string {
	return JSON.stringify({
		hookSpecificOutput: { hookEventName: HOOK_EVENT_NAME, additionalContext: additional_context },
	})
}

function density_envelope(raw_payload: string): string | undefined {
	const notice = time_density_hook.density_notice(raw_payload)

	return notice === undefined ? undefined : build_envelope(notice)
}

// The density line and the lint problems, joined when both are present. `undefined` when there is
// nothing to say, so the ordinary edit writes nothing at all to stdout.
function compose_context(
	notice: string | undefined,
	diagnostics: string | undefined,
): string | undefined {
	const sections = [notice, diagnostics].filter(
		(section): section is string => section !== undefined,
	)

	return sections.length === 0 ? undefined : sections.join(SECTION_SEPARATOR)
}

// Run from a terminal there is no payload coming, and waiting for one looks like a hang.
function report_no_payload(): void {
	process.stderr.write(
		'format:edited reads a Claude Code PostToolUse payload on stdin; it is not run by hand.\n',
	)
}

// The lint problems come from eslint and the unknown words from cspell, so both are known only once
// their processes have run; the density line is joined to them into the single envelope the harness
// can parse, rather than written first on its own. The rewrite notice is read from the file itself —
// its content before the formatters ran against its content after — so it too is known only once they
// have. The rewrite, lint and spell blocks are composed together first, then
// joined to the density line — one envelope, since a `PostToolUse` hook's stdout carries only one.
// The spell check runs beside the formatters rather than after them, on the text as the edit left it:
// it was the hook's largest step (joshuafolkken/kit#4596), and a formatter rewrites layout, not words.
// A hook killed at its 15s timeout is the one case this loses the density
// line to — a run already gone pathologically wrong, per HOOK_PROCESS_TIMEOUT_MS.
// A lane child's unplanned file asks `lane:plan` beside the formatters (`unplanned-edit.ts`).
async function edit_context(payload: string): Promise<string | undefined> {
	const file_path = parse_edited_path(payload)
	const before = rewrite_notice.read_text(file_path)
	const pending_spelling = edited_cspell.spelling_diagnostics(file_path, process.cwd(), before)
	const pending_unplanned = unplanned_edit.notice(file_path, process.cwd(), process.env)
	const lint = await format_edited_payload(payload, process.cwd())
	const rewrite = rewrite_notice.build(before, rewrite_notice.read_text(file_path))
	const parts = compose_context(rewrite, compose_context(lint, await pending_spelling))

	return compose_context(parts, await pending_unplanned)
}

async function run_hook(payload: string): Promise<void> {
	const notice = time_density_hook.density_notice(payload)
	const context = compose_context(notice, await edit_context(payload))

	if (context !== undefined) process.stdout.write(`${build_envelope(context)}\n`)
}

export {
	build_envelope,
	compose_context,
	density_envelope,
	format_edited_file,
	format_edited_payload,
	is_start_failure,
	parse_edited_path,
	plan_commands,
	plan_daemon_restart,
	relative_to_root,
	report_no_payload,
	resolve_invocations,
	run_hook,
	select_invocation,
	ESLINT_DAEMON,
	MAX_DIAGNOSTIC_CHARS,
}
export type { CommandRunner, FormatCommand }
