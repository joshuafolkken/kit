import { issue_body_keys } from './issue-body-keys'
import { issue_human_stops_labelled, type HumanStop } from './issue-human-stops-labelled'
import { RUN_STALLED_LABEL } from './issue-labels'

// The single list of the stops an unattended run leaves to a person (joshuafolkken/kit#7080), each
// with why it is a person's. Every one sets that one issue or action aside and never stops the
// batch. A park label not listed here needs an automatic way out (`AUTO_RESOLVED_PARK_LABELS`).
// The stops a label carries are held in `issue-human-stops-labelled.ts` (joshuafolkken/kit#9377).

const UNTRUSTED_AUTHOR_KEY = 'untrusted-author'

// `satisfies` rather than an annotation, so each `key` stays a literal and `HumanStopKey` can refuse
// a reason this list does not hold (joshuafolkken/kit#7889).
const STOPS_BEFORE_FILING = [
	...issue_human_stops_labelled.LABELLED_STOPS,
	{
		key: UNTRUSTED_AUTHOR_KEY,
		reason: 'An author without write access is untrusted input, never run unattended.',
		idle_heading: {
			ja: '本文を保証する人待ち（書き込み権限のない作成者）:',
			en: 'Waiting on a person to vouch for the body (author without write access):',
		},
	},
	{
		key: 'third-party-write',
		reason:
			'A tracker we do not own is never written unattended; the lane drafts it under `## Upstream candidate` and continues.',
	},
	{
		key: 'dev-engines-edit',
		reason: 'A `devEngines` / overrides edit is Tier C; only that issue parks.',
	},
	{
		key: 'repo-settings-write',
		reason:
			'A repository-settings write (`josh repo:apply --apply`, `ruleset:check --apply`, a raw admin `gh api` call) moves the boundary an unattended run relies on, so it is Tier C; a person runs it.',
	},
	{
		key: 'irreversible-op',
		reason:
			'Force push, branch delete and destructive ops are never done; the run takes the reversible way instead.',
	},
	{
		key: 'unauthenticated',
		reason: 'Only a person can run `/login`; the batch waits without stopping.',
	},
] as const satisfies ReadonlyArray<HumanStop>

const FILING_EXCLUSION_KEY = 'filing-exclusion'

const STOPS_AFTER_FILING = [
	{
		key: 'run-stopped',
		reason: 'A run stopped or paused on a cause it cannot settle itself; a person restarts it.',
	},
	{
		key: 'run-handoff',
		reason: 'A run handed off at its budget cut; a person resumes it with the printed command.',
	},
	{
		key: 'manual-verification',
		reason: 'A halfrun stops for the verification only a person can run on the real device.',
	},
	{
		key: 'visual-check',
		reason:
			'A run parks for a person to look at a rendered UI it cannot capture; an issue declaring `マージ後の確認:` does not stop — run:park refuses that park and the run records the look as unchecked.',
	},
	{
		key: 'merge-approval',
		reason: 'A prrun stops at a mergeable pull request; merging is Tier C.',
	},
	{
		key: 'complex-shape',
		reason:
			'Any shape but the simplest (a fallback path, a second way to one job, an added branch, exception, cache or state) waits for the owner to approve it before it is built; the stop carries the simple shape as the recommendation (`principles.md` → "quality-priority").',
	},
	{
		key: 'upstream-interrupt',
		reason: 'A defect in another package is filed and the work stops until it is fixed upstream.',
	},
] as const satisfies ReadonlyArray<HumanStop>

// Read at use, not import: the session language may change after import (joshuafolkken/kit#9800).
function filing_exclusion_stop(): { key: typeof FILING_EXCLUSION_KEY; reason: string } {
	return {
		key: FILING_EXCLUSION_KEY,
		reason: `\`release\`, \`breaking-change\`, \`deferred\`, \`epic\` and \`${issue_body_keys.line('judgement', 'needed')}\` keep an issue out of the pool by a person's choice (\`issue-auto-ok.ts\`).`,
	}
}

type HumanStopKey =
	| (typeof STOPS_BEFORE_FILING)[number]['key']
	| typeof FILING_EXCLUSION_KEY
	| (typeof STOPS_AFTER_FILING)[number]['key']

function human_stops(): ReadonlyArray<HumanStop> {
	return [...STOPS_BEFORE_FILING, filing_exclusion_stop(), ...STOPS_AFTER_FILING]
}

const HUMAN_STOP_KEYS: ReadonlySet<HumanStopKey> = new Set<HumanStopKey>([
	...STOPS_BEFORE_FILING.map((stop) => stop.key),
	FILING_EXCLUSION_KEY,
	...STOPS_AFTER_FILING.map((stop) => stop.key),
])

function is_key(value: string): value is HumanStopKey {
	const keys: ReadonlySet<string> = HUMAN_STOP_KEYS

	return keys.has(value)
}

// The park labels a run lifts by itself, with the path that lifts them.
const AUTO_RESOLVED_PARK_LABELS: ReadonlyMap<string, string> = new Map([
	[RUN_STALLED_LABEL, 'backlog-drive-stalled-retry.ts'],
])

function idle_stops(): ReadonlyArray<HumanStop> {
	return human_stops().filter((stop) => stop.idle_heading !== undefined)
}

const issue_human_stops = {
	AUTO_RESOLVED_PARK_LABELS,
	HUMAN_STOP_KEYS,
	human_stops,
	UNTRUSTED_AUTHOR_KEY,
	idle_stops,
	is_key,
	labels: issue_human_stops_labelled.labels,
}

export { issue_human_stops }
export type { HumanStopKey }

export { type HumanStop } from './issue-human-stops-labelled'
