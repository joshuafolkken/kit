import path from 'node:path'
import { stamp_file } from '#scripts/josh/stamp-file'
import { lane_ledger_write } from '#scripts/lane/lane-ledger-write'
import { run_carry } from '#scripts/run/carry/run-carry'
import type { RunEvent } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { run_merge_dated } from './run-merge-dated'

// joshuafolkken/kit#9208: a lane that merges after its backlogrun ended — or with no backlogrun at
// all, or under a later run that did not launch it — is put on record by the side that finished it,
// once, and never for a lane the carried run launched.

const make_directory = temporary_directory('suite')
const REPOSITORY = path.join(make_directory('run-merge-dated-unwatched-'), 'repository.git')
const CHILD = '9202'
const MERGED_TEXT = `#${CHILD} merged`
const CONFIRMED_AT = new Date('2026-11-29T10:02:14.000Z')
const RECORDED: RunEvent = {
	pos: 1,
	at: '2026-11-29T09:00:00.000Z',
	kind: 'merge',
	text: MERGED_TEXT,
}

const LAUNCHED: RunEvent = {
	pos: 1,
	at: '2026-11-29T08:00:00.000Z',
	kind: 'child-launch',
	text: `#${CHILD} lane:dispatch`,
}

const WITHDRAWN: RunEvent = {
	pos: 2,
	at: '2026-11-29T08:30:00.000Z',
	kind: 'withdraw',
	text: `#${CHILD} withdrawn`,
}

const emit = vi.spyOn(run_event_stream_emit, 'emit')
const events = vi.spyOn(run_event_stream_emit, 'invocation_or_all_events')
const current = vi.spyOn(run_event_stream_emit, 'current_events')
const record_merge = vi.spyOn(lane_ledger_write, 'record_merge')

vi.spyOn(run_carry, 'repository_directory').mockResolvedValue(REPOSITORY)

function carry_run(): void {
	stamp_file.write_stamp(
		run_carry.carry_path(REPOSITORY),
		run_carry.fresh_carry('backlogrun', {}, CONFIRMED_AT),
	)
}

beforeEach(() => {
	emit.mockReset().mockResolvedValue(undefined)
	events.mockReset().mockResolvedValue([])
	current.mockReset().mockResolvedValue([])
	record_merge.mockReset().mockResolvedValue(undefined)
	run_carry.end_carry(run_carry.carry_path(REPOSITORY))
})

describe('run_merge_dated.put_unwatched_on_record', () => {
	it('writes the merge event and the ledger merge once when no run is carried (ended or never launched)', async () => {
		await run_merge_dated.put_unwatched_on_record(CHILD, CONFIRMED_AT)

		expect(emit).toHaveBeenCalledExactlyOnceWith('merge', MERGED_TEXT, { at: CONFIRMED_AT })
		expect(record_merge).toHaveBeenCalledExactlyOnceWith(Number(CHILD), CONFIRMED_AT)
	})

	it('writes nothing again over a merge the parent’s run:merge already recorded', async () => {
		events.mockResolvedValue([RECORDED])

		await run_merge_dated.put_unwatched_on_record(CHILD, CONFIRMED_AT)

		expect(emit).not.toHaveBeenCalled()
		expect(record_merge).not.toHaveBeenCalled()
	})

	it('leaves the merge of a lane the carried run launched to that run’s own run:merge', async () => {
		carry_run()
		current.mockResolvedValue([LAUNCHED])

		await run_merge_dated.put_unwatched_on_record(CHILD, CONFIRMED_AT)

		expect(emit).not.toHaveBeenCalled()
		expect(record_merge).not.toHaveBeenCalled()
	})

	it('records once a lane an earlier, stopped run launched, while a later run is carried', async () => {
		carry_run()
		current.mockResolvedValue([{ ...LAUNCHED, text: '#9999 lane:dispatch' }])

		await run_merge_dated.put_unwatched_on_record(CHILD, CONFIRMED_AT)

		expect(emit).toHaveBeenCalledExactlyOnceWith('merge', MERGED_TEXT, { at: CONFIRMED_AT })
		expect(record_merge).toHaveBeenCalledExactlyOnceWith(Number(CHILD), CONFIRMED_AT)
	})

	it('leaves every merge to the run while its record cannot be read', async () => {
		stamp_file.write_text_stamp(run_carry.carry_path(REPOSITORY), '{ not json')

		await run_merge_dated.put_unwatched_on_record(CHILD, CONFIRMED_AT)

		expect(emit).not.toHaveBeenCalled()
		expect(current).not.toHaveBeenCalled()
	})
})

describe('run_merge_dated.put_unwatched_on_record after a withdrawal', () => {
	it('records the merge of a lane withdrawn and handed off again, which launches nothing new', async () => {
		carry_run()
		current.mockResolvedValue([LAUNCHED, WITHDRAWN])

		await run_merge_dated.put_unwatched_on_record(CHILD, CONFIRMED_AT)

		expect(emit).toHaveBeenCalledExactlyOnceWith('merge', MERGED_TEXT, { at: CONFIRMED_AT })
		expect(record_merge).toHaveBeenCalledExactlyOnceWith(Number(CHILD), CONFIRMED_AT)
	})

	it('leaves the merge of a lane launched again after its withdrawal to the run', async () => {
		carry_run()
		current.mockResolvedValue([LAUNCHED, WITHDRAWN, { ...LAUNCHED, pos: 3 }])

		await run_merge_dated.put_unwatched_on_record(CHILD, CONFIRMED_AT)

		expect(emit).not.toHaveBeenCalled()
		expect(record_merge).not.toHaveBeenCalled()
	})
})
