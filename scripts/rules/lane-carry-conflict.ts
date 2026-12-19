import type { HookContext } from '#scripts/hooks/hook-context'
import { platform_temporary } from '#scripts/josh/platform-temporary'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { bash_triggers } from './bash-triggers'
import { shell_segments } from './shell-segments'

// A dispatched lane child is stopped from running its parent's budget commands, and told the live
// carry record is its parent's rather than a competing run.
//
// **A child read its own parent as a competitor and refused to implement.** On 2026-09-21, inside
// `backlogrun #2252`, a lane launched for #2258 stopped before touching a line: the child ran
// `pnpm josh run:merge`, was answered `busy`, and read that as another session holding the run budget
// over the same Issue. It parked #2258 with `needs-decision` and exited. **The "other session" was the
// parent that launched it** — the parent holds the repository's one carry budget, and every lane
// shares the common git directory that budget is keyed on, so the live owner a lane child reads is
// always its parent. `run:merge` and `run:carry` are the parent's own budget/ownership commands; a
// child has no business running either, and the `busy` it gets back is never a competitor.
//
// **The judgement material already exists.** `JOSH_LANE_CHILD` (`lane-child-marker.ts`) is the same
// mechanical human-or-child fact the pre-gate cut and the interactive-ask refusal already read: a
// person working in a lane carries no mark and sees no refusal, and a mark naming a *different* issue
// leaked in from a parent session and is read as absent. The budget/ownership path reads it here so
// the parent's record is resolved as the child's own parent, not a conflict.
//
// **The stop is one shell call, so the rule is delivered rather than resident** — a lane child is
// always a `claude -p` process, so this leaves residency entirely
// (`prompts/collaboration-workflow/rule-delivery.md`). It fires on every occurrence, not once per run:
// a child must never run these commands, so the route is always "continue implementing", never a
// reissue — the disposition `git-force.ts` takes for the same
// "must never happen" reason.

// The parent backlogrun budget/ownership commands. A child never runs either: `run:carry` begins and
// advances the run budget the parent owns, and `run:merge` counts a returned child into it. Named in
// canonical form only — `shell_segments.is_josh_command` canonicalizes an alias before the match.
// `run:handoff-lanes` runs `run:carry --cut` as a subprocess this guard never sees, so it is named too.
const MERGE_COMMAND = 'run:merge'
const HANDOFF_COMMAND = 'run:handoff-lanes'
const RUN_BUDGET_COMMANDS: ReadonlySet<string> = new Set([
	MERGE_COMMAND,
	'run:carry',
	HANDOFF_COMMAND,
])

// **A `run:carry` call prefixed with a non-empty `JOSH_TEMP_ROOT` cannot reach the parent's record**,
// because every record it keeps is a `stamp_path` under that root. It is how
// live evidence of it is taken, so it is let through rather than refused — refusing it is what sent a
// child round the guard to the bare CLI, which then ended its parent's record. `run:merge` stays
// refused under any root: besides its record it syncs main, closes lanes and writes to GitHub, none of
// which a redirected root moves. Only a leading
// assignment counts: an `export` in an earlier segment is not read, and is refused as before. A bare
// variable is refused too: shell state does not survive between tool calls, so `$EV` set in an
// earlier call expands to nothing here, and an empty root is the live run's default one.
//
// One leading assignment, its value read as the shell reads it: a run of quoted strings, `$(…)`
// substitutions (one nested level) and plain characters, so a space inside a quote or a substitution
// does not end it. Cut at the first space, `JOSH_TEMP_ROOT=$(mktemp -d -t ev) pnpm josh run:merge`
// left `ev) pnpm …` behind, whose head the command reader rejects, and slipped the refusal.
const LEADING_ASSIGNMENT = String.raw`[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\$\((?:[^()]|\([^()]*\))*\)|[^\s"'])*\s+`

const REDIRECTED_PREFIX = new RegExp(
	String.raw`^(?:${LEADING_ASSIGNMENT})*${platform_temporary.TEMP_ROOT_KEY}=(?!""|''|\s|$|"?\$\{?[A-Za-z_])`,
	'u',
)

// The budget commands with an effect outside the temp root, so a redirected root does not isolate them.
// `run:handoff-lanes` reads the shared lane registry and sends the hand-off Telegram.
const SHARED_STATE_COMMANDS: ReadonlySet<string> = new Set([MERGE_COMMAND, HANDOFF_COMMAND])

// The leading assignments, stripped before the command is read. The shared command reader unwraps
// `$(…)` into the command position — the subshell is the real work in a cost row — so without this
// `JOSH_TEMP_ROOT="$(mktemp -d)" pnpm josh run:merge` read as `mktemp` and slipped the refusal.
const LEADING_ASSIGNMENTS = new RegExp(`^(?:${LEADING_ASSIGNMENT})*`, 'u')

function is_budget_segment(segment: string): boolean {
	const commands = REDIRECTED_PREFIX.test(segment) ? SHARED_STATE_COMMANDS : RUN_BUDGET_COMMANDS

	return shell_segments.is_josh_command(segment.replace(LEADING_ASSIGNMENTS, ''), commands)
}

// A segment that invokes one of the parent's budget commands. Segment-wise and alias-expanded for the
// reason every command predicate in this directory is: one shell line carries several commands, and a
// name quoted inside a body is not the command being invoked.
function invokes_budget_command(command: string): boolean {
	return shell_segments.segments_of(command).some((segment) => is_budget_segment(segment))
}

// **The command test comes first and the world is consulted second**, so the `is_child_of` read — the
// dispatch mark against this checkout's own issue — runs only on the handful of calls that invoke a
// budget command, not on every `Bash` call in the run. A person working in a lane carries no mark and
// sees no refusal, exactly as `lane-park.ts` gates its own reads.
function is_carry_conflict(command: string, context: HookContext): boolean {
	if (!invokes_budget_command(command)) return false

	return lane_child_marker.is_child_of(context.cwd, context.env)
}

// The instruction in the shape a refusal can carry: what the child cannot do, why the record is not a
// conflict, and the mechanical branch to take instead — continue, never park or ask. Its history is
// `docs/maintainers/rule-delivery-rationale.md` → "Why a refusal is the action and the next command".
// Apostrophes are avoided so the single-quoted literal needs no escaping, as the sibling reasons do.
const LANE_CARRY_CONFLICT_REASON =
	'⛔ lane child carry conflict: this session is a dispatched lane child, and ' +
	'`run:merge` / `run:carry` are the parent budget commands; the live record belongs to the parent, ' +
	'not to a competing run. Continue implementing this Issue: no `needs-decision`, no Telegram. ' +
	'Live `run:carry` evidence takes a fresh `JOSH_TEMP_ROOT`; `run:merge` is refused under any root, ' +
	'on every occurrence.'

// The row itself, so `delivered-rules.ts` spreads one entry. `is_trigger` reads the input through
// `on_bash_command` — the `Bash` tool-name gate every command row shares — and `decide` returns true
// so it refuses every occurrence. It declares no `keeps`: continuing is the absence of a call, not a
// call, so the row is reported unmeasured rather than scored on an act that does not exist
// (`git-force.ts`).
const ROW = {
	id: 'lane-carry-conflict',
	is_trigger: bash_triggers.on_bash_command(is_carry_conflict),
	reason: LANE_CARRY_CONFLICT_REASON,
	decide: (): boolean => true,
	about: {
		title: 'Lane child carry commands',
		brief:
			'a lane child running `pnpm josh run:merge` / `run:carry` → leave them to the parent; keep implementing the Issue',
		topic: '`.claude/skills/workflow-commands/backlogrun-lanes.md`',
		fires:
			'a dispatched lane child running `pnpm josh run:merge` / `run:carry` / `run:handoff-lanes`. Every occurrence',
		quiet: 'not a lane child — the parent owns the run budget',
	},
}

const lane_carry_conflict = {
	LANE_CARRY_CONFLICT_REASON,
	ROW,
	invokes_budget_command,
	is_carry_conflict,
}

export { lane_carry_conflict }
