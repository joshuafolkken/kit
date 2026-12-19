import { bash_triggers } from './bash-triggers'
import { git_argv } from './git-argv'
import { shell_segments } from './shell-segments'

// The trigger and the delivered text behind the `git-force` row of `delivered-rules.ts`.
// Group 1 of the three Bash-string gaps: a force push or a branch delete
// spelled in a way the `deny` glob cannot express.
//
// **The deny list stops the spellings a glob can reach and no others.** `Bash(git push *--force*)` and
// `Bash(git push * -f)` catch the flag written after the arguments; `Bash(git branch -d*)` /
// `Bash(git branch -D*)` catch a delete. But a combined short cluster (`git push -uf`), a `git -C
// <path>` prefix, and the colon-form delete (`git push origin :branch`) all pass every entry, because
// none of them puts the literal the glob keys on where the glob looks (`operating-rules.md`). Reading
// the argv is what makes the judgement independent of the spelling.
//
// **It fires on every occurrence, not once per run.** A force push is destructive every time it is
// issued, so refused-once-and-free-after would put the second one back on the run's self-restraint —
// the disposition `run-tail-rule.ts` takes for the same reason.

// A force push. The long forms all open with `--force` (`--force`, `--force-with-lease[=ref]`,
// `--force-if-includes`); `-f` and any cluster carrying `f` are the short forms; a bare `--delete` and
// a cluster carrying `d` are the delete flags; and a refspec carries the force or delete in its own
// spelling — a leading `+` forces the update (`+main:main`, `+:branch`) and an empty source side
// deletes (`:branch`). Both open the refspec with a character the deny list cannot match as a literal.
const FORCE_LONG_PREFIX = '--force'
const DELETE_LONG = '--delete'
// `--mirror` force-updates every remote ref to the local set and deletes the rest; `--prune` deletes
// every remote branch with no local counterpart. Both are a delete with no refspec to read.
const DESTRUCTIVE_PUSH_LONG: ReadonlySet<string> = new Set([DELETE_LONG, '--mirror', '--prune'])
const PUSH_SHORT_LETTERS = 'fd'
const FORCE_OR_DELETE_REFSPEC = /^[+:]/u

function is_force_or_delete_push(args: ReadonlyArray<string>): boolean {
	return args.some(
		(argument) =>
			argument.startsWith(FORCE_LONG_PREFIX) ||
			DESTRUCTIVE_PUSH_LONG.has(argument) ||
			git_argv.short_cluster_has(argument, PUSH_SHORT_LETTERS) ||
			FORCE_OR_DELETE_REFSPEC.test(argument),
	)
}

// A branch delete: `--delete`, `-d` (delete), or `-D` (force delete), including a cluster carrying
// either letter. `-m` (rename), `-a` / `-r` (list) and `-f` (force-create) are deliberately not here —
// this rule is the delete the deny glob misses, not every branch mutation.
const BRANCH_DELETE_LETTERS = 'dD'

function is_branch_delete(args: ReadonlyArray<string>): boolean {
	return args.some(
		(argument) =>
			argument === DELETE_LONG || git_argv.short_cluster_has(argument, BRANCH_DELETE_LETTERS),
	)
}

const PUSH_SUBCOMMAND = 'push'
const BRANCH_SUBCOMMAND = 'branch'

function is_destructive_segment(segment: string): boolean {
	const call = git_argv.parse(segment)

	if (call === undefined) return false

	if (call.subcommand === PUSH_SUBCOMMAND) return is_force_or_delete_push(call.args)

	return call.subcommand === BRANCH_SUBCOMMAND && is_branch_delete(call.args)
}

// A shell line carries several commands, so each segment is judged on its own — a `git push --force`
// quoted inside another command's argument is read as the write it is not, exactly as every other
// trigger in this directory reads its own.
function is_force_or_delete(command: string): boolean {
	return shell_segments.commands_of(command).some((segment) => is_destructive_segment(segment))
}

// The instruction in the shape a refusal can carry: what the command does and the one route left. The
// spellings the deny glob misses are pinned on `is_force_or_delete`, not repeated in the text. There is no "safe reissue" the way a backgrounded push is for
// `run-tail` — a force push and a branch delete are Tier C, so the honest next move is a person's, in
// their own terminal.
const GIT_FORCE_REASON =
	'⛔ force push or branch delete: this rewrites or removes shared history, which is Tier C and needs ' +
	'explicit current-turn user instruction. Push with `pnpm josh git`; leave a force push or branch ' +
	"delete to the user's own terminal. This rule fires on every occurrence " +
	'(`prompts/collaboration-workflow/operating-rules.md`).'

// The row itself, so `delivered-rules.ts` spreads one entry. `decide` returns true so it refuses every
// occurrence; it declares no `keeps` — not force-pushing is the absence of a call, not a call, so the
// row is reported unmeasured rather than scored on an act that does not exist.
const ROW = {
	id: 'git-force',
	is_trigger: bash_triggers.on_bash_command(is_force_or_delete),
	reason: GIT_FORCE_REASON,
	decide: (): boolean => true,
	about: {
		title: 'Force push / branch delete',
		brief:
			'`git push --force` / `git branch -D` → push with `pnpm josh git`; leave a force push or delete to the user',
		topic: '`operating-rules.md`',
		fires:
			'a `git push` / `git branch` read as force (`--force` / `-f` / `-uf` …) or delete (`--delete` / `-d` / `-D` / `:branch`) in any spelling. Every occurrence',
		quiet: 'a plain `git push` / `git branch`',
	},
}

const git_force = {
	GIT_FORCE_REASON,
	ROW,
	is_force_or_delete,
}

export { git_force }
