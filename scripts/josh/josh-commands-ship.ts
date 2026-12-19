import { OPTIONAL_ENV_FILE_FLAGS, type CommandEntry } from './josh-command-types'

const OUTPUT = '--output <path>'
const OWNER = '--owner <pid>'
const ISSUE_WITH_OPTIONS = '<issue> [options]'

// The merge, review-launch, tail and ship commands, split out of `josh-commands-ai.ts` when each
// command's usage moved onto its entry (#4185). `AI_COMMANDS` spreads this in at the same place, so the
// map keeps its order.

const SHIP_COMMANDS: Record<string, CommandEntry> = {
	'run:merge': {
		script: 'scripts/run/merge/run-merge-main.ts',
		description:
			'Collapse a backlogrun merge event into one call: confirm the child, do the post-merge steps, offer the next child',
		category: 'AI tools',
		reference: [ISSUE_WITH_OPTIONS, 'automation', ['git', 'network']],
		tsx_arguments: OPTIONAL_ENV_FILE_FLAGS,
		usage: {
			examples: [
				{
					arguments: '<N> --epic <E> --repo <owner/repo> --output <path>',
					note: 'prints the next child number, or a verdict',
				},
				{ arguments: '<N>', note: 'backlog offer (no epic)' },
			],
			flags: [
				{
					names: ['--epic <E>', '--repo <owner/repo>'],
					description: "offer the epic's next children; omit both for the opted-in backlog.",
				},
				{
					names: [OWNER],
					description:
						"the parent's process, so the carry count respects the ownership guard; omitted, the calling session.",
				},
				{
					names: [OUTPUT],
					description:
						'the transcript the outage and usage-limit splits read; absent, they are off.',
				},
				{
					names: ['--driver'],
					description:
						'the caller is `backlog:drive`, which has no context to cut and asks `backlog:offer` itself, so the merge is never handed back `over` and answers `deferred` in place of the next offer.',
				},
				{
					names: ['--stash'],
					description:
						"before classifying, stash the lane's uncommitted work and comment the `stash:pop` line on the Issue — the stopped-unit recovery.",
				},
			],
		},
	},
	'run:review': {
		script: 'scripts/run/review/run-review-cli.ts',
		description:
			'Start test:pinned in the background, run the gate and, once it is green, write the /code-review brief to a file, printing its path (--join to join them; it stops on an unpinned change)',
		category: 'AI tools',
		reference: [
			'[--code-only] [--unpinned-ok "<reason>"] [--accept-metrics "<reason>"] | --join [--fixing] [--chunk] | --pinned | --push [<slots>]',
			'automation',
			['processes', 'files', 'git', 'network'],
		],
		usage: {
			examples: [
				{
					arguments: '',
					note: 'detach test:pinned, wait for a green gate, write the brief (the interaction brief after it where due) to a file and print its path, then launch a reviewer per brief',
				},
				{
					arguments: '--code-only',
					note: "josh ship's own open: code's brief alone, since the ship opens the interaction brief itself",
				},
				{
					arguments: '--unpinned-ok "only logs"',
					note: 'check beside the pair as ever; the join prints the list and the reason and carries on past unpinned places',
				},
				{
					arguments: '--join',
					note: 'after the review returns: join the gate and test:pinned; exit 3 on an unpinned change',
				},
				{
					arguments: '--join --fixing',
					note: 'the join when round 1 has fixes to make: no grace on test:pinned, left running; prints the unpinned places the cache already holds',
				},
				{
					arguments: '--join --chunk',
					note: '`run:chain`’s join: a gate still running at the `ship:wait` chunk exits 4, `pending` — re-run the same command',
				},
				{
					arguments: '--pinned',
					note: "collect a stopped ship's remaining verdicts before editing or retrying; a lane child waits only for this continuation",
				},
				{
					arguments: '--push 2',
					note: 'launched by a lane open: push and open the PR at a green gate, recording the review plan’s slot count on the ledger',
				},
			],
		},
	},
	// The main line's chain up to the review, folded into one call: `main:merge`, `review:selfcheck`,
	// `check:related` and `run:review` were four round trips re-billing the run's full context each. In
	// kit `command:derive --check` runs before `run:review`, so a hand-edited generated page stops there.
	'run:chain': {
		script: 'scripts/run/review/run-chain-cli.ts',
		description:
			'Open the review, or --join to join, attest, record and recheck it; --ship then ships a clean recheck. Stops at the first refusal with its next action',
		category: 'AI tools',
		reference: [
			'<issue> [--from <stage>] [--unpinned-ok "<reason>"] [--accept-metrics "<reason>"] | <issue> --join [--fixing] [--from <stage>] [--ship "<title> #<N>"] [--unpinned-ok "<reason>"]',
			'automation',
			['processes', 'files', 'git', 'network'],
		],
		usage: {
			examples: [
				{
					arguments: '<N>',
					note: 'after `run:cut <N>` alone: merge main (not in a lane child), check the acceptance map, answer the self-check, run the scoped pair, check the generated pages (kit only), open the review',
				},
				{
					arguments: '<N>',
					note: 'the same, re-run after `pending`: each half (the opening, the `--join`) runs in the background past the `ship:wait` chunk, and the re-run waits on that run (a `--join` first waits on an unread opening)',
				},
				{
					arguments: '<N> --from check:related',
					note: 'resume at the stage a stop named, once the run settled it',
				},
				{
					arguments: '<N> --unpinned-ok "only logs"',
					note: 'forwarded to run:review as given',
				},
				{
					arguments: '<N> --accept-metrics "<why>" --from metrics-totals',
					note: 'after a metrics-totals stop (a total grew, stopped once the check:related group ends; no person is asked): run:review records the growth as `metrics --accept` does',
				},
				{
					arguments: '<N> --from run:review',
					note: 'refused before run:review when the scoped checks are not green, naming `--from check:related`',
				},
				{
					arguments: '<N> --join',
					note: 'join, attest, record, recheck metrics and unpinned; every finding holds for disposition',
				},
				{
					arguments: '<N> --join --fixing',
					note: 'the same, when round 1 has fixes to make',
				},
				{
					arguments: '<N> --join --ship "<title> #<N>"',
					note: 'ship a clean round; title must match the issue. Record interaction review first.',
				},
				{
					arguments: '<N> --join --ship "<title> #<N>" --unpinned-ok "<reason>" --from recheck',
					note: 'after a recheck stop on a place no test can pin: records the reason as run:review does, then rechecks and ships under it',
				},
			],
		},
	},
	// The post-merge sequence a run closed on, folded into one call: commit the
	// observation ledger, read the completion citations and decide the release scope. `observations:flush`,
	// `issue:cite` and `release:scope` were three round trips re-billing the run's full context each.
	'run:tail': {
		script: 'scripts/run/tail/run-tail-cli.ts',
		description:
			'Close a run in one call: return to the default branch, commit the observation ledger, read the citations, decide the release scope',
		category: 'AI tools',
		reference: ['[<issue> ...]', 'automation', ['git', 'network']],
		usage: {
			examples: [
				{ arguments: '<N>', note: 'the closed issue' },
				{ arguments: '<N> <follow-up-N>', note: 'and a follow-up filed this run' },
			],
		},
	},
	// The commit-to-report region a run ships a change on, folded into one call:
	// the gate, the commit/push/PR (`git -y`), the CI-wait merge (`followup`) and the report bookkeeping
	// (`run:tail`) were four round trips re-billing the run's full context each. It stops at the first
	// failed step and names it, so the run reads only the step to fix.
	ship: {
		script: 'scripts/run/ship/run-ship-cli.ts',
		// `.env` rather than the ambient environment: parking a lane child past the relaunch cap
		// sends a Telegram warning, which needs the credentials.
		tsx_arguments: OPTIONAL_ENV_FILE_FLAGS,
		description:
			'Ship a change in one call: gate, commit/push/PR, the CI-wait merge and the report bookkeeping, stopping at the first failed step',
		category: 'AI tools',
		reference: [
			'"<title> #<N>" [<follow-up-N> ...] [--cite <N>] [--review [--unpinned-ok "<reason>"]] [--detach] [--body-file <path>] [--notify-message <text> | --notify-message-file <path>] | --log <N>',
			'automation',
			['git', 'network'],
		],
		// `--log <N>` stands alone and prints a detached ship's log (`run-ship-args.ts`).
		read_only_flags: ['--log'],
		usage: {
			examples: [
				{ arguments: '"<title> #<N>" --body-file <path>' },
				{ arguments: '"<title> #<N>" --review', note: 'both review rounds inside the ship' },
				{
					arguments: '--detach "<title> #<N>"',
					note: 'hand the ship to a supervisor; on `launched` and `cost --cut` `under`, wait one `ship:wait` chunk',
				},
				{ arguments: '--log <N>', note: "a detached ship's log" },
			],
			flags: [
				{
					names: ['--body-file <path>'],
					description:
						'the PR body carrying the live-execution evidence `followup` gates on, written under `.josh/tmp/`; forwarded to `git -y` alone.',
				},
				{ names: ['--notify-message <text>'], description: 'forwarded to `followup` alone.' },
				{
					names: ['--review'],
					description:
						'runs round 1 beside the gate; after sync and round 1, an owed round 2 runs beside the gate and joins before the PR opens. A High or unfixed Medium stops the ship. After a pre-detach `test:pinned` stop, collect remaining verdicts with `pnpm josh run:review --pinned` before editing or retrying.',
				},
				{
					names: ['--unpinned-ok <reason>'],
					description:
						"forwarded to round 1's `run:review`, past `unpinned` places no test can pin.",
				},
				{
					names: ['--detach'],
					description:
						'hands the ship to a supervisor (implied in a lane child); a stop emits `ship-stop` (`--log <N>`). The preflight, type check, unused exports, cspell, guard tests and (`--review`, under `--unpinned-ok`, given or recorded, only if round 1 is reused) `test:pinned` precede hand-off, the checks even after a preflight refusal, so one stop reports every failure.',
				},
			],
		},
	},
	'ship:wait': {
		script: 'scripts/run/ship/run-ship-wait-main.ts',
		description:
			'Wait on a detached ship through its gate and review round 1, so a stop there returns to this session (returned | passed | ended | pending)',
		category: 'AI tools',
		reference: ['<N>', 'automation', ['files', 'processes']],
		usage: {
			examples: [
				{
					arguments: '<N>',
					note: 're-issue it on `pending` while `cost --cut` is `under`; `returned` prints the stop to fix',
				},
			],
		},
	},
	'ship:evidence': {
		script: 'scripts/run/ship/run-ship-evidence-cli.ts',
		description:
			'Run a command and append its invocation and output tail to the ship body draft’s live-evidence section (exits with the command’s code)',
		category: 'AI tools',
		reference: ['<N> [--fresh] -- <command...>', 'automation', ['files', 'processes']],
		usage: {
			examples: [
				{
					arguments: '<N> -- pnpm josh <command>',
					note: 'the run picks which command is the evidence; the format is written for it',
				},
				{
					arguments: '<N> --fresh -- pnpm josh <command>',
					note: 'runs it even when this tree already holds a recorded run of it',
				},
			],
		},
	},
	'run:event': {
		script: 'scripts/run/event/run-event-cli.ts',
		description:
			'Append to, read or watch the run’s append-only event stream (--append <kind> <text> | --from|--follow <n> | --watch [<n>] | --last)',
		category: 'AI tools',
		reference: [
			'--append <kind> <text> | --from|--follow <n> | --watch [<n>] | --last',
			'automation',
			['files'],
		],
		usage: {
			examples: [
				{ arguments: '--append <kind> <text>', note: 'append one event; prints its position' },
				{ arguments: '--from <position>', note: 'every event after <position>, in order (JSON)' },
				{
					arguments: '--follow <position>',
					note: 'new events, waiting for one; position on stderr',
				},
				{ arguments: '--watch [<position>]', note: 'every new event, rendered, until interrupted' },
				{ arguments: '--last', note: 'the newest event alone' },
			],
		},
	},
	'run:report': {
		script: 'scripts/run/report/run-report-cli.ts',
		// `.env` rather than the ambient environment: `--handoff` sends the hand-off confirmation.
		tsx_arguments: OPTIONAL_ENV_FILE_FLAGS,
		description:
			'Generate the session-facing report for this invocation from the run’s event stream (merges, parks, cuts) with the release tail — the same text josh notify sends',
		category: 'AI tools',
		// `--end` stops the `run:wake` supervisor process.
		reference: [
			'[--handoff | --end [--stopped "<reason>"]]',
			'automation',
			['files', 'network', 'processes'],
		],
		usage: {
			examples: [
				{ arguments: '', note: 'print the report; the same text josh notify sends' },
				{
					arguments: '--handoff',
					note: 'print the backlogrun hand-off report and send it as the confirmation',
				},
				{
					arguments: '--end',
					note: 'end the run: the report, run:carry --end, run:wake --stop — stops at a failed stage',
				},
				{
					arguments: '--end --stopped "<reason>"',
					note: 'end a run that stopped: run:carry --end --stopped sends the confirmation',
				},
			],
		},
	},
}

export { SHIP_COMMANDS }
