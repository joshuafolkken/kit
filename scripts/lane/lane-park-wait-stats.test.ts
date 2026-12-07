import type { TimelineEvent } from '#scripts/epic/epic-label-age'
import { MS_PER_MINUTE } from '#scripts/lib/timeouts'
import { describe, expect, it } from 'vitest'
import { lane_human_wait_stats } from './lane-human-wait-stats'
import { lane_park_wait_stats } from './lane-park-wait-stats'
import { lane_stats } from './lane-stats'

// joshuafolkken/kit#9485: a wait on a person keeps why it began and who ended it, and `lane:stats`
// ranks the waits by that cause and adopter (ac-75e6b974).

const NOW = Date.parse('2026-12-07T12:00:00.000Z')
const WINDOW = lane_stats.window_of(1, NOW)
const DECISION = 'needs-decision'
const DECIDED = '## Decision (backlog:drive)\n\nAdopted option 1.'
const LATEST = '親（josh latest）'
const PERSON = '人'

function minutes_ago(minutes: number): string {
	return new Date(NOW - minutes * MS_PER_MINUTE).toISOString()
}

function labeled(minutes: number, name = DECISION): TimelineEvent {
	return { event: 'labeled', created_at: minutes_ago(minutes), label: { name } }
}

function unlabeled(minutes: number, name = DECISION): TimelineEvent {
	return { event: 'unlabeled', created_at: minutes_ago(minutes), label: { name } }
}

function commented(minutes: number, body: string): TimelineEvent {
	return { event: 'commented', created_at: minutes_ago(minutes), body }
}

function park(tier: string, permission: string): string {
	return [
		'### 選択肢',
		'1. Take the recommended act',
		`   - 層: ${tier}`,
		`   - 必要な権限: ${permission}`,
		'2. Leave it',
		'   - 層: A',
		'   - 必要な権限: なし',
		'',
		'### 推奨',
		'1 the plan says so',
	].join('\n')
}

function waits_of(
	body: string,
	decision?: string,
): ReturnType<typeof lane_human_wait_stats.label_waits> {
	const decided = decision === undefined ? [] : [commented(40, decision)]

	return lane_human_wait_stats.label_waits([
		labeled(60),
		commented(59, body),
		...decided,
		unlabeled(30),
	])
}

describe('lane_park_wait_stats.classify — through label_waits', () => {
	it('names the parent act and the parent as adopter when its decision falls inside', () => {
		const [wait] = waits_of(park('A', LATEST), DECIDED)

		expect(wait).toMatchObject({ cause: 'latest', adopter: 'parent' })
	})

	it("names a person's pick and a person as adopter when no decision comment falls inside", () => {
		const [wait] = waits_of(park('B', PERSON))

		expect(wait).toMatchObject({ cause: 'person', adopter: 'person' })
	})

	it('names a park with no recommendation a parent may adopt no-pick', () => {
		const [wait] = waits_of(park('C', PERSON))

		expect(wait).toMatchObject({ cause: 'no-pick', adopter: 'person' })
	})

	it('names another stop by its label and leaves an open wait with no adopter', () => {
		const label = 'needs-human-merge'
		const [wait] = lane_human_wait_stats.label_waits([labeled(60, label)])

		expect(wait).toStrictEqual({ reason: label, at: minutes_ago(60), cause: label })
	})
})

describe('lane_park_wait_stats.table', () => {
	it('prints one row per cause and adopter with its count, median and total', () => {
		const waits = [
			...waits_of(park('A', LATEST), DECIDED),
			...waits_of(park('A', LATEST), DECIDED),
			...waits_of(park('B', PERSON)),
		]
		const rows = lane_park_wait_stats.table(waits, WINDOW).split('\n')

		expect(rows[0]).toBe('| park wait | adopter | waits | wait median (min) | wait total (min) |')
		expect(rows.slice(2)).toStrictEqual([
			'| latest | parent | 2 | 30.0 | 60.0 |',
			'| person | person | 1 | 30.0 | 30.0 |',
		])
	})

	it('counts an unanswered wait under open', () => {
		const waits = lane_human_wait_stats.label_waits([labeled(60), commented(59, park('B', PERSON))])

		expect(lane_park_wait_stats.table(waits, WINDOW).split('\n').slice(2)).toStrictEqual([
			'| person | open | 1 | not measured | not measured |',
		])
	})
})
