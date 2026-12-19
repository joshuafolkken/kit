import type { DeliveredRule } from './delivered-rules'

// The `Stop` hook's rows; `stop:guard` judges every stop. A row with a fixed answer runs it itself and
// blocks only when that fails; a row that needs judgement blocks the stop while it holds. They have no
// guard row, so the listing reads their description from here.

// A guard row also carries its `reason`, which the ledger names an older line by (`role-rules.ts`).
type StopRule = Pick<DeliveredRule, 'about' | 'id'> & Partial<Pick<DeliveredRule, 'reason'>>

const STOP_GUARD = 'pnpm josh stop:guard'
const CONCISE_REPLY_TOPIC = '`prompts/collaboration-workflow/principles.md` → "concise-reply"'

const ROWS: ReadonlyArray<StopRule> = [
	{
		id: 'stop-notify',
		about: {
			title: 'Stop notification',
			brief:
				'a stop on a held tree with no notify → the hook sends it; if refused, `pnpm josh notify --task-type confirmation`',
			topic: '`rule-delivery.md` → "stop-notify"',
			entry: STOP_GUARD,
			fires:
				'a stop with the work tree held and no `confirmation` notify that turn. Sends the notify itself; blocks only when the send fails',
			quiet: 'no hold, a `confirmation` notify on the tail, or a pre-gate cut taken',
		},
	},
	{
		id: 'hold-release',
		about: {
			title: 'Hold release',
			brief:
				'a stop on a clean tree with the `run:hold` record left → the hook releases it; refused → `pnpm josh run:release <N>`',
			topic: '`.claude/skills/workflow-commands/working-tree-hold.md`',
			entry: STOP_GUARD,
			fires:
				'a stop on a clean tree with the `run:hold` record still in place. Releases the hold itself; blocks only when that fails',
			quiet:
				'a dirty tree (a `halfrun` stop before the commit, a `needs-human-review` stop) or already released',
		},
	},
	{
		id: 'lane-stop-park',
		about: {
			title: 'Lane child end without a park',
			brief:
				'a lane child ending its turn unparked with no ship → `pnpm josh run:park <N> …` or `pnpm josh ship --detach`',
			topic: '`.claude/skills/workflow-commands/backlogrun-park.md` → "park and continue"',
			entry: STOP_GUARD,
			fires:
				'a dispatched lane child ending its turn unparked, with no ship running or succeeded. Blocks the stop once',
			quiet: 'not a lane child, parked, a ship running or succeeded, or a pre-gate cut taken',
		},
	},
	{
		id: 'lane-index',
		about: {
			title: 'Lane child index permission',
			brief:
				'a lane reply asking a person to allow `git add` / commit → commit it yourself with `pnpm josh git -y`',
			topic: '`.claude/skills/workflow-commands/chain-rule.md` → "A lane child"',
			entry: STOP_GUARD,
			fires:
				'a dispatched lane child whose last reply asks a person for permission to change the git index. Blocks the stop; hands over `pnpm josh git -y`',
			quiet: 'not a lane child, or a reply naming an index command without asking for permission',
		},
	},
	{
		id: 'filing-offer',
		about: {
			title: 'Offer to file',
			brief:
				'an unattended run ending on an offer to file ("shall I file…") → file it now with `pnpm josh issue:file`',
			topic: '`.claude/skills/workflow-commands/observation-filing.md`',
			entry: STOP_GUARD,
			fires:
				'an unattended run (a kit-launched headless session, a lane child, a `backlogrun` parent) whose last reply offers to file without filing. Blocks the stop',
			quiet:
				'an interactive session, already filed, inside a fence or quote, a named third-party `owner/repo`, or an unknown owner',
		},
	},
	{
		id: 'deferral-owner',
		about: {
			title: 'Deferral owner',
			brief:
				'a reply saying "decide / investigate / file later" with no owner → name the `#N`, a filing draft or why it is untracked',
			topic: CONCISE_REPLY_TOPIC,
			entry: STOP_GUARD,
			fires:
				'any session whose last reply recommends deciding, investigating or filing later with no `#N`, filing draft or reason not to track in that paragraph. Blocks the stop',
			quiet:
				'an owner in the same paragraph, inside a fence or quote, a named third-party `owner/repo`, or an unknown owner',
		},
	},
	{
		id: 'command-block',
		about: {
			title: 'Command in its own block',
			brief:
				'a list item or table cell that is one `pnpm josh … <args>` span → put the command in its own fenced code block',
			topic: CONCISE_REPLY_TOPIC,
			entry: STOP_GUARD,
			fires:
				'a reply with a list item that is one inline code span (or a run word and the span), or a table row whose last cell is one, the span opening with `cd` / `gh` / `git` / `pnpm` followed by `&&` or at least three more words. Blocks the stop',
			quiet:
				'a command in a fenced block, on a quote line or in prose, one cited with its result or explained in its item, a cell followed by another, a shorter span such as `pnpm josh gate`, or a headless session',
		},
	},
	{
		id: 'design-consultation',
		about: {
			title: 'Design decision goes to the design model',
			brief:
				'an `Auto-decided:` line or `推奨と理由` column with no design call → dispatch `design-consultant` that turn',
			topic:
				'`.claude/skills/workflow-commands/delegation.md` → "A design decision goes to the design model"',
			entry: STOP_GUARD,
			fires:
				'a reply with a line starting `Auto-decided:` (not `Auto-decided（運用）:`) or a table column named exactly `推奨と理由` (not `推奨と理由（運用）`), or a prompt holding a `JOSH_DESIGN_PROMPT_WORDS` request word (default `考えて`, `提案して`, `設計:` …), in a turn that dispatched no `design-consultant` on `JOSH_DESIGN_MODEL`. Blocks the stop',
			quiet:
				'a launched session, a delegated unit, a main line already on the design model, or neither signal',
		},
	},
]

const stop_rule_rows = { ROWS }

export type { StopRule }
export { stop_rule_rows }
