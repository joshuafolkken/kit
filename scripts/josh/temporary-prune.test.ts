import { existsSync, lutimesSync, mkdirSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { durable_state_prune } from './durable-state-prune'
import { temporary_prune } from './temporary-prune'

// joshuafolkken/kit#9379: the main checkout's `.josh/tmp/` drops an entry unwritten past its retention,
// keeps what a later run reads back, and holds `scratch/` within a size cap.

const TEST_PREFIX = 'josh-temporary-prune-test-'
const BASH_REVERT = 'bash-revert'
const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
const MS_PER_SECOND = 1000
const NOW_MS = Date.parse('2026-10-25T00:00:00Z')
const STALE_DAYS = durable_state_prune.LOG_RETENTION_DAYS + 1
const FRESH_DAYS = 1
const RECENT_DAYS = 0
// Older than the last day the cap spares, so only the cap's stop keeps the newest.
const CAPPED_DAYS = 2
const SMALL_CAP_BYTES = 100
const LARGE_BYTES = 80

const make_directory = temporary_directory('suite')

function age(target: string, age_days: number): string {
	const seconds = (NOW_MS - age_days * DAY_MS) / MS_PER_SECOND

	utimesSync(target, seconds, seconds)

	return target
}

function file_at(directory: string, name: string, age_days: number, bytes = 1): string {
	const target = path.join(directory, name)

	mkdirSync(path.dirname(target), { recursive: true })
	writeFileSync(target, 'x'.repeat(bytes))

	return age(target, age_days)
}

function directory_at(directory: string, name: string, age_days: number): string {
	const target = path.join(directory, name)

	mkdirSync(target, { recursive: true })
	writeFileSync(path.join(target, 'brief.md'), 'brief')
	age(path.join(target, 'brief.md'), age_days)

	return age(target, age_days)
}

function prune(directory: string, cap_bytes?: number): void {
	temporary_prune.prune(directory, NOW_MS, cap_bytes)
}

describe('temporary_prune.prune — age', () => {
	it('removes a top-level entry past its retention and keeps a fresh one', () => {
		const temporary = make_directory(TEST_PREFIX)
		const stale_file = file_at(temporary, 'issue-body.md', STALE_DAYS)
		const stale_directory = directory_at(temporary, 'handoff-brief-AbC123', STALE_DAYS)
		const fresh = directory_at(temporary, 'handoff-kickoff-1761350400000', FRESH_DAYS)

		prune(temporary)

		expect(existsSync(stale_file)).toBe(false)
		expect(existsSync(stale_directory)).toBe(false)
		expect(existsSync(fresh)).toBe(true)
	})

	it('keeps every kind a later run reads back, at any age', () => {
		const temporary = make_directory(TEST_PREFIX)
		const kept = [
			file_at(temporary, 'handoff-9379.json', STALE_DAYS),
			file_at(temporary, 'size-approval-9379.json', STALE_DAYS),
			file_at(temporary, 'run-board-exit.json', STALE_DAYS),
			directory_at(temporary, 'bounded-check', STALE_DAYS),
		]

		prune(temporary)

		expect(kept.filter((target) => !existsSync(target))).toStrictEqual([])
	})

	it('keeps a bash-revert copy until its longer retention', () => {
		const temporary = make_directory(TEST_PREFIX)
		const revert = path.join(temporary, BASH_REVERT)
		const within = directory_at(revert, '2026-10-01T00-00-00.000Z', STALE_DAYS)
		const past_days = temporary_prune.BASH_REVERT_RETENTION_DAYS + 1
		const past = directory_at(revert, '2026-09-01T00-00-00.000Z', past_days)

		prune(temporary)

		expect(existsSync(within)).toBe(true)
		expect(existsSync(past)).toBe(false)
		expect(existsSync(revert)).toBe(true)
	})
})

describe('temporary_prune.prune_bash_revert', () => {
	it('prunes the copies in the run-state directory by the same retention', () => {
		const state = make_directory(TEST_PREFIX)
		const revert = path.join(state, BASH_REVERT)
		const within = directory_at(revert, 'within', STALE_DAYS)
		const past_days = temporary_prune.BASH_REVERT_RETENTION_DAYS + 1
		const past = directory_at(revert, 'past', past_days)

		temporary_prune.prune_bash_revert(state, NOW_MS)

		expect(existsSync(within)).toBe(true)
		expect(existsSync(past)).toBe(false)
	})
})

describe('temporary_prune.prune — scratch', () => {
	it('removes a scratch entry past its retention', () => {
		const temporary = make_directory(TEST_PREFIX)
		const stale = directory_at(path.join(temporary, 'scratch'), 'old-video', STALE_DAYS)

		prune(temporary)

		expect(existsSync(stale)).toBe(false)
	})

	it('removes the oldest scratch entries past the cap and keeps the newest', () => {
		const temporary = make_directory(TEST_PREFIX)
		const scratch = path.join(temporary, 'scratch')
		const oldest = file_at(scratch, 'oldest.mp4', CAPPED_DAYS + 2, LARGE_BYTES)
		const older = file_at(scratch, 'older.mp4', CAPPED_DAYS + 1, LARGE_BYTES)
		const newer = file_at(scratch, 'newer.mp4', CAPPED_DAYS, LARGE_BYTES)

		prune(temporary, SMALL_CAP_BYTES)

		const survivors = [oldest, older, newer].map((target) => existsSync(target))

		expect(survivors).toStrictEqual([false, false, true])
	})

	it('keeps what was written in the last day even past the cap', () => {
		const temporary = make_directory(TEST_PREFIX)
		const scratch = path.join(temporary, 'scratch')
		const first = file_at(scratch, 'first.mp4', RECENT_DAYS, LARGE_BYTES)
		const second = file_at(scratch, 'second.mp4', RECENT_DAYS, LARGE_BYTES)

		prune(temporary, SMALL_CAP_BYTES)

		expect([existsSync(first), existsSync(second)]).toStrictEqual([true, true])
	})

	it('dates a scratch folder by the newest write inside it', () => {
		const temporary = make_directory(TEST_PREFIX)
		const work = path.join(temporary, 'scratch', 'work')
		const clip = file_at(path.join(work, 'frames'), 'clip.mp4', RECENT_DAYS, LARGE_BYTES * 2)

		age(path.join(work, 'frames'), STALE_DAYS)
		age(work, STALE_DAYS)
		prune(temporary, SMALL_CAP_BYTES)

		expect(existsSync(clip)).toBe(true)
	})
})

describe('temporary_prune.prune — bounds', () => {
	it('leaves a missing directory alone', () => {
		const missing = path.join(make_directory(TEST_PREFIX), 'absent')

		prune(missing)

		expect(existsSync(missing)).toBe(false)
	})

	it('does nothing again within an hour of the last prune', () => {
		const temporary = make_directory(TEST_PREFIX)
		const stamp = file_at(temporary, temporary_prune.STAMP_NAME, RECENT_DAYS)
		const seconds = (NOW_MS - HOUR_MS / 2) / MS_PER_SECOND
		const stale = file_at(temporary, 'plan.md', STALE_DAYS)

		utimesSync(stamp, seconds, seconds)
		prune(temporary)

		expect(existsSync(stale)).toBe(true)
	})

	it('removes a stale link as a link and never touches what it points to', () => {
		const temporary = make_directory(TEST_PREFIX)
		const outside = directory_at(make_directory(TEST_PREFIX), 'outside', STALE_DAYS)
		const link = path.join(temporary, 'linked')
		const seconds = (NOW_MS - STALE_DAYS * DAY_MS) / MS_PER_SECOND

		symlinkSync(outside, link)
		lutimesSync(link, seconds, seconds)
		prune(temporary)

		expect(existsSync(link)).toBe(false)
		expect(existsSync(path.join(outside, 'brief.md'))).toBe(true)
	})
})
