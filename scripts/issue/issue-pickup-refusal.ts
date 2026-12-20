import { issue_auto_ok } from './issue-auto-ok'
import { issue_cite } from './issue-cite'
import { HANDOFF_IMPLEMENTING_LABEL, has_label_name, RUN_MANUAL_LABEL } from './issue-labels'

// **Whether an unattended pickup may start an issue, decided here alone** (joshuafolkken/kit#9234).
// Every pickup route calls this rather than naming the labels itself, and a refusal outranks
// `auto-ok`. A run a person types never asks. What each label means: `docs/labels-and-run-states.md`.
interface Refusal {
	label: string
	why: string
	// What hands the issue to backlogrun instead. A run manages `handoff:implementing` itself, so
	// nobody is told to remove it.
	release?: (issue: number) => string
}

// `auto-ok:judge` lifts a filing's `run:manual` once the constraint section is gone; the one
// `run:merge` parks with and a hand-applied one stay for a person (joshuafolkken/kit#9997).
function manual_release(issue: number): string {
	return `, or remove \`${issue_auto_ok.constraint_heading()}\` from the body and run \`pnpm josh auto-ok:judge --apply ${String(issue)} --lane\` to hand it to backlogrun (a \`run:merge\` park or a hand-applied label: remove \`${RUN_MANUAL_LABEL}\` by hand)`
}

const REFUSALS: ReadonlyArray<Refusal> = [
	{ label: RUN_MANUAL_LABEL, why: 'a person starts it', release: manual_release },
	{ label: HANDOFF_IMPLEMENTING_LABEL, why: 'the run that filed it implements it' },
]

function refusal_of(labels: ReadonlyArray<string>): Refusal | undefined {
	return REFUSALS.find(({ label }) => has_label_name(labels, label))
}

/** The label refusing an unattended pickup, or `undefined` where the issue may be picked up. */
function label_of(labels: ReadonlyArray<string>): string | undefined {
	return refusal_of(labels)?.label
}

/** Why an unattended pickup refuses the issue, with the command a person starts it by. */
function reason_of(labels: ReadonlyArray<string>, issue: number | string): string | undefined {
	const found = refusal_of(labels)
	// Plain, because it is the command a person types. A string is a whole reference, which names the
	// repository of an issue that is not in this one.
	const reference = typeof issue === 'string' ? issue : issue_cite.plain_for('terminal', issue)

	return found && `${found.label} — ${found.why}: fullrun ${reference}`
}

/** The reason with its other way out, for a person who named the issue explicitly. */
function refusal_text(labels: ReadonlyArray<string>, issue: number): string | undefined {
	const reason = reason_of(labels, issue)

	return reason && `${reason}${refusal_of(labels)?.release?.(issue) ?? ''}`
}

/** The same refusal for a listing row, which carries its labels as objects. */
function is_refused(labels: ReadonlyArray<{ name: string }> | undefined): boolean {
	return label_of((labels ?? []).map((label) => label.name)) !== undefined
}

const issue_pickup_refusal = { label_of, reason_of, refusal_text, is_refused }

export { issue_pickup_refusal }
