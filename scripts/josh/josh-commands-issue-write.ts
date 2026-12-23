import { issue_body_keys } from '#scripts/issue/issue-body-keys'
import { OPTIONAL_ENV_FILE_FLAGS, type CommandEntry } from './josh-command-types'

const REPO = '--repo <owner/repo>'
const BODY_FILE = '--body-file <path>'
const TITLE = '--title <title>'
const EVIDENCE_FILE = '--evidence-file <path>'
const BLOCKS_FINDER = '--blocks-finder'
const DISTINCT = '--distinct <N,…>'
const EVIDENCE_REFERENCE = `<issue> ${EVIDENCE_FILE}`

// The commands that write to an issue — comment, plan, already-done, measured and file — split out of
// `josh-commands-issue.ts` when each command's usage moved onto its entry (#4185). `ISSUE_COMMANDS`
// spreads this in at the same place, so the map keeps its order.

const ISSUE_WRITE_COMMANDS: Record<string, CommandEntry> = {
	'issue:tick': {
		script: 'scripts/issue/issue-tick-cli.ts',
		description: 'Tick selected acceptance checkboxes by their plan identifiers',
		category: 'AI tools',
		reference: ['<issue> <ac-id>...', 'automation', ['network']],
		usage: {
			examples: [{ arguments: '6233 ac-a1f32a2f ac-8647b0dd' }],
		},
	},
	'issue:defer': {
		script: 'scripts/issue/issue-defer-cli.ts',
		description:
			'Mark an acceptance criterion moved to another issue, which gains a reference to it',
		category: 'AI tools',
		reference: ['<issue> <ac-id> <target> <reason>', 'automation', ['network']],
		usage: {
			examples: [{ arguments: '9103 ac-a1f32a2f 9104 split off' }],
		},
	},
	'issue:consolidate': {
		script: 'scripts/issue/issue-consolidate-cli.ts',
		description:
			'Fold duplicates into a target: untrack, close as not planned; a failed write lists the writes done',
		category: 'AI tools',
		reference: [
			'<target> <duplicate>... [--title <title>] [--body-file <path>] [--demote]',
			'automation',
			['network'],
		],
		usage: {
			examples: [{ arguments: '6559 6567 6568 --body-file <path> --demote' }],
			flags: [
				{ names: [TITLE], description: "replace the target's title." },
				{
					names: [BODY_FILE],
					description:
						"replace the target's body, from a file or stdin (`-`). Target author needs write access.",
				},
				{
					names: ['--demote'],
					description:
						'remove the `epic` label and the `## Split into children` sections from the body.',
				},
			],
		},
	},
	'issue:release-class': {
		script: 'scripts/issue/issue-release-class-cli.ts',
		description:
			"Write the issue body's one release classification line, replacing any earlier one",
		category: 'AI tools',
		reference: ['<issue> <enhancement|other-change>', 'automation', ['network']],
		usage: {
			examples: [{ arguments: '6636 other-change' }],
		},
	},
	'issue:kind': {
		script: 'scripts/issue/issue-kind-cli.ts',
		description:
			"Switch an issue between bug and non-bug: the body's kind declarations, then its bug/enhancement labels",
		category: 'AI tools',
		reference: [
			'<issue> bug --origin <#PR|不明（reason）> | non-bug --purpose <feature|improvement|time-saving> | non-bug --release-class other-change',
			'automation',
			['network'],
		],
		usage: {
			examples: [
				{ arguments: '6636 bug --origin "#<PR>"' },
				{ arguments: '6636 non-bug --purpose improvement' },
				{ arguments: '6636 non-bug --release-class other-change' },
			],
		},
	},
	'issue:comment': {
		script: 'scripts/issue/issue-comment-main.ts',
		description: 'Post one comment to an issue from a file, so no shell expands the body',
		category: 'AI tools',
		reference: [
			'<issue> --body <text> | --body-file <path> [--from-user]',
			'automation',
			['network'],
		],
		usage: {
			examples: [
				{
					arguments: '2304 --body-file <path>',
					note: 'the body from a file — no shell evaluates it',
				},
				{
					arguments: '2304 --body "a short note"',
					note: 'inline, for a body with no backticks or $',
				},
			],
			flags: [
				{
					names: ['--body <text>'],
					description: 'the comment body, inline. Trimmed, with `\\n` expanded to a newline.',
				},
				{
					names: [BODY_FILE],
					description:
						'read the body from a file, or from stdin with `-`. The safe form the rule steers every caller toward.',
				},
				{
					names: ['--from-user'],
					description:
						"the comment relays a person's instruction: it carries the user marker in place of the run marker, so the run holding the issue reads it as an unread update.",
				},
			],
		},
	},
	'issue:body': {
		script: 'scripts/issue/issue-body-cli.ts',
		description: "Replace an issue's body with a file that passes issue:lint",
		category: 'AI tools',
		reference: ['<issue> --body-file <path>', 'automation', ['network']],
		usage: {
			examples: [{ arguments: '6982 --body-file <path>' }],
			flags: [
				{
					names: [BODY_FILE],
					description:
						'the new body, from a file or stdin (`-`). A body `issue:lint` refuses is not written.',
				},
			],
		},
	},
	'issue:wip': {
		script: 'scripts/issue/issue-wip-cli.ts',
		description: "Rewrite an issue's adopt-branch row to the commit a wip branch names now",
		category: 'AI tools',
		reference: ['<issue> --wip <name>', 'automation', ['network']],
		usage: {
			examples: [{ arguments: '9153 --wip review-fix' }],
			flags: [
				{
					names: ['--wip <name>'],
					description:
						'the `wip/<name>` branch (prefix optional), resolved with `git rev-parse`; one naming no commit is refused. The row is added when the body has none.',
				},
			],
		},
	},
	'issue:plan': {
		script: 'scripts/issue/issue-plan-cli.ts',
		description:
			'Record a plan: normalize the title, fill a blank body or comment, apply run:planned',
		category: 'AI tools',
		// `--planned` sends the `planning` Telegram (issue-plan-notify.ts), which reads `.env`.
		tsx_arguments: OPTIONAL_ENV_FILE_FLAGS,
		reference: [
			'<issue> --body-file <path> [--title <title>] [--planned] [--no-notify] [--repo <owner/name>]',
			'automation',
			['network'],
		],
		usage: {
			examples: [
				{
					arguments: '4134 --body-file <path> --title "Add issue:plan" --planned',
					note: "kickoff's three writes",
				},
			],
			flags: [
				{
					names: [BODY_FILE],
					description:
						'the plan, from a file or stdin (`-`): a blank body takes it, else a comment.',
				},
				{ names: [TITLE], description: 'replace the issue title first.' },
				{
					names: ['--planned'],
					description:
						'apply `run:planned` once the plan is posted, so the next entry skips planning; print the `Next:` line and send the `planning` Telegram (change items, `Next:`). `Next: none — backlogrun picks it up (auto-ok)` when `backlogrun` will take the issue, else the commands with the `auto-ok: not applied — <reason>` that keeps it out.',
				},
				{
					names: ['--no-notify'],
					description: 'with `--planned`, skip the `planning` Telegram.',
				},
				{
					names: ['--repo <owner/name>'],
					description:
						"write to that repository's issue; with `--planned` from another repository's checkout, apply `plan:unverified` instead of `run:planned`.",
				},
			],
		},
	},
	'issue:close': {
		script: 'scripts/issue/issue-close-cli.ts',
		description:
			'Close an issue whose measurement or decision is done, once a person approved it: post the reason, close it as completed',
		category: 'AI tools',
		reference: ['<issue> --reason-file <path>', 'automation', ['network', 'files']],
		usage: {
			examples: [
				{
					arguments: '10044 --reason-file <path>',
					note: 'reason comment, then the completed close',
				},
			],
			flags: [
				{
					names: ['--reason-file <path>'],
					description:
						'the reason comment; an empty or missing file, a closed issue or a target not known to be ours is refused with nothing written',
				},
			],
		},
	},
	'issue:premise-unmet': {
		script: 'scripts/issue/issue-premise-unmet-cli.ts',
		description:
			'Exit an issue whose declared close condition holds: post the verdict, close it as not planned, release the hold',
		category: 'AI tools',
		// Releasing the hold runs `run:hold`, which reaches the stop confirmation.
		tsx_arguments: OPTIONAL_ENV_FILE_FLAGS,
		reference: [EVIDENCE_REFERENCE, 'automation', ['network', 'files']],
		usage: {
			examples: [
				{
					arguments: '7249 --evidence-file <path>',
					note: 'comment, not-planned close, release — in that order',
				},
			],
			flags: [
				{
					names: [EVIDENCE_FILE],
					description:
						'the verdict comment: the measured values and why the close condition holds; an empty file is refused',
				},
			],
		},
	},
	'issue:already-done': {
		script: 'scripts/issue/issue-already-done-cli.ts',
		description:
			'Exit an issue whose work is already merged: post the evidence, apply already-done, close it when a cited PR is merged or a cited commit is on main, release the hold',
		category: 'AI tools',
		// Releasing the hold runs `run:hold`, which reaches the stop confirmation.
		tsx_arguments: OPTIONAL_ENV_FILE_FLAGS,
		reference: [EVIDENCE_REFERENCE, 'automation', ['network', 'files']],
		usage: {
			examples: [
				{
					arguments: '4130 --evidence-file <path>',
					note: 'comment, label, close on a merged PR or a commit on main, release — in that order',
				},
			],
			flags: [
				{
					names: [EVIDENCE_FILE],
					description:
						'the evidence comment: the merging PR or commit and, per acceptance criterion, its `file:line`. An empty file is refused before anything is written.',
				},
			],
		},
	},
	'issue:measured': {
		script: 'scripts/issue/issue-measured-cli.ts',
		description:
			'Complete a measurement-only issue: post the result, label it measured, close it, release the hold',
		category: 'AI tools',
		// Releasing the hold runs `run:hold`, which reaches the stop confirmation.
		tsx_arguments: OPTIONAL_ENV_FILE_FLAGS,
		reference: [`${EVIDENCE_REFERENCE} [--unmet]`, 'automation', ['network', 'files']],
		usage: {
			examples: [
				{
					arguments: '4452 --evidence-file <path>',
					note: 'comment, label, close, release — in that order',
				},
				{
					arguments: '4452 --unmet --evidence-file <path>',
					note: 'the measurement fell short of the expected effect: measured:unmet as well',
				},
			],
			flags: [
				{
					names: [EVIDENCE_FILE],
					description:
						'the result comment: per acceptance criterion, the measurement and the run it came from. An empty file is refused before anything is written.',
				},
				{
					names: ['--unmet'],
					description:
						'the measurement fell short of the expected effect it checked; adds the measured:unmet label `josh effect:audit` reads',
				},
			],
		},
	},
	'issue:file': {
		script: 'scripts/issue/issue-file-main.ts',
		description:
			'File an Issue: filing cap, fold, one pass naming each refusal (lint, Origin, auto-ok, start condition, WIP cap, scout), labels, epic:bundle',
		category: 'AI tools',
		reference: [
			'<title> --body-file <path> | --batch <dir|file> [--route <route>] [--label <name>] [--defect yes|no|unknown] [--verification yes|no|unknown] [--every-run yes|no|unknown] [--repo <owner/repo>] [--distinct <N,…>] [--found-during <N>] [--over-cap] [--no-auto-ok] [--release] [--blocks-finder] [--check]',
			'automation',
			['network'],
		],
		usage: {
			examples: [
				{ arguments: '"<title>" --body-file <path>' },
				{ arguments: '"<title>" --body-file <path> --route tier-a --repo joshuafolkken/kit' },
				{ arguments: '"<title>" --body-file <path> --distinct 2801,2795' },
				{ arguments: '--batch <dir> --route tier-a' },
				{ arguments: '--batch <path> --route tier-a' },
			],
			flags: [
				{ names: [BODY_FILE], description: 'the body. Required unless `--batch`.' },
				{
					names: ['--batch <dir|file>'],
					description:
						'file each `*.md` in `<dir>` by name, or each `%%%`-separated part of `<file>`, other flags applied to each; every scout report prints once before the first filing. Title: front matter `title:`, else the first line; front matter `distinct: <N,…>` is its `--distinct`. A refused filing stays unfiled, the rest are filed, the summary names each; any refusal exits 1.',
				},
				{
					names: ['--route <tier-a|split|interrupt|review-cap>'],
					description:
						'the `route:` label naming the filing route. Omit it for a filing with no route.',
				},
				{
					names: ['--label <name>'],
					description:
						'an extra label (e.g. `epic`). Repeatable. With `josh.worker`, `worker:<name>` names a printed profile.',
				},
				{
					names: ['--defect / --verification / --every-run <yes|no|unknown>'],
					description:
						'`--label run:solo` requires all three `yes`: a verification defect affecting unrelated PRs every run. Missing, invalid, `no` or `unknown` answers file nothing; success comments the three answers on the issue.',
				},
				{
					names: [REPO],
					description: 'the target repository. Defaults to this repository.',
				},
				{
					names: [DISTINCT],
					description: 'duplicate candidates you read and judged distinct.',
				},
				{
					names: ['--found-during <N>'],
					description:
						'the Issue whose work the filing came from, when it is not the lane or branch Issue. The filing cap counts per origin (step 2); step 7 never holds it as a candidate here. #N gets a deferral comment.',
				},
				{
					names: ['--over-cap'],
					description:
						'the run is blocked by this filing, a user typed `new` (`kickoff` / `fullrun` / `halfrun` / `prrun new`, whose filing commands carry it), or it is a reproduced d0 defect (`wip-cap.md`); the WIP cap lets it through.',
				},
				{
					names: ['--no-auto-ok'],
					description: 'needs human judgement or a verified user prohibition; no `auto-ok`.',
				},
				{
					names: ['--prepare'],
					description: 'create an unpublished child; `--route split` implies this.',
				},
				{
					names: ['--publish <E>'],
					description:
						"validate/publish epic E's prepared children; retry the same epic on failure.",
				},
				{
					names: ['--release'],
					description:
						"a consumer can use the change only once it is published. The filed issue becomes a blocker of the target's release issue (step 10).",
				},
				{
					names: [BLOCKS_FINDER],
					description:
						'with `--route interrupt`, the finder cannot go on until this issue is done. The finder is recorded as blocked by the filed issue (step 9); under an epic, `epic --reconcile <E>` after `epic --add` declares it.',
				},
				{
					names: ['--check'],
					description: 'run steps 1–7, create nothing; exit 1 on a refusal. `--batch` refuses it.',
				},
			],
		},
	},
	'issue:spill': {
		script: 'scripts/issue/issue-spill-main.ts',
		description:
			"Move an issue's unchecked acceptance criteria into a follow-up filed by `issue:file --route split`, placed after it in its epic (or a new one), leaving one link line",
		category: 'AI tools',
		reference: [
			`<issue> --estimate "<F> ファイル / <L> 行" [--reason "<理由>"] [${DISTINCT}]`,
			'automation',
			['network'],
		],
		usage: {
			examples: [{ arguments: '5999 --estimate "3 ファイル / 80 行"' }],
			flags: [
				{
					names: ['--estimate "<F> ファイル / <L> 行"'],
					description:
						"the follow-up's size estimate, never apportioned from the issue's. Required.",
				},
				{
					names: ['--reason "<理由>"'],
					// Read at use, not import: the session language may change after import
					// (joshuafolkken/kit#9800).
					get description(): string {
						return `the follow-up's \`${issue_body_keys.prefix('no_split_reason')}\` line, the only excuse from the size bar; the issue's own is not carried over.`
					},
				},
				{
					names: [DISTINCT],
					description:
						'duplicate candidates `issue:file` held the follow-up on, declared separate; the issue itself always is. Repeatable.',
				},
			],
		},
	},
	'upstream:interrupt': {
		script: 'scripts/issue/upstream-interrupt-main.ts',
		description:
			'Stop for a defect in another package in one call: stash, file the upstream issue, backlink it on the finder, send the confirmation',
		category: 'AI tools',
		reference: [
			`<finder> <title> ${REPO} ${BODY_FILE} [--blocks-finder]`,
			'automation',
			['git', 'network', 'notifications'],
		],
		tsx_arguments: OPTIONAL_ENV_FILE_FLAGS,
		usage: {
			examples: [
				{
					arguments: '2304 "<root-cause title>" --repo joshuafolkken/kit --body-file <path>',
				},
			],
			flags: [
				{ names: [REPO], description: 'the upstream repository. Required.' },
				{ names: [BODY_FILE], description: 'the upstream issue body. Required.' },
				{
					names: [BLOCKS_FINDER],
					description: 'passed to `issue:file`: the finder is recorded as blocked by the filing.',
				},
			],
		},
	},
}

export { ISSUE_WRITE_COMMANDS }
