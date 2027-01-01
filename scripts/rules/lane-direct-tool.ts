import os from 'node:os'
import { cost_blocks } from '#scripts/cost-runtime/cost-blocks'
import { command_memory, type ToolCall } from '#scripts/gate/command-memory'
import { core_weights } from '#scripts/gate/core-weights'
import type { HookContext } from '#scripts/hooks/hook-context'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { json_value } from '#scripts/lib/json-value'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { time_shell } from '#scripts/time-runtime/time-shell'
import { bash_triggers } from './bash-triggers'
import { direct_vitest_run } from './direct-vitest-run'
import { standalone_gh_call } from './standalone-gh-call'
import { timed_rerun } from './timed-rerun'

// A dispatched lane child is stopped from running a heavy tool directly. The core budget
// (`scripts/gate/core-budget.ts`) counts only what a `josh` command reserves, so an `eslint`, `oxlint`, `vitest`,
// `cspell` or `tsc` a lane agent launches itself is neither refused nor counted: it overlaps the other
// lanes' gates and shows up only as unexplained load to whatever is admitted next.
//
// **Every spelling collapses to the tool's name.** `command_memory.tool_calls_of` skips the wrapper
// words (`pnpm`, `npx`, `exec`, env assignments) and reads a shell's quoted script (`sh -c '…'`,
// `bash -c "…"`, `eval`) as the commands it runs, so `pnpm exec eslint`, `npx vitest`, `pnpm tsc`, a
// bare `cspell` and any of them inside `sh -c` are all read as the program they launch. A
// `pnpm josh …` reads as `josh` and passes — that is the budgeted path, and the command
// `pnpm josh reserved-run <weight> -- <command>` wraps is read as reserved.
//
// **A multi-worker eslint is refused even when reserved** (joshuafolkken/kit#4582): typed eslint holds a
// TypeScript program per worker, so `--concurrency 4` or `auto` in one lane swapped the machine. `--concurrency off`, `1` and no flag pass.
//
// **Lane children only.** An interactive session outside a lane keeps its direct runs; the overlap this
// prevents is between concurrently dispatched lanes.
//
// **The commonest direct run is rewritten rather than refused** (joshuafolkken/kit#5147): the refusal's
// reissue was the same line behind `pnpm josh reserved-run <weight> --`, a round trip the hook can make
// itself. The weight is the gate's own for that tool — `core_weights.CORE_WEIGHTS`, and for vitest the
// workers `command_memory.workers_of` reads — so the claim matches what the gate claims. `reserved-run`
// runs its command as an argv, not a shell line, so only a line that is one command is wrapped: any
// chain, pipe, redirection, group, substitution, comment, env prefix or timer leaves it to the refusal,
// as does a multi-worker eslint, which no reservation makes safe. The wrapped line runs in the directory
// it was typed in (`reserved-run.ts` → `command_directory`).
//
// **A vitest line `test:related` can carry is rewritten to it instead** (joshuafolkken/kit#8686): vitest's
// `-u [type]` takes an optional value, so `vitest run -u <file>` behind `reserved-run` read the file as
// that value and ran the whole suite. `test:related` splits files from flags and hands vitest the files
// first. What it can carry is `direct_vitest_run.is_carried_arguments` — `--project` / `--config`,
// another subcommand, a spaced flag value and a word needing shell quoting stay behind `reserved-run`.

const ESLINT = 'eslint'
const VITEST = 'vitest'
const HEAVY_TOOLS: ReadonlySet<string> = new Set([ESLINT, 'oxlint', VITEST, 'cspell', 'tsc'])
const TOOL_WEIGHTS: Readonly<Partial<Record<string, number>>> = {
	[ESLINT]: core_weights.CORE_WEIGHTS.lint,
	oxlint: core_weights.CORE_WEIGHTS.oxlint,
	tsc: core_weights.CORE_WEIGHTS.type_check,
	cspell: core_weights.CORE_WEIGHTS.spell_check,
}
const SINGLE_CORE = 1
const RESERVED_RUN = 'pnpm josh reserved-run'
const TEST_RELATED = 'pnpm josh test:related'
const RUN_SUBCOMMAND = 'run'
// The words `test:related` reads as meant and the shell reads unquoted: a flag (`-u`, `--reporter=dot`)
// or a path (a `.` or `/` in it). A bare word (`3` of `--maxWorkers 3`) would be read as a file, and so
// would a path after a flag that may take it as a spaced value (`--outputFile report.json`) — only the
// update flag, the one this rewrite exists for, is read as taking none.
const FLAG_WORD = /^-[\w./:=@,+-]*$/u
const PATH_WORD = /^[\w@+-]*[./][\w./@+-]*$/u
const FLAG_PREFIX = '-'
const FLAG_VALUE_SEPARATOR = '='
const UPDATE_FLAGS: ReadonlySet<string> = new Set(['-u', '--update'])
// Read on the quote-blanked line: a quoted `;` or `|` is text. `2>&1` applies to the wrapper alike.
const MULTI_COMMAND_SYNTAX = /[;|&<>()`#\n]|\$\(/u
const KEPT_REDIRECT = /2>&1/gu
const ENV_ASSIGNMENT = /^[A-Za-z_]\w*=/u

const RESERVED_NOTE =
	'↻ lane direct tool: a heavy tool run directly was rewritten — vitest to ' +
	'`pnpm josh test:related`, else behind `pnpm josh reserved-run <weight> --` to claim its cores. ' +
	'Prefer `pnpm josh lint:related` / `test:related` / `cspell:dot` — `docs/josh-commands-automation.md`.'

// The heavy tools the line launches outside a `reserved-run`. The cut is quote-aware, so a tool name
// inside a quoted argument (`git commit -m "run eslint"`) is never read as a command; a quoted script
// handed to a shell is.
function direct_calls(command: string): Array<ToolCall> {
	return command_memory
		.tool_calls_of(command)
		.filter((call) => !call.is_reserved && HEAVY_TOOLS.has(call.name))
}

// True when any command on the shell line launches one of the heavy tools outside a `reserved-run`.
function runs_heavy_tool(command: string): boolean {
	return direct_calls(command).length > 0
}

function weight_of(call: ToolCall, cores: number): number {
	if (call.name === VITEST) return command_memory.workers_of(call, cores)

	return TOOL_WEIGHTS[call.name] ?? SINGLE_CORE
}

// True when the whole line is one command, so a `reserved-run` can carry it as its argv.
function is_one_command(command: string): boolean {
	const judged = time_shell.blanked(command)

	if (judged === undefined) return false

	return (
		!MULTI_COMMAND_SYNTAX.test(judged.replaceAll(KEPT_REDIRECT, ' ')) &&
		!ENV_ASSIGNMENT.test(judged)
	)
}

// A timed line stays as typed: `timed-rerun` reads the timer at the segment start, and a wrapper in front
// would hide it from that row.
function can_wrap(line: string, cores: number): boolean {
	if (!is_one_command(line) || timed_rerun.is_timed_run(line)) return false

	return !command_memory.runs_multi_worker_eslint(line, cores)
}

// True when `previous` is a flag that may take the next word as its spaced value.
function may_take_value(previous: string | undefined): boolean {
	if (previous?.startsWith(FLAG_PREFIX) !== true) return false

	return !previous.includes(FLAG_VALUE_SEPARATOR) && !UPDATE_FLAGS.has(previous)
}

function is_rewritable_word(argument: string, previous: string | undefined): boolean {
	if (FLAG_WORD.test(argument)) return true

	return PATH_WORD.test(argument) && !may_take_value(previous)
}

function is_test_related_call(call: ToolCall | undefined): call is ToolCall {
	return call?.name === VITEST && direct_vitest_run.is_carried_arguments(call.args)
}

// The `test:related` line for a lone vitest call it can carry, `run` dropped; `undefined` otherwise.
function test_related_line(calls: ReadonlyArray<ToolCall>): string | undefined {
	const [call] = calls

	if (calls.length !== 1 || !is_test_related_call(call)) return undefined

	const args = call.args[0] === RUN_SUBCOMMAND ? call.args.slice(1) : call.args

	if (args.some((argument, index) => !is_rewritable_word(argument, args[index - 1]))) {
		return undefined
	}

	return [TEST_RELATED, ...args].join(' ')
}

// The line rewritten to `test:related` when it can carry it, else behind `reserved-run` at its largest
// tool's weight; `undefined` where it must be refused.
function reserved_command(
	command: string,
	cores: number = os.availableParallelism(),
): string | undefined {
	const line = command.trim()
	const calls = direct_calls(line)

	if (!can_wrap(line, cores) || calls.length === 0) return undefined

	const weight = Math.max(...calls.map((call) => weight_of(call, cores)))

	return test_related_line(calls) ?? `${RESERVED_RUN} ${String(weight)} -- ${line}`
}

// The `test:related` line for a line that is one vitest run it can carry and nothing else, in any
// session; `undefined` otherwise. `direct-vitest-run`'s rewrite, on this row's reading.
function test_related_command(command: string): string | undefined {
	const line = command.trim()

	if (!can_wrap(line, os.availableParallelism())) return undefined

	return test_related_line(direct_calls(line))
}

function test_related_input(call: GuardedCall): Record<string, unknown> | undefined {
	return standalone_gh_call.input_of(call, test_related_command)
}

function is_lane_bash(call: GuardedCall, context: HookContext): boolean {
	if (call.name !== cost_blocks.BASH_TOOL) return false

	return lane_child_marker.is_child_of(context.cwd, context.env)
}

// The call's input with its line wrapped, for a lane child alone; `undefined` where nothing is rewritten.
function reserved_input(
	call: GuardedCall,
	_tail: () => string,
	context: HookContext,
): Record<string, unknown> | undefined {
	if (!is_lane_bash(call, context) || !json_value.is_record(call.input)) return undefined

	const command = reserved_command(time_shell.bash_command(call.input))

	return command === undefined ? undefined : { ...call.input, command }
}

// True when this session is a dispatched lane child launching a heavy tool directly, or eslint with
// more than one worker by any path.
function is_lane_direct_tool(command: string, is_lane_child: boolean): boolean {
	if (!is_lane_child) return false

	return runs_heavy_tool(command) || command_memory.runs_multi_worker_eslint(command)
}

function is_lane_direct_tool_in(command: string, context: HookContext): boolean {
	return is_lane_direct_tool(command, lane_child_marker.is_child_of(context.cwd, context.env))
}

const LANE_DIRECT_TOOL_REASON =
	'⛔ lane direct tool: a lane child running `eslint` / `oxlint` / `vitest` / `cspell` / `tsc` directly, ' +
	'or multi-worker eslint, overlaps other lanes. Run `pnpm josh test:related <file>… [-u]` (snapshot updates too), ' +
	'`pnpm josh lint:related`, `pnpm josh cspell:dot` or `pnpm josh reserved-run <weight> -- <command>`, ' +
	'eslint `--concurrency off`. One-command lines are rewritten for you. Refused on every occurrence.'

// The row itself, so `delivered-rules.ts` spreads one entry; the shape is `lane-park.ts`'s.
const ROW = {
	id: 'lane-direct-tool',
	is_trigger: bash_triggers.on_bash_command(is_lane_direct_tool_in),
	reason: LANE_DIRECT_TOOL_REASON,
	// The opening before the rule's name led it, through its colon, so old refusals keep their label.
	former_reasons: [
		'⛔ lane child running `eslint` / `vitest` / `cspell` / `tsc` directly, or multi-worker eslint:',
	],
	decide: (): boolean => true,
	rewrite: reserved_input,
	rewrite_note: RESERVED_NOTE,
	about: {
		title: 'Lane child running a heavy tool directly',
		brief:
			'lane `eslint` / `oxlint` / `vitest` / `cspell` / `tsc` → `pnpm josh lint:related` / `test:related` / `cspell:dot` / `reserved-run`',
		topic: '`docs/josh-commands-automation.md` → `josh reserved-run`',
		fires:
			"a dispatched lane child launching `eslint` / `oxlint` / `vitest` / `cspell` / `tsc` (bare, `pnpm exec`, `npx`, inside `sh -c`), or eslint with `--concurrency` other than `off` / `1` by any path, `reserved-run` included. A one-command line is rewritten: a vitest run `test:related` can carry to `pnpm josh test:related <file>… [-u]`, anything else behind `pnpm josh reserved-run <weight> --` at the gate's weight; a chained, piped, redirected or env-prefixed line and a multi-worker eslint are refused, every occurrence",
		quiet: 'not a lane child, or the run goes through `pnpm josh` with single-worker eslint',
	},
}

const lane_direct_tool = {
	LANE_DIRECT_TOOL_REASON,
	RESERVED_NOTE,
	ROW,
	is_lane_direct_tool,
	reserved_command,
	reserved_input,
	runs_heavy_tool,
	test_related_command,
	test_related_input,
}

export { lane_direct_tool }
