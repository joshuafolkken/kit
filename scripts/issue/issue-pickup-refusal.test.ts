import { describe, expect, it } from 'vitest'
import {
	AUTO_OK_LABEL,
	HANDOFF_IMPLEMENTING_LABEL,
	RUN_LANE_LABEL,
	RUN_MANUAL_LABEL,
	RUN_SOLO_LABEL,
} from './issue-labels'
import { issue_pickup_refusal } from './issue-pickup-refusal'

// joshuafolkken/kit#9234: one predicate decides whether an unattended pickup may start an issue.

const ISSUE = 9234
const REFUSING = [RUN_MANUAL_LABEL, HANDOFF_IMPLEMENTING_LABEL]
const COMPANIONS = [AUTO_OK_LABEL, RUN_LANE_LABEL, RUN_SOLO_LABEL]
const PAIRS = REFUSING.flatMap((label) => COMPANIONS.map((other) => [label, other] as const))

describe('issue_pickup_refusal.label_of', () => {
	it.each(PAIRS)('refuses %s beside %s', (label, other) => {
		expect(issue_pickup_refusal.label_of([other, label])).toBe(label)
		expect(issue_pickup_refusal.is_refused([{ name: other }, { name: label }])).toBe(true)
	})

	it('reads the label in any letter case', () => {
		expect(issue_pickup_refusal.label_of(['Run:Manual'])).toBe(RUN_MANUAL_LABEL)
	})

	it('lets an issue without a refusing label through', () => {
		expect(issue_pickup_refusal.label_of(COMPANIONS)).toBeUndefined()
		expect(issue_pickup_refusal.reason_of(COMPANIONS, ISSUE)).toBeUndefined()
		expect(issue_pickup_refusal.refusal_text([], ISSUE)).toBeUndefined()
		expect(issue_pickup_refusal.is_refused(undefined)).toBe(false)
	})
})

describe('issue_pickup_refusal reasons', () => {
	it.each(REFUSING)('names %s and the command that starts the issue', (label) => {
		const reason = issue_pickup_refusal.reason_of([label], ISSUE)

		expect(reason).toContain(label)
		expect(reason).toContain('fullrun #9234')
	})

	it('keeps a reference that names another repository whole', () => {
		expect(issue_pickup_refusal.reason_of([RUN_MANUAL_LABEL], 'owner/app#5')).toBe(
			'run:manual — a person starts it: fullrun owner/app#5',
		)
	})

	it('offers the josh command that lifts run:manual, and the hand removal for a run:merge park', () => {
		const text = issue_pickup_refusal.refusal_text([RUN_MANUAL_LABEL], ISSUE)

		expect(text).toContain(`pnpm josh auto-ok:judge --apply ${String(ISSUE)} --lane`)
		expect(text).toContain('remove `run:manual` by hand')
		expect(issue_pickup_refusal.refusal_text([HANDOFF_IMPLEMENTING_LABEL], ISSUE)).not.toContain(
			'remove',
		)
	})
})
