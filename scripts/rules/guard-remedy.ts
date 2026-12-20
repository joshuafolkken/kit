// Every `PreToolUse` and `Stop` guard, classed by what its refusal asks for (joshuafolkken/kit#3920),
// with the reason it cannot run itself instead.
//
// **A refusal whose right form follows from the call alone is a wasted round trip.** The model reissues
// the call the refusal already described, at the run's whole context. Where that form is mechanical
// and stays the same tool, the hook runs it instead (`rule-rewrite.ts`) and says what it changed. Every
// other refusal asks for something the call does not carry: another tool, another command and its
// arguments, or a decision.
//
// `rewrite` means the row rewrites where it can and refuses where it cannot; `judgment` means it always
// refuses. **`why` is required**: a guard is the third rung of `principles.md` → "automate-first", so
// each row says why a command or the hook running the step cannot replace it. `guard-remedy.test.ts`
// pins that every guard is classed with a non-empty `why` and that each `rewrite` row has one.

type Remedy = 'rewrite' | 'judgment'

interface GuardRemedy {
	remedy: Remedy
	// Why the hook cannot make the step itself — printed by `rule:list` as `not automated`.
	why: string
	// Set on the rows whose call must not run at all: `rule:value` keeps them whatever they measure.
	is_no_run?: true
}

const REWRITTEN =
	'the hook makes the same call right itself; it refuses only a spelling it cannot rewrite'
const ANOTHER_TOOL = 'the right form is another tool, which `updatedInput` cannot switch to'
const ANOTHER_COMMAND = 'the right act is another command, whose arguments the call does not carry'
const NO_RUN = "the call must not run at all, or only on a person's word — refusing is the remedy"
// The `Stop` rows that already run their step: each blocks only on the case the hook cannot finish.
const STOP_NOTIFY = 'the hook sends the notify itself; it blocks only when the send fails'
const HOLD_RELEASE = 'the hook releases the hold itself; it blocks only when that release fails'
const FILING_OFFER = 'the filing needs a title and a body only the model can write'
const LANE_STOP_PARK =
	'the reason, options and recommendation are known only to the model that stopped'
const LANE_INDEX =
	'the hook judges a finished reply; resolving the conflict and continuing is the model’s work'
const CONCISE_REPLY =
	'the one-line follow-up and shorter later replies are prose only the model can write'
const REPLY_CLOSE =
	'whether anything is left, and what, is known only to the model that did the work'
const DEFERRAL_OWNER =
	'which Issue owns the deferral, or why it is not tracked, is the model’s call'
const NARROW_ENOUGH = 'which reading is narrow enough to keep is the author’s call'
// The rewrite is of the call before the loop, not of the loop: the loop has no mechanical right form.
const TIMED_CHECK =
	'the hook gives a started child’s untimed foreground josh check `timeout: 600000` itself; the wait loop has no right form to rewrite to, so it is refused'

function rewrite(why: string = REWRITTEN): GuardRemedy {
	return { remedy: 'rewrite', why }
}

function judgment(why: string): GuardRemedy {
	return { remedy: 'judgment', why }
}

function no_run(): GuardRemedy {
	return { remedy: 'judgment', why: NO_RUN, is_no_run: true }
}

const GUARD_REMEDIES: Readonly<Record<string, GuardRemedy>> = {
	// The rewrites: each fix is the same call made right.
	'piped-verification': rewrite(), // wrapped in `(set -o pipefail; …)`
	'issue-comments': rewrite(), // the same Issue's comments read on the same line
	'lane-background': rewrite(), // a lane child's `ship` run in the foreground (`pretool-guard.ts`)
	'reviewer-foreground': rewrite(), // a lane child's `reviewer` given `run_in_background: false`
	'design-foreground': rewrite(), // a `design-consultant` given `run_in_background: false`
	'file-body': judgment(ANOTHER_TOOL), // Edit or Write
	'file-rewrite': judgment(ANOTHER_TOOL), // Edit
	'sed-in-place': judgment(ANOTHER_TOOL), // Edit
	'shell-body': judgment(
		"which part of the body the shell was meant to expand is the author's, not the hook's",
	),
	'credential-body': judgment(
		'which text is the credential, and what replaces it, is the author’s',
	),
	'rule-body': judgment('a trigger-plus-pointer line is written, not derived'),
	'direct-filing': judgment(ANOTHER_COMMAND),
	'unasked-filing': no_run(),
	'split-filing': judgment('which producer merges which branch in is the session’s call'),
	'from-user-quote': judgment(
		'which of the person’s words the relayed comment quotes is the author’s',
	),
	'unordered-stop': no_run(),
	// A standalone `gh issue comment <N> --body-file <path>` run as `pnpm josh issue:comment`; an inline
	// `--body` is refused, since `issue:comment` trims it and expands `\n` (joshuafolkken/kit#7330).
	'direct-issue-comment': rewrite(),
	'direct-issue-read': rewrite(), // a `gh issue view <N>` (flags, `--json`, `cd` lead, loop) or `gh api …/issues/<N>` run as `pnpm josh issue:read <N>…`
	'direct-git-status': judgment(
		'the refusal is spent once per run and its reissue passes, so a rewrite saves at most one ' +
			'round trip while trading the long-format listing the call asked for for porcelain',
	),
	'direct-vitest-run': rewrite(), // a one-command `vitest run <file>…` run as `pnpm josh test:related <file>…`
	'pr-merge': judgment(ANOTHER_COMMAND),
	'josh-git-bare': judgment(ANOTHER_COMMAND),
	'run-tail': judgment(ANOTHER_COMMAND),
	'pre-gate-cut': judgment(ANOTHER_COMMAND),
	'implementation-cut': judgment(ANOTHER_COMMAND),
	'round-one-check-related': judgment(ANOTHER_COMMAND),
	'repeat-check-related': judgment(ANOTHER_COMMAND),
	'early-heartbeat': judgment(ANOTHER_COMMAND),
	'poll-loop': judgment(ANOTHER_COMMAND),
	'poll-loop-child': rewrite(TIMED_CHECK),
	'lane-park': judgment(ANOTHER_COMMAND),
	'agent-model': rewrite(), // a `general-purpose` dispatch given the routine `sonnet` model
	'investigator-foreground': rewrite(), // an `investigator` given `run_in_background: false`
	'consultation-investigation': judgment(NARROW_ENOUGH),
	'consultation-investigation-codex': judgment(NARROW_ENOUGH),
	'consultation-handoff': judgment(ANOTHER_COMMAND),
	'lane-carry-conflict': judgment(ANOTHER_COMMAND),
	'lane-direct-tool': rewrite(), // a one-command line behind `pnpm josh reserved-run <weight> --`
	'lane-spilled-read': rewrite(), // a lane child's spilled-result `Read` given a `limit`
	'timed-rerun': judgment(ANOTHER_COMMAND),
	'oracle-consulted': judgment(ANOTHER_COMMAND),
	'test-declared': judgment(ANOTHER_COMMAND),
	batching: judgment(ANOTHER_COMMAND),
	investigation: judgment(ANOTHER_COMMAND),
	'duplicate-read': judgment(ANOTHER_COMMAND),
	'run-watcher': judgment(ANOTHER_COMMAND),
	'parent-cut': judgment(ANOTHER_COMMAND),
	'issue-watch': judgment(ANOTHER_COMMAND),
	'third-party-write': no_run(),
	'git-force': no_run(),
	'worktree-mutation': no_run(),
	'index-mutation': no_run(),
	'destructive-command': no_run(),
	'repo-admin': no_run(),
	'protected-file': no_run(),
	egress: no_run(),
	'memory-durable-write': judgment(
		'the prompt/doc change that replaces the memory is prose only the model can write',
	),
	// The `Stop` rows: the hook judges a finished reply, so it has no call to rewrite.
	'stop-notify': judgment(STOP_NOTIFY),
	'filing-offer': judgment(FILING_OFFER),
	'lane-stop-park': judgment(LANE_STOP_PARK),
	'lane-index': judgment(LANE_INDEX),
	'deferral-owner': judgment(DEFERRAL_OWNER),
	'hold-release': judgment(HOLD_RELEASE),
	'concise-reply': judgment(CONCISE_REPLY),
	'reply-close': judgment(REPLY_CLOSE),
	'command-block': judgment('where each command block goes in the reply is the model’s to write'),
	'design-consultation': judgment('the question the design unit weighs is the model’s to write'),
}

// A row family shares one class: `oracle-consulted:pkg:scout` is an `oracle-consulted` row.
const FAMILY_SEPARATOR = ':'

function entry_of(id: string): GuardRemedy | undefined {
	return GUARD_REMEDIES[id] ?? GUARD_REMEDIES[id.split(FAMILY_SEPARATOR)[0] ?? '']
}

function remedy_of(id: string): Remedy | undefined {
	return entry_of(id)?.remedy
}

function why_of(id: string): string | undefined {
	return entry_of(id)?.why
}

function is_rewrite(id: string): boolean {
	return remedy_of(id) === 'rewrite'
}

// A row family resolves as `remedy_of` does: `git-force:<x>` is a `git-force` row.
function is_no_run(id: string): boolean {
	return entry_of(id)?.is_no_run === true
}

const guard_remedy = {
	GUARD_REMEDIES,
	is_no_run,
	is_rewrite,
	remedy_of,
	why_of,
}

export type { GuardRemedy, Remedy }
export { guard_remedy }
