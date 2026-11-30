import { auto_ok_fixture, CREATED_LATER } from '#scripts/auto-ok/auto-ok-fixture'
import { epic_index } from '#scripts/epic/epic-index'
import { epic_next_read } from '#scripts/epic/epic-next-read'
import {
	AUTO_OK_LABEL,
	EPIC_LABEL,
	HANDOFF_IMPLEMENTING_LABEL,
	IN_PROGRESS_LABEL,
	RUN_MANUAL_LABEL,
} from '#scripts/issue/issue-labels'
import { expect, it, vi } from 'vitest'
import { backlog_fixture } from './backlog-fixture'
import { backlog_pool } from './backlog-pool'

// joshuafolkken/kit#9234: the pool reads no epic a label keeps from the pickup, so it offers none of
// that epic's children.

const ROOT = 800
const NESTED = 801
const CHILD = 802
const REFUSING = [RUN_MANUAL_LABEL, HANDOFF_IMPLEMENTING_LABEL]

async function epics_read(
	root_labels: ReadonlyArray<string>,
	nested_labels: ReadonlyArray<string>,
): Promise<ReadonlyArray<number>> {
	const read = vi
		.spyOn(epic_next_read, 'read_snapshots')
		.mockResolvedValue({ reads: [], notices: [] })
	const root = auto_ok_fixture.issue(ROOT, CREATED_LATER, [
		AUTO_OK_LABEL,
		EPIC_LABEL,
		...root_labels,
	])
	const tracking = epic_index.build_tracking([
		{ number: ROOT, body: `- [ ] #${String(NESTED)}` },
		{
			number: NESTED,
			body: `- [ ] #${String(CHILD)}`,
			labels: nested_labels.map((name) => ({ name })),
		},
	])

	await backlog_pool.read_epics({
		opted_in: { issues: [root] },
		tracking,
		repo: backlog_fixture.REPO,
	})

	return (read.mock.lastCall?.[0] ?? []).map((reference) => reference.number)
}

it('reads an opted-in root and the epic nested in it', async () => {
	expect(await epics_read([], [])).toStrictEqual([ROOT, NESTED])
})

it.each(REFUSING)('reads nothing below a root carrying %s', async (label) => {
	expect(await epics_read([label], [])).toStrictEqual([])
})

it.each(REFUSING)('waits on time, not a person, for a running issue carrying %s', (label) => {
	const labels = [AUTO_OK_LABEL, IN_PROGRESS_LABEL, label]
	const pool = backlog_pool.classify_standalone(
		[auto_ok_fixture.issue(CHILD, CREATED_LATER, labels)],
		{ tracked: new Map(), exclude: [], repo: backlog_fixture.REPO, running: new Set() },
	)

	expect(pool.time.map((child) => child.number)).toStrictEqual([CHILD])
	expect(pool.human).toStrictEqual([])
	expect(pool.runnable).toStrictEqual([])
})

it.each(REFUSING)('leaves out a nested epic carrying %s', async (label) => {
	expect(await epics_read([], [label])).toStrictEqual([ROOT])
})
