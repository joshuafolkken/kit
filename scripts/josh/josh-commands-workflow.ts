import { OPTIONAL_ENV_FILE_FLAGS, type CommandEntry } from './josh-command-types'

const PR_TITLE = '"PR title #N"'
const BODY_FILE_NOTE =
	'written under `.josh/tmp/` (`-` reads stdin); use this whenever the body carries a backtick or `$`. Passing both forms is refused.'
const ISSUE_URL = '--issue-url "https://..."'
const REVIEW_ISSUE = '--issue 2325'
const CHECK = '--check'
const YES = '-y'
const SKIP_COMMIT = '--skip-commit'
const SKIP_PUSH = '--skip-push'

const GIT_WORKFLOW_SCRIPT = 'scripts/git/git-workflow.ts'
const GIT_MESSAGE_ARGUMENTS = '[-y] <message>'
const PERIOD_ARGUMENTS = '[--period <days>]'

const WORKFLOW_COMMANDS: Record<string, CommandEntry> = {
	git: {
		script: GIT_WORKFLOW_SCRIPT,
		description: 'Git workflow helper',
		category: 'Workflow',
		reference: [GIT_MESSAGE_ARGUMENTS, 'developer', ['git', 'network']],
		usage: {
			examples: [
				{ arguments: '', note: 'interactive' },
				{ arguments: YES, note: 'unattended (no TTY required)' },
				{ arguments: '-y "title"', note: 'set commit message prefix' },
				{ arguments: '-y "<title> #<N>"', note: 'follow-up commit on the same branch' },
				{
					arguments: '-y --skip-commit --skip-push',
					note: 'open the PR without committing/pushing',
				},
			],
			flags: [
				{
					names: [YES, '--yes'],
					description: 'run non-interactively; works without a TTY (agent or CI shell).',
				},
				{
					names: [SKIP_COMMIT, SKIP_PUSH],
					description: 'recover/open a PR without a new commit or push.',
				},
				{
					names: ['--body-file <path>'],
					description:
						'extra PR body text after `closes #N`, from a file (`-` = stdin); use it when the text holds a backtick or `$`.',
				},
			],
		},
	},
	pr: {
		script: GIT_WORKFLOW_SCRIPT,
		description: 'Create PR only (skip commit and push)',
		category: 'Workflow',
		// Not `GIT_MESSAGE_ARGUMENTS`: `-y` is already in the default arguments below, so advertising
		// it would document a flag that cannot change what this command does.
		reference: ['<message>', 'developer', ['network']],
		default_script_arguments: [YES, SKIP_COMMIT, SKIP_PUSH],
		usage: { examples: [{ arguments: '', note: 'open the PR for the current <N>-<slug> branch' }] },
	},
	// The merge a person names in a merge line of their prompt (`scripts/hooks/person-instruction.ts`).
	'pr:human-merge': {
		script: 'scripts/followup/pr-human-merge-main.ts',
		description:
			'Merge a kit lane PR waiting on needs-human-merge, at the head it had when the person asked',
		category: 'Workflow',
		// The session runs it on the person's line; no alias, so the grant matches one spelling.
		reference: ['<N> --prompted-at <time>', 'automation', ['network']],
		usage: {
			examples: [
				{
					arguments: '<N> --prompted-at <ISO time>',
					note: 'refused unless the Issue it closes carries needs-human-merge, its head is that Issue’s <N>-lane branch and GitHub recorded its last push before <time>',
				},
			],
		},
	},
	// **The optional form, on both**. The mandatory `--env-file=.env` is resolved by node before the
	// script's first line: on a machine with no `.env` it dies as `.env: not found` with exit code 9,
	// even where `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` exist as real environment variables — a
	// cloud session, and `followup` with them the merge step of every `fullrun` there.
	//
	// Nothing is lost by relaxing it: both scripts already load `.env` through `josh_environment_file`
	// themselves, so the file is read either way and node's precedence — an existing environment
	// variable wins over the file — is node's own in both spellings.
	//
	// **A missing credential still fails loudly**: `telegram_notify.send` throws on missing credentials
	// and on a failed send, so `josh notify` exits non-zero instead of warning and answering 0.
	followup: {
		script: 'scripts/followup/git-followup-workflow.ts',
		description: 'Follow-up git workflow',
		category: 'Workflow',
		reference: [
			'<title> [--notify-message <text>]',
			'automation',
			['git', 'network', 'notifications'],
		],
		tsx_arguments: OPTIONAL_ENV_FILE_FLAGS,
		usage: {
			examples: [
				{ arguments: PR_TITLE, note: 'merges (default)' },
				{ arguments: String.raw`${PR_TITLE} --notify-message "Implemented X:\n- change 1"` },
				{ arguments: `${PR_TITLE} --notify-message-file <path>` },
				{ arguments: `${PR_TITLE} --ai-review-ignore-reason "false positive"` },
				{ arguments: `${PR_TITLE} --no-merge`, note: 'do the work, leave the PR open' },
			],
			flags: [
				{
					names: ['--no-merge'],
					description:
						'do the follow-up work but do not merge; leaves the PR open (the only flag that stops the merge). `--merge` is a deprecated no-op. A PR already merged by hand skips the CI wait, the AI-review scan and the merge and runs only the post-merge tail; a completion report already on the Issue is not posted again.',
				},
				{
					names: ['--notify-message'],
					description: 'inline completion body; `\\n` expands to newlines.',
				},
				{
					names: ['--notify-message-file'],
					description: `read the completion body from a file ${BODY_FILE_NOTE}`,
				},
				{
					names: ['--ai-review-ignore-reason'],
					description: 'reason to dismiss an AI-review finding.',
				},
			],
		},
	},
	'checks:failed': {
		script: 'scripts/gh/git-gh-checks-failed-main.ts',
		description:
			'List the failing CI checks of a pull request or commit, required or not (check runs and commit statuses)',
		category: 'Workflow',
		reference: ['[<PR|sha>]', 'developer', ['network']],
		usage: {
			examples: [
				{ arguments: '', note: "the current branch's pull request" },
				{ arguments: '7147', note: 'a pull request by number' },
				{ arguments: 'c0ffee1', note: 'a commit by sha' },
			],
		},
		is_read_only: true,
	},
	notify: {
		script: 'scripts/notify/telegram-test-main.ts',
		description: 'Send Telegram notification',
		category: 'Workflow',
		reference: [
			'[--task-type <type>] [--body <text> | --body-file <path>] [--issue-url <url>] [--pr-url <url>] [--issue-title <text>] [--repo-name <name>] [--recommended <text>] [--alternative <text>]... [--reason <human-stop key>]',
			'automation',
			['notifications'],
		],
		tsx_arguments: OPTIONAL_ENV_FILE_FLAGS,
		usage: {
			examples: [
				{
					arguments: String.raw`--task-type planning ${ISSUE_URL} --body="- bullet 1\n- bullet 2"`,
				},
				{
					arguments: `--task-type confirmation ${ISSUE_URL} --body-file <path> --recommended "Go" --alternative "Wait"`,
				},
			],
			flags: [
				{
					names: ['--task-type'],
					description:
						'one of `planning` 📋, `completion` ✅, `failure` ❌, `warning` ⚠️, `kickoff_retry` 🔄, `confirmation` ⏸️; only `josh followup` sends `completion` / `warning`.',
				},
				{
					names: ['--body', "--body=$'…'"],
					description: "inline body; use `--body=$'…'` when it starts with `-`.",
				},
				{ names: ['--body-file'], description: `read the body from a file ${BODY_FILE_NOTE}` },
				{
					names: ['--repo-name', '--issue-url', '--pr-url'],
					description:
						'header repository in that order, else the cwd; `--issue-url` also gives the issue title.',
				},
				{
					names: ['--recommended', '--alternative'],
					description:
						'choices under `JOSH_SESSION_LANG` headings; `confirmation` requires `--recommended`; `--alternative` repeats.',
				},
				{
					names: ['--reason'],
					description: 'human-stop key for the confirmation ledger; default `needs-decision`.',
				},
			],
		},
	},
	// Counting, appending and deciding a second sighting together keeps ledger judgments consistent.
	'observation:record': {
		script: 'scripts/observations/observation-record-cli.ts',
		description: 'Record an observation sighting and answer whether it is now filed',
		category: 'Workflow',
		reference: ['<key> <depth> <where> <what> [--checkout <path>]', 'automation', ['files']],
		usage: {
			examples: [
				{ arguments: "flaky-e2e d1 'tests/e2e/login.test.ts' 'times out on CI only'" },
				{
					arguments: "flaky-e2e d1 'src/app.ts' 'fails there too' --checkout ~/Development/app",
					note: "another repository's ledger",
				},
			],
			flags: [
				{
					names: ['--checkout <path>'],
					description: "count and append in that repository's `.josh/observations/` instead.",
				},
			],
		},
	},
	// The depth test's table read off a path, so the `<depth>` above is derived rather than judged.
	'observation:depth': {
		script: 'scripts/observations/observation-depth-cli.ts',
		description: "Print the depth test's depth for a subject path",
		category: 'Workflow',
		reference: ['<path>', 'automation', ['none']],
		usage: { examples: [{ arguments: 'scripts/lane/lane-plan.ts' }] },
	},
	// The observation ledger's commit path for the lines no run's own commit carried:
	// a lane's lines sit in the primary checkout, which
	// its commit cannot see, and the recurrence count the promotion rule reads is a count of main.
	'observations:flush': {
		script: 'scripts/observations/observations-flush-cli.ts',
		description: 'Commit the observation ledger as a pull request of its own, and merge it',
		category: 'Workflow',
		reference: ['', 'automation', ['git', 'network']],
		usage: { examples: [{ arguments: '' }] },
	},
	// The one write path for a `/code-review` round's findings, plus the
	// `--check` gate `followup` runs before it merges. It appends a `- rf:`
	// line per finding — or one zero-finding line for a clean round — to the local review record
	// store (`review-record-store.ts`), which no commit carries.
	'review:record': {
		script: 'scripts/review/review-record-main.ts',
		description: 'Record a review round’s findings, or check a round was recorded',
		category: 'Workflow',
		reference: [
			'--issue <N> [--interaction] [<category>:<severity>:<file>[ — <reason>] ...] | --from-slot --issue <N> [--interaction] [<n>=<disposition> ...] | --check [--interaction] --issue <N>',
			'automation',
			['files'],
		],
		usage: {
			examples: [
				{ arguments: `${REVIEW_ISSUE} bug-risks:medium:src/foo.ts:42 tests:low:a.test.ts` },
				{ arguments: REVIEW_ISSUE, note: 'a zero-finding round — records one `none` line' },
				{ arguments: `${CHECK} ${REVIEW_ISSUE}`, note: 'the merge gate: was it recorded?' },
				{
					arguments: `${REVIEW_ISSUE} --interaction`,
					note: 'the interaction review’s pass — a `- ri:` line',
				},
				{
					arguments: `--from-slot ${REVIEW_ISSUE} 2=filed:#7`,
					note: 'the findings the reviewer wrote with review:submit — each High or Medium `fixed` unless its line is given another; a Low needs one',
				},
			],
		},
	},
	// The reader over the durable review stop log: each finding that stopped a ship, with its file:line
	// and first sentence, so a period's stops are classified without reading ship logs.
	'review:stops': {
		script: 'scripts/review/review-stops-cli.ts',
		description:
			'List the review findings that stopped a josh ship over a period, by kind, file:line and first sentence',
		category: 'Workflow',
		reference: [PERIOD_ARGUMENTS, 'developer', ['none']],
		usage: { examples: [{ arguments: '--period 30', note: 'the last 30 days (default 7)' }] },
	},
	// The reader over what `review:record` wrote: each recurring category’s
	// count, and the number of zero-finding rounds that distinguishes a quiet category from an unwatched one.
	'review:findings': {
		script: 'scripts/review/review-findings-cli.ts',
		description: 'Count review findings by category from the observation ledger',
		category: 'Workflow',
		reference: [PERIOD_ARGUMENTS, 'developer', ['files']],
		usage: {
			examples: [
				{ arguments: '' },
				{ arguments: '--period 7', note: 'the last 7 days, by category and severity' },
			],
		},
	},
	// After a behavior-change Issue merges, re-run its declared baseline and print before/after; a value
	// that did not move appends a refuted-premise line to the observation ledger.
	'measure:rerun': {
		script: 'scripts/issue/measure-rerun-cli.ts',
		description: 'Re-run a merged issue’s baseline command and print the before/after pair',
		category: 'Workflow',
		reference: ['<issue-number>', 'automation', ['network', 'processes', 'files']],
		usage: { examples: [{ arguments: '2212' }] },
	},
	// A script rather than an `sh -c` chain, because it has a precondition to enforce: run inside a
	// linked work tree it would hijack the default branch from every other one.
	'main:sync': {
		script: 'scripts/git/main-sync-main.ts',
		description:
			'Checkout default branch, pull latest, and prune merged remote-gone branches (refuses inside a lane)',
		category: 'Workflow',
		reference: ['', 'developer', ['git', 'network']],
		usage: { examples: [{ arguments: '' }] },
	},
	// A script rather than an `sh -c` chain, because the strategy has to be named rather than left to
	// the caller's git configuration: a bare `git pull` aborts with `Need to specify how to reconcile
	// divergent branches` on exactly the diverged branch the command exists for.
	//
	// **It declares no core weight, by measurement** (joshuafolkken/kit#3944): its own work is git, and
	// the catalog it may regenerate took 0.6s of CPU. The heavy processes seen beside it are commit
	// hooks — its regenerated catalog's commit runs them — which reserve themselves, and a weight here
	// would set the held mark they inherit, folding the parallel hook tools into this one place.
	'main:merge': {
		script: 'scripts/git/main-merge-main.ts',
		description: 'Merge origin default branch into the current branch',
		category: 'Workflow',
		reference: ['', 'developer', ['git', 'network']],
		usage: { examples: [{ arguments: '' }] },
	},
	// A no-filing producer's save point (joshuafolkken/kit#9091): the settings deny list and the
	// index rule refuse a raw `git add` / `git commit`, so the checkpoint is one command the producer
	// hook can name (`producer-checkpoint.ts`).
	'git:checkpoint': {
		script: 'scripts/git/git-checkpoint-main.ts',
		description: 'Commit the worktree as a WIP checkpoint and point wip/<name> at it',
		category: 'Workflow',
		reference: ['<name> <what>', 'automation', ['git']],
		usage: {
			examples: [
				{ arguments: 'theme "colors"' },
				{ arguments: 'theme "merged" --merge sound', note: 'take wip/sound in too' },
			],
			flags: [
				{
					names: ['--merge <other>'],
					description:
						'take `wip/<other>` in after `wip/<name>`, by the same merge — the consolidation before the finish.',
				},
			],
		},
	},
	// A no-filing producer's file deletion (joshuafolkken/kit#9219): the producer hook refuses `rm` and
	// `git rm`, so one named file is removed by a command that checks its target (`git-remove.ts`).
	'git:remove': {
		script: 'scripts/git/git-remove-main.ts',
		description: 'Delete one file inside this linked worktree for the next WIP checkpoint',
		category: 'Workflow',
		reference: ['<path>', 'automation', ['git']],
		usage: { examples: [{ arguments: 'src/unused.ts' }] },
	},
	// The standing part of a no-filing producer's brief, so the main line writes only the goal and the
	// investigation conclusion — and cannot write its own wish to run the tests into it.
	'producer:brief': {
		script: 'scripts/agent/producer-brief-main.ts',
		description: 'Print the standing part of a no-filing producer brief for wip/<name>',
		category: 'Workflow',
		reference: [
			'<name> [--tests-now-quote <words> | --finish-quote <words>] [--owns <files> --others <files>] [--request-quote <words>]…',
			'automation',
			['none'],
		],
		usage: {
			examples: [
				{ arguments: 'theme', note: 'tests, the gate and the review wait for the finish' },
				{
					arguments: 'theme --tests-now-quote "テストと gate も"',
					note: 'the user asked for the tests and the gate now',
				},
			],
			flags: [
				{
					names: ['--tests-now-quote <words>'],
					description:
						"the user's own words asking for the tests and the gate now; anything else is refused.",
				},
				{
					names: ['--finish-quote <words>'],
					description:
						"the user's own words calling for the finish; anything else is refused. The finish runs the whole-tree gate and the review and records the verdict for the run.",
				},
				{
					names: ['--owns <files>', '--others <files>'],
					description:
						'given together for several producers on the branch: the files this one owns and the files the others own; the brief adds the merge, shared-file and shared-machine lines.',
				},
				{
					names: ['--request-quote <words>'],
					description:
						"repeatable: the user's request words, numbered Q1, Q2, … in the brief; the deliverable must satisfy each, and the report and the hand-off brief's acceptance criteria name each Qn and any part not met.",
				},
			],
		},
	},
}

export { WORKFLOW_COMMANDS }
