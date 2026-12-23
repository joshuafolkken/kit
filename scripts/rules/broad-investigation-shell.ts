import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { time_josh_names } from '#scripts/time-runtime/time-josh-names'
import { shell_segments } from './shell-segments'
import { shell_tokens } from './shell-tokens'

// Which shell commands are broad investigation (joshuafolkken/kit#5351): a search over a tree, a
// read past the line cap, an aggregation script. A narrow check — a bounded range of one file, a
// search of one file — is not, so a consultation main line can still verify a cited line itself.

// **The cap on one narrow read**, shared by `Read`'s `limit` and the shell readers' ranges.
const READ_LINE_CAP = 200
const DEFAULT_HEAD_LINES = 10
const SHORT_FLAGS = /^-[a-zA-Z]+$/u
const RECURSIVE_LETTERS = /[rR]/u
const LONG_RECURSIVE: ReadonlySet<string> = new Set(['--recursive', '--dereference-recursive'])
const SED_RANGE = /^(?<first>\d+),(?<last>\d+)p$/u
const SED_TO_END = /^\d+,\$p$/u
const LINE_COUNT_PREFIXES = ['--lines=', '-n', '-']
const DIGITS = /^\d+$/u
const FROM_LINE = /^\+\d+$/u
const QUOTES = /^['"]|['"]$/gu
const QUOTED_SPAN = /"[^"]*"|'[^']*'/gu
const WHITESPACE = /\s/gu
const HELD_SPACE = '\u{1}'
const ASSIGNMENT = /^\w+=/u
const ALWAYS_BROAD: ReadonlySet<string> = new Set(['find', 'for', 'node', 'python', 'python3'])
const ANALYSIS_PREFIX = 'josh cost:'
const LOOP_HEAD = 'for'
const LOOP_BODY_START = /^do(?:\s+|$)/u
const LOOP_END = /^done(?:\s|$)/u
const SUBSTITUTION = /\$\(|`/u
const FLAG_PREFIX = '-'
const HEREDOC = '<<'
// The launcher script and its subcommand, the first two words past `node`'s own flags.
const BOARD_SCRIPT = 'tools/josh/josh-ready.ts'
const BOARD_COMMAND = 'run:board'
const FRAME_FLAG = '--frame'
const QUIET_NODE_FLAG = /^--(?:disable-warning=\S+|no-warnings)$/u
const LOCATING_SEARCHES: ReadonlySet<string> = new Set(['grep', 'rg'])
const FILES_WITH_MATCHES = '--files-with-matches'
// A bundle of value-less letters holding `l`; a letter taking a value (`rg -t` with its type attached) never joins.
const LIST_BUNDLE = /^-[iIrRsSwxFH]*l[iIrRsSwxFH]*$/u

// `is_piped`: the command is a later stage of a pipeline, so a reader naming no file reads the pipe.
type CommandTest = (
	operands: ReadonlyArray<string>,
	flags: ReadonlyArray<string>,
	is_piped: boolean,
) => boolean

function resolved(file: string): string {
	return path.resolve(process.env['JOSH_HOOK_CWD'] ?? process.cwd(), file)
}

function is_file(file: string): boolean {
	return statSync(resolved(file), { throwIfNoEntry: false })?.isFile() === true
}

function is_directory(file: string): boolean {
	return statSync(resolved(file), { throwIfNoEntry: false })?.isDirectory() === true
}

// A final newline ends the last line rather than starting another.
function line_count(file: string): number {
	if (!is_file(file)) return 0
	const text = readFileSync(resolved(file), 'utf8')

	return text.split('\n').length - (text.endsWith('\n') ? 1 : 0)
}

function is_recursive_flag(flag: string): boolean {
	return LONG_RECURSIVE.has(flag) || (SHORT_FLAGS.test(flag) && RECURSIVE_LETTERS.test(flag))
}

// A search names one file at most past its pattern; any directory is a tree.
function searches_tree(operands: ReadonlyArray<string>, flags: ReadonlyArray<string>): boolean {
	if (flags.some((flag) => is_recursive_flag(flag))) return true

	return operands.slice(1).some((operand) => is_directory(operand))
}

// `rg` recurses by default, so naming no path at all searches the tree — unless it reads a pipe.
function rg_searches_tree(
	operands: ReadonlyArray<string>,
	_flags: ReadonlyArray<string>,
	is_piped: boolean,
): boolean {
	const paths = operands.slice(1)
	if (paths.length === 0) return !is_piped

	return paths.some((operand) => !is_file(operand))
}

function sed_span(script: string): number {
	const groups = SED_RANGE.exec(script)?.groups

	return groups === undefined ? 0 : Number(groups['last']) - Number(groups['first']) + 1
}

// Only a `-n` print range is a read; one past the cap, or to the end of the file, is broad.
function sed_reads_past_cap(
	operands: ReadonlyArray<string>,
	flags: ReadonlyArray<string>,
): boolean {
	if (!flags.includes('-n')) return false
	const [script = ''] = operands

	return SED_TO_END.test(script) || sed_span(script) > READ_LINE_CAP
}

function number_of(word = ''): number | undefined {
	return DIGITS.test(word) ? Number(word) : undefined
}

// `-nN`, `-N` or `--lines=N`; `undefined` for a word that is none of them.
function count_of(word: string): number | undefined {
	const prefix = LINE_COUNT_PREFIXES.find((candidate) => word.startsWith(candidate))
	const rest = prefix === undefined ? '' : word.slice(prefix.length)

	return number_of(rest)
}

// A bare `-n` takes its count as a word of its own: the first operand, wherever the flags sit.
function counted_lines(operands: ReadonlyArray<string>, flags: ReadonlyArray<string>): number {
	const inline = flags.map((flag) => count_of(flag)).find((count) => count !== undefined)
	const separate = flags.includes('-n') ? number_of(operands[0]) : undefined

	return inline ?? separate ?? DEFAULT_HEAD_LINES
}

// `head` / `tail` read past the cap by count, or to the end from a `+N` start.
function ends_past_cap(operands: ReadonlyArray<string>, flags: ReadonlyArray<string>): boolean {
	if (operands.some((word) => FROM_LINE.test(word))) return true

	return counted_lines(operands, flags) > READ_LINE_CAP
}

// A whole-file read of this file runs past the cap; a missing file reads nothing.
function is_past_cap(file: string): boolean {
	return line_count(file) > READ_LINE_CAP
}

function cat_reads_past_cap(operands: ReadonlyArray<string>): boolean {
	return operands.some((operand) => is_past_cap(operand))
}

const COMMAND_TESTS: ReadonlyMap<string, CommandTest> = new Map([
	['grep', searches_tree],
	['rg', rg_searches_tree],
	['sed', sed_reads_past_cap],
	['head', ends_past_cap],
	['tail', ends_past_cap],
	['cat', cat_reads_past_cap],
])

// Whitespace inside a quote does not cut a word: `"in scripts"` is one pattern, not a path.
function held_in_quotes(segment: string): string {
	return segment.replaceAll(QUOTED_SPAN, (span) => span.replaceAll(WHITESPACE, () => HELD_SPACE))
}

function words_of(segment: string): Array<string> {
	const words = shell_tokens
		.words_of(held_in_quotes(segment))
		.map((word) => word.text.replaceAll(QUOTES, '').replaceAll(HELD_SPACE, ' '))
	const start = words.findIndex((word) => !ASSIGNMENT.test(word))

	return start === -1 ? [] : words.slice(start)
}

// A reader whose input is a heredoc reads nothing from disk.
function reads_past_cap(
	segment: string,
	name: string,
	rest: ReadonlyArray<string>,
	is_piped: boolean,
): boolean {
	const test = COMMAND_TESTS.get(name)
	if (test === undefined || segment.includes(HEREDOC)) return false
	const flags = rest.filter((word) => word.startsWith(FLAG_PREFIX))
	const operands = rest.filter((word) => !word.startsWith(FLAG_PREFIX))

	return test(operands, flags, is_piped)
}

// joshuafolkken/kit#9215: one board frame, drawn from a worktree's own source, is how a consultation
// main line reads a terminal UI change (`verify-ui` → "Terminal UI"). It prints one frame to stdout and
// edits nothing, so it is a narrow check; `run:board` without `--frame` starts the live board instead.
// Any other `node` flag can run code of its own (`-e`, `-pe`, `--require`), so only the quiet ones pass.
function is_launcher(script = ''): boolean {
	return script === BOARD_SCRIPT || script.endsWith(`/${BOARD_SCRIPT}`)
}

// With no script word, `slice(-1)` leaves no word after it, so `command` never matches.
function is_board_launch(rest: ReadonlyArray<string>): boolean {
	const script_at = rest.findIndex((word) => !word.startsWith(FLAG_PREFIX))
	const [script, command] = rest.slice(script_at)
	const is_quiet = rest.slice(0, script_at).every((flag) => QUIET_NODE_FLAG.test(flag))

	return command === BOARD_COMMAND && is_launcher(script) && is_quiet
}

// A leading assignment (`NODE_OPTIONS=…`) can load code too, so the segment must start at `node`.
function is_frame_render(segment: string): boolean {
	const [name = '', ...rest] = shell_tokens
		.words_of(segment)
		.map((word) => word.text.replaceAll(QUOTES, ''))

	return name === 'node' && is_board_launch(rest) && rest.includes(FRAME_FLAG)
}

function is_broad_segment(segment: string, is_piped: boolean): boolean {
	if (time_josh_names.josh_command_of(segment).startsWith(ANALYSIS_PREFIX)) return true
	if (is_frame_render(segment)) return false
	const [name = '', ...rest] = words_of(segment)

	return ALWAYS_BROAD.has(name) || reads_past_cap(segment, name, rest, is_piped)
}

// Every stage past a pipeline's first reads the stage before it.
function broad_stages_of(pipeline: string): Array<string> {
	return shell_segments
		.quote_aware_commands_of(pipeline)
		.filter((stage, index) => is_broad_segment(stage, index > 0))
}

// The segments between a `for` head and its `done`, the `do` keyword taken off the first.
function loop_body(segments: ReadonlyArray<string>, head_at: number): Array<string> {
	const rest = segments.slice(head_at + 1)
	const end_at = rest.findIndex((segment) => LOOP_END.test(segment))

	return (end_at === -1 ? rest : rest.slice(0, end_at))
		.map((segment) => segment.replace(LOOP_BODY_START, ''))
		.filter((segment) => segment !== '')
}

function is_operation(segment: string): boolean {
	const name = time_josh_names.josh_command_of_segment(segment)

	return name !== '' && !name.startsWith(ANALYSIS_PREFIX)
}

// joshuafolkken/kit#10062: a loop running only josh operation commands (`run:handoff`,
// `backlog:triage --apply`, …) over listed values investigates nothing, so its `for` head is not broad.
// A head substituting a command's output, or a body running anything else — an aggregation (`cost:`)
// included — keeps it broad; the body's own stages are still tested one by one.
function is_operation_loop(segments: ReadonlyArray<string>, head_at: number): boolean {
	if (SUBSTITUTION.test(segments[head_at] ?? '')) return false
	const body = loop_body(segments, head_at)

	return body.length > 0 && body.every((segment) => is_operation(segment))
}

function is_loop_head(segment: string): boolean {
	return words_of(segment)[0] === LOOP_HEAD
}

function broad_stages(command: string): Array<string> {
	const segments = shell_segments.segments_of(command)

	return segments
		.filter((segment, index) => !(is_loop_head(segment) && is_operation_loop(segments, index)))
		.flatMap((pipeline) => broad_stages_of(pipeline))
}

function is_broad_command(command: string): boolean {
	return broad_stages(command).length > 0
}

function is_location_flag(flag: string): boolean {
	return flag === FILES_WITH_MATCHES || LIST_BUNDLE.test(flag)
}

function is_location_stage(stage: string): boolean {
	const [name = '', ...rest] = words_of(stage)

	return LOCATING_SEARCHES.has(name) && rest.some((word) => is_location_flag(word))
}

// joshuafolkken/kit#9981: a search printing file names only (`grep -rl`, `rg -l`) locates rather than
// reads, so its output stays small; every broad stage must be one for the command to locate only.
function is_location_search(command: string): boolean {
	const stages = broad_stages(command)

	return stages.length > 0 && stages.every((stage) => is_location_stage(stage))
}

const broad_investigation_shell = {
	READ_LINE_CAP,
	is_broad_command,
	is_file,
	is_location_search,
	is_past_cap,
}

export { broad_investigation_shell }
