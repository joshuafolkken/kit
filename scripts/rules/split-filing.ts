import { execFileSync } from 'node:child_process'
import { git_utilities } from '#scripts/git/constants'
import type { GuardRun } from '#scripts/josh/hook-decision'
import { run_handoff_args, type WorkflowHandoff } from '#scripts/run/handoff/run-handoff-args'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { time_josh_names } from '#scripts/time-runtime/time-josh-names'
import { time_shell } from '#scripts/time-runtime/time-shell'
import { bash_triggers } from './bash-triggers'
import { last_prompt } from './last-prompt'
import { shell_segments } from './shell-segments'
import { tail_commands } from './tail-commands'
import { unasked_filing } from './unasked-filing'

// The `split-filing` row, the sibling of `unasked-filing`: a session's work is filed once, as one
// Issue (`no-filing.md` → "work-branches"). A no-filing session briefed producers on two `wip/<name>`
// branches and filed the one it finished while the other, never merged in, waited for an Issue of its
// own. **A branch this session briefed** (`producer:brief <name>`, read off its own transcript, so a
// stale branch of another session never counts) **must be inside the filing**: the `--wip` branch or
// its ancestor, named by `--held`, or already landed on `origin/main`. A branch git does not hold has
// nothing to merge and passes.
//
// **git is asked synchronously**, as `git_common_directory` asks it: a rule's stand-down is synchronous,
// and only a `run:handoff … new` line, a rare call, reaches it.

const BRIEF_COMMAND = 'josh producer:brief'
const HANDOFF_COMMAND = 'josh run:handoff'
const LANDED = 'origin/main'
const GIT_TIMEOUT_MS = 5000

const SPLIT_FILING_REASON =
	'⛔ split filing: a briefed `wip/<name>` is not merged into the `--wip` branch, landed or ' +
	'`--held`. Merge it: `pnpm josh git:checkpoint <kept> "<what>" --merge <name>`, then file once; ' +
	'one landing alone → `--held <name>` (the Issue waits, no `auto-ok`, until it has a taker). Fires on every call ' +
	'(`prompts/collaboration-workflow/no-filing.md` → "work-branches").'

// The arguments a josh signature passes after `command`, or `undefined` for another command.
function arguments_of(signature: string, command: string): Array<string> | undefined {
	if (!signature.startsWith(`${command} `)) return undefined

	return signature
		.slice(command.length + 1)
		.split(' ')
		.filter((word) => word !== '')
}

function brief_branch(signature: string): ReadonlyArray<string> {
	const [name] = arguments_of(signature, BRIEF_COMMAND) ?? []
	if (name === undefined || name.startsWith('-')) return []

	return [run_handoff_args.wip_branch(name) ?? name]
}

// Every `wip/<name>` the session's own `producer:brief` calls named.
function briefed_branches(text: string): ReadonlySet<string> {
	const signatures = tail_commands
		.prior_bash_commands(text)
		.flatMap((command) => time_josh_names.josh_signatures_of(command))

	return new Set(signatures.flatMap((signature) => brief_branch(signature)))
}

function workflow_of(signature: string): ReadonlyArray<WorkflowHandoff> {
	const argv = arguments_of(signature, HANDOFF_COMMAND)
	if (argv === undefined) return []
	const handoff = run_handoff_args.parse(argv)

	return handoff.kind === 'workflow' ? [handoff] : []
}

// The `run:handoff` line's parsed arguments, or `undefined` when the call carries none.
function handoff_of(command: string): WorkflowHandoff | undefined {
	const [handoff] = time_josh_names
		.josh_signatures_of(command)
		.flatMap((signature) => workflow_of(signature))

	return handoff
}

function git_succeeds(arguments_: ReadonlyArray<string>, cwd: string): boolean {
	try {
		execFileSync(git_utilities.get_git_command_for_spawn(), [...arguments_], {
			cwd,
			stdio: 'ignore',
			timeout: GIT_TIMEOUT_MS,
		}) // NOSONAR

		return true
	} catch {
		return false
	}
}

function is_inside(branch: string, of: string | undefined, cwd: string): boolean {
	if (of === undefined) return false

	return branch === of || git_succeeds(['merge-base', '--is-ancestor', branch, of], cwd)
}

function is_held(branch: string, handoff: WorkflowHandoff): boolean {
	return handoff.held?.includes(branch) === true
}

function has_branch(branch: string, cwd: string): boolean {
	return git_succeeds(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], cwd)
}

function is_split(branch: string, handoff: WorkflowHandoff, cwd: string): boolean {
	if (is_held(branch, handoff) || !has_branch(branch, cwd)) return false

	return !is_inside(branch, handoff.wip, cwd) && !is_inside(branch, LANDED, cwd)
}

function files_new(command: string): boolean {
	return shell_segments
		.segments_of(command)
		.some((segment) => unasked_filing.is_handoff_new(segment))
}

function filing_branches(handoff: WorkflowHandoff | undefined): ReadonlyArray<string> {
	if (handoff === undefined) return []

	return [...(handoff.wip === undefined ? [] : [handoff.wip]), ...(handoff.held ?? [])]
}

// Every `wip/<name>` an earlier `run:handoff … new` of this session already filed, as `--wip` or
// `--held`: that branch stays until its PR merges, and is no longer this filing's to carry.
function filed_branches(text: string): ReadonlySet<string> {
	const filings = tail_commands.succeeded(text, files_new)

	return new Set(filings.flatMap((command) => filing_branches(handoff_of(command))))
}

// The briefed branches this filing leaves out.
function split_branches(
	handoff: WorkflowHandoff,
	text: string,
	cwd: string,
): ReadonlyArray<string> {
	const filed = filed_branches(text)
	const open = [...briefed_branches(text)].filter((branch) => !filed.has(branch))

	return open.filter((branch) => is_split(branch, handoff, cwd))
}

// The stand-down: every branch the session briefed is inside the filing, or an earlier one.
function is_one_filing(tail: string, call: GuardedCall, run: GuardRun): boolean {
	const handoff = handoff_of(time_shell.bash_command(call.input))
	if (handoff === undefined) return true
	const text = last_prompt.session_reach(tail, run.transcript)

	return split_branches(handoff, text, run.context.cwd).length === 0
}

// `decide` returns true so it refuses every occurrence; one filing stands it down first.
const ROW = {
	id: 'split-filing',
	is_trigger: bash_triggers.on_bash_command(files_new),
	reason: SPLIT_FILING_REASON,
	already_satisfied: is_one_filing,
	decide: (): boolean => true,
	about: {
		title: 'Split filing',
		brief:
			'`run:handoff … new` with a briefed `wip/<name>` unmerged → `pnpm josh git:checkpoint <kept> "<what>" --merge <name>`',
		topic: '`prompts/collaboration-workflow/no-filing.md` → "work-branches"',
		fires:
			'`pnpm josh run:handoff <keyword> new` while a `wip/<name>` this session ran `producer:brief` on is not the `--wip` branch, merged into it, landed on `origin/main` or under `--held`. Every occurrence',
		quiet:
			'every briefed branch merged into the `--wip` branch, landed or under `--held`; a branch git no longer holds; a branch no `producer:brief` of this session named; a branch an earlier `run:handoff … new` of this session named under `--wip` or `--held`',
	},
}

const split_filing = { ROW }

export { split_filing }
