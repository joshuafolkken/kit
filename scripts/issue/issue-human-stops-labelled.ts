import {
	ALREADY_DONE_LABEL,
	NEEDS_DECISION_LABEL,
	NEEDS_HUMAN_MERGE_LABEL,
	NEEDS_HUMAN_REVIEW_LABEL,
} from './issue-labels'

// joshuafolkken/kit#9377: the human stops a label carries, apart from the rest of the registry
// (`issue-human-stops.ts`), so the served board reads their labels without the Issue-body module the
// other stops' reasons are written with reaching the browser.

// One column per session language, as `issue-body-keys.ts` holds its rows: the idle notice picks the
// column its body is written in.
interface IdleHeading {
	ja: string
	en: string
}

interface HumanStop {
	key: string
	reason: string
	// The label that carries the stop, when one does.
	label?: string
	// The idle notification's heading for the issues waiting on it, when it lists them.
	idle_heading?: IdleHeading
}

const LABELLED_STOPS = [
	{
		key: NEEDS_DECISION_LABEL,
		label: NEEDS_DECISION_LABEL,
		reason: 'A judgement only a person can make; the run parks that issue and continues.',
		idle_heading: {
			ja: `判断待ち（${NEEDS_DECISION_LABEL}）:`,
			en: `Waiting on a decision (${NEEDS_DECISION_LABEL}):`,
		},
	},
	{
		key: NEEDS_HUMAN_REVIEW_LABEL,
		label: NEEDS_HUMAN_REVIEW_LABEL,
		reason: "A person's explicit instruction on the issue; only a person removes it.",
	},
	{
		key: NEEDS_HUMAN_MERGE_LABEL,
		label: NEEDS_HUMAN_MERGE_LABEL,
		reason:
			'A PR changing `.github/workflows/**` rewrites its own CI gate; merging it unattended would weaken the gate.',
		idle_heading: {
			ja: `人のマージ待ち（${NEEDS_HUMAN_MERGE_LABEL}）:`,
			en: `Waiting on a person to merge (${NEEDS_HUMAN_MERGE_LABEL}):`,
		},
	},
	{
		key: ALREADY_DONE_LABEL,
		label: ALREADY_DONE_LABEL,
		reason:
			'The work is already merged but the evidence cites no merged PR or commit on main that `issue:already-done` can check, so a person closes it.',
		idle_heading: {
			ja: `人のクローズ待ち（${ALREADY_DONE_LABEL}）:`,
			en: `Waiting on a person to close (${ALREADY_DONE_LABEL}):`,
		},
	},
] as const satisfies ReadonlyArray<HumanStop>

// The labels that carry a stop waiting on a person.
function labels(): ReadonlySet<string> {
	return new Set(LABELLED_STOPS.map((stop) => stop.label))
}

const issue_human_stops_labelled = { LABELLED_STOPS, labels }

export { issue_human_stops_labelled }
export type { HumanStop, IdleHeading }
