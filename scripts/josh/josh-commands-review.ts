import { review_round_cap as review_round } from '#scripts/review/review-round-cap'
import type { CommandEntry } from './josh-command-types'

const LEVEL_ONLY = '--level-only'
const CHECK = '--check'
const MACHINE_READABLE = 'the verdict and the reason, machine-readable'
const JSON_FLAG = '--json'
const RECORD = '--record'
const FULL_CHANGE = '--full-change'
const ROUND_CHOICE = `<${review_round.ROUND_CHOICES}>`
const ROUND_FLAG = `--round ${ROUND_CHOICE}`
const ROUNDS_FLAG = `--rounds ${ROUND_CHOICE}`

// The review and delegation commands, split out of `josh-commands-ai.ts` when each command's usage
// moved onto its entry (#4185). `AI_COMMANDS` spreads this in at the same place, so the map keeps its
// order.

const REVIEW_COMMANDS: Record<string, CommandEntry> = {
	'review:brief': {
		script: 'scripts/review/review-brief-main.ts',
		description:
			'Print the whole /code-review invocation: level, what the gate already proved, target (--level-only for the level alone)',
		category: 'AI tools',
		reference: [
			`[${ROUND_FLAG} | --full-change] | --interaction | --level-only [--staged] [--json]`,
			'automation',
			['files', 'check-records'],
		],
		usage: {
			examples: [
				{ arguments: '', note: 'round 1' },
				{ arguments: '--round 2', note: 'verification pass, scoped to the fix delta' },
				{ arguments: FULL_CHANGE, note: 'final round 2 over the whole change' },
				{ arguments: '--interaction', note: 'the interaction review of a run-tooling change' },
				{ arguments: LEVEL_ONLY, note: 'the level alone (pre-commit review)' },
				{ arguments: '--level-only --json', note: 'level and reason, machine-readable' },
			],
			flags: [
				{
					names: [FULL_CHANGE],
					description: 'final round 2 over the whole change (no `--round` or `--interaction`).',
				},
				{
					names: [`--round ${review_round.VERIFICATION_ROUNDS}`],
					description:
						"a verification round: target is the fixes since round 1 and nothing else (widened back to the whole change when the record's change base no longer matches).",
				},
				{
					names: [LEVEL_ONLY],
					description:
						'print the level alone (level to stdout, reason to stderr); bypasses the scoped-green refusal.',
				},
				{
					names: ['--staged', '--json'],
					description: 'the staged diff; machine-readable level and reason.',
				},
			],
		},
	},
	'review:attest': {
		script: 'scripts/review/review-attest-cli.ts',
		description: 'Record, or verify, which checkout a /code-review actually read',
		category: 'AI tools',
		reference: ['<nonce> | --check', 'automation', ['files']],
		usage: {
			examples: [
				{ arguments: '<nonce>', note: 'run by the review, from the checkout it read' },
				{ arguments: CHECK, note: 'run by the run, before it acts on the review' },
			],
			flags: [
				{ names: ['<nonce>'], description: 'attest the checkout the review read.' },
				{
					names: [CHECK],
					description: 'verify before acting; `josh followup` asks again before merging.',
				},
			],
		},
	},
	// A no-filing finish's command steps folded into one call, as `run:chain` folds the run's: each step
	// was a round trip of its own between the main line and the finishing producer.
	'wip:finish': {
		script: 'scripts/run/wip-finish/wip-finish-cli.ts',
		description:
			"Run a wip branch's finish steps in one call — main:merge, metrics totals, check:related, checkpoint; --after-go: lane:limit, gate --whole-tree, review:selfcheck, review:brief. Stops at the first refusal with its next action",
		category: 'AI tools',
		reference: [
			`<name> [--after-go | --no-confirm] [${ROUND_FLAG}] [--accept-metrics <why>]`,
			'automation',
			['processes', 'files', 'git', 'network'],
		],
		usage: {
			examples: [
				{ arguments: 'finish-speed', note: 'up to the report before the owner’s go' },
				{ arguments: 'finish-speed --after-go', note: 'on the owner’s go: gate to the brief' },
				{ arguments: 'finish-speed --no-confirm --round 2', note: 'at once after a review fix' },
			],
			flags: [
				{ names: ['<name>'], description: 'the `wip/<name>` branch (prefix optional).' },
				{
					names: ['--after-go'],
					description:
						'the half after the owner’s go: `lane:limit`, the gate, the selfcheck and the brief.',
				},
				{
					names: ['--no-confirm'],
					description: 'both halves in one run, where the owner said no confirmation is needed.',
				},
				{
					names: [ROUND_FLAG],
					description: `the review round; \`2\` to \`${String(review_round.REVIEW_ROUND_CAP)}\` passes the same \`--round\` to \`review:brief\`, and round ${String(review_round.REVIEW_ROUND_CAP)} is the last.`,
				},
				{
					names: ['--accept-metrics <why>'],
					description:
						'records a grown metrics total under this reason instead of stopping; the checkpoint stage commits the record. Not with `--after-go`, which has no metrics stage.',
				},
			],
		},
	},
	'wip:verdict': {
		script: 'scripts/run/wip-verdict/wip-verdict-cli.ts',
		description: "Record a finished wip branch's gate and review verdicts for the run taking it in",
		category: 'AI tools',
		reference: [
			`--record <name> ${ROUNDS_FLAG} [--interaction <n>=<disposition>...] [<finding>...]`,
			'automation',
			['files'],
		],
		usage: {
			examples: [{ arguments: '--record review-fix --rounds 1' }],
			flags: [
				{
					names: ['--record <name>'],
					description:
						'the `wip/<name>` branch (prefix optional), whose tip must be HEAD and contain the freshly fetched `origin/main`.',
				},
				{ names: [ROUNDS_FLAG], description: 'the round of the last review here.' },
				{
					names: ['--interaction <n>=<disposition>'],
					description:
						"a disposition for the interaction review's submitted line `<n>`, as `review:record --from-slot` takes it. A change that needs that pass is refused without its attested review.",
				},
				{ names: ['<finding>'], description: 'each finding, as `review:record` takes it.' },
			],
		},
	},
	'review:submit': {
		script: 'scripts/review/review-submit-cli.ts',
		description:
			"Write a reviewer's findings, read from stdin, where the ship or review:record --from-slot reads them; --review lints the review in the same call",
		category: 'AI tools',
		reference: [
			`[--interaction] [--review <absolute-path> [${ROUND_FLAG}]] < findings | … --none`,
			'automation',
			['files'],
		],
		usage: {
			examples: [
				{ arguments: '< findings.txt', note: 'the /code-review slot' },
				{ arguments: '--interaction < findings.txt', note: 'the interaction review slot' },
				{ arguments: '--none', note: 'a review with no findings' },
				{
					arguments: '--review "$PWD/review.md" < findings.txt',
					note: 'lint the review and submit the findings in one call',
				},
			],
			flags: [
				{
					names: ['--none'],
					description: 'a review with no findings; empty stdin without it is refused.',
				},
				{
					names: ['--review <absolute-path>'],
					description:
						"the reviewer's markdown review, by absolute path (josh runs from the package root, so a relative path is refused), linted against the rubric's output format in the same call; a violation and a grammar refusal are reported together, and nothing is written while either stands.",
				},
				{
					names: [ROUND_FLAG],
					description: 'the rubric shape `--review` is linted against; round 1 by default.',
				},
			],
		},
	},
	'review:pair': {
		script: 'scripts/review/review-pair-cli.ts',
		description:
			'Record a paired comparison under JOSH_REVIEWER_PAIRED=1: the Opus and Sonnet round-1 findings with severity and each agent cost; never gates',
		category: 'AI tools',
		reference: [
			'--issue <N> --opus-agent <id> --sonnet-agent <id> | --stats',
			'automation',
			['files'],
		],
		usage: {
			examples: [
				{
					arguments: '--issue 6902 --opus-agent a1b2 --sonnet-agent c3d4',
					note: 'after both round-1 reviewers return, before review:record',
				},
			],
			flags: [
				{
					names: ['--opus-agent <id>', '--sonnet-agent <id>'],
					description: "each reviewer's agentId, whose transcript prices its cost.",
				},
				{
					names: ['--stats'],
					description: "Sonnet's recall of Opus high/medium findings; cost per run.",
				},
			],
		},
	},
	// The self-check's "Prose matches the code" as a search: each word the diff removed that prose still names.
	'prose:stale': {
		script: 'scripts/review/prose-stale-cli.ts',
		description:
			'List each removed declared or exported name, josh command, UPPER_CASE constant or .md heading that docs, prompts or comments still name',
		category: 'AI tools',
		reference: ['', 'automation', ['none']],
		usage: {
			examples: [
				{
					arguments: '',
					note: '→ `file:line kind word` per reference, or `ok` (exit 1 / 0; 2 on a failure)',
				},
			],
		},
	},
	'acceptance:check': {
		script: 'scripts/review/acceptance-check-cli.ts',
		description:
			"Settle, then check, the ship body draft's acceptance map before the review: adds a pending row to the draft for each criterion with none and ticks on the Issue each open criterion a met row claims",
		category: 'AI tools',
		reference: ['', 'automation', ['network', 'files']],
		usage: {
			examples: [
				{
					arguments: '',
					note: "→ a line per draft or Issue edit, then `acceptance:check: pass`, or ship's acceptance-map refusal for what is left (exit 1)",
				},
			],
		},
	},
	'preflight:check': {
		script: 'scripts/review/preflight-check-cli.ts',
		description:
			"Ask ship's preflight judgments that need no PR — classification, removed-tests, unplanned — before the review",
		category: 'AI tools',
		reference: ['', 'automation', ['none']],
		usage: {
			examples: [
				{
					arguments: '',
					note: '→ `preflight:check: pass`, or each unmet ship precondition named by its kind (exit 1)',
				},
			],
		},
	},
	'review:selfcheck': {
		script: 'scripts/review/selfcheck-cli.ts',
		description:
			'Answer the pre-commit self-check questions 2, 4 and 10 — stale prose, untouched readers, new command examples run — in one command',
		category: 'AI tools',
		reference: [
			'[--interaction-answered] [--dismiss <path>:<line>[:<word>]=<reason>]...',
			'automation',
			['files', 'processes'],
		],
		usage: {
			examples: [
				{
					arguments: '',
					note: '→ `file:line` per finding, then one `selfcheck: pass|fail` line (exit 0 / 1; 2 on a failure)',
				},
				{
					arguments: '--interaction-answered',
					note: "→ a passing, due run also records the issue's interaction round",
				},
				{
					arguments: '--dismiss README.md:17="names the local-repos check"',
					note: "→ takes a q2 false positive out of the verdict and records it on the issue's review record; `review:brief` lists it for the reviewer and a bare rerun honours it while the file is unchanged; `:<word>` names one of two stale terms on a line",
				},
			],
		},
	},
	'diff:summary': {
		script: 'scripts/review/diff-summary-cli.ts',
		description:
			'Print the diff from the change base as one table — lines, hunks, ranges and declarations per file — and save it whole',
		category: 'AI tools',
		reference: ['[<base>]', 'automation', ['files']],
		usage: {
			examples: [
				{
					arguments: '',
					note: '→ one row per file, then `full output: <path>` (the diff, in the git directory)',
				},
				{ arguments: 'HEAD', note: '→ the same, against a named base' },
			],
		},
	},
	'review:round2': {
		script: 'scripts/review/review-round2-cli.ts',
		description: 'Say whether the second /code-review round is due, or may be skipped entirely',
		category: 'AI tools',
		reference: ['[--record <N>] [--json]', 'automation', ['network']],
		usage: {
			examples: [
				{ arguments: '', note: '→ required | skip, for the branch’s issue' },
				{ arguments: `${RECORD} 123`, note: '→ required | skip, a skip commented on that issue' },
				{ arguments: JSON_FLAG, note: MACHINE_READABLE },
			],
			flags: [
				{
					names: [RECORD],
					description:
						'the issue whose ledger dispositions decide round 1’s closure — skip only when every High/Medium is `fixed` or `false-positive` — and where a skip is commented under `## Round 2 skipped`, once.',
				},
				{ names: [JSON_FLAG], description: 'machine-readable verdict and reason.' },
			],
		},
	},
	delegate: {
		script: 'scripts/delegation/delegation-cli.ts',
		description: 'Say whether a run step may go to a cheaper execution tier',
		category: 'AI tools',
		reference: ['<step> | --list', 'automation', ['none']],
		usage: {
			examples: [
				{ arguments: 'gate-fix', note: '→ delegate' },
				{ arguments: 'review', note: '→ keep' },
				{ arguments: '--list', note: 'the enumeration, and what was rejected and why' },
			],
		},
	},
	fanout: {
		script: 'scripts/delegation/fanout-cli.ts',
		description:
			'Say whether proposed implementation units are file-disjoint, so they may run in parallel',
		category: 'AI tools',
		reference: ['<unit-files> <unit-files> [<unit-files> …]', 'automation', ['none']],
		usage: {
			examples: [
				{ arguments: 'scripts/a.ts,scripts/a.test.ts scripts/b.ts', note: '→ parallel' },
				{
					arguments: 'scripts/a.ts,shared.ts scripts/b.ts,shared.ts',
					note: '→ serial (units share shared.ts)',
				},
				{ arguments: 'scripts/a.ts', note: '→ serial (fewer than two units)' },
			],
		},
	},
}

export { REVIEW_COMMANDS }
