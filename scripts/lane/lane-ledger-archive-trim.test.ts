import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { repository_lock } from '#scripts/git/repository-lock'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { lane_ledger_archive } from './lane-ledger-archive'
import { lane_ledger_archive_trim } from './lane-ledger-archive-trim'

// joshuafolkken/kit#9358: the archive drops its non-merge records past 30 days, keeps merges and newer
// records, and never meets a rotation.

const TEST_PREFIX = 'josh-lane-ledger-archive-trim-test-'
const NOW_MS = Date.parse('2026-12-03T00:00:00Z')
const DAY_MS = 86_400_000
const OLD_DAYS = lane_ledger_archive_trim.ARCHIVE_RETENTION_DAYS + 1
const NEW_DAYS = lane_ledger_archive_trim.ARCHIVE_RETENTION_DAYS - 1
const STARTUP_OLD_DAYS = lane_ledger_archive.STARTUP_RETENTION_DAYS + 1
const MALFORMED = 'not json'
const PARTIAL = '{"kind":"load"'

const make_directory = temporary_directory('suite')
const scratch = make_directory(TEST_PREFIX)

function line(kind: string, days: number): string {
	return `${JSON.stringify({ kind, at: new Date(NOW_MS - days * DAY_MS).toISOString(), issue: days })}\n`
}

function ledger_with(name: string, archived: string): string {
	const ledger = path.join(scratch, `${name}.jsonl`)

	writeFileSync(ledger, '', { mode: 0o600 })
	writeFileSync(lane_ledger_archive.archive_of(ledger), archived, { mode: 0o600 })

	return ledger
}

function archive_text(ledger: string): string {
	return readFileSync(lane_ledger_archive.archive_of(ledger), 'utf8')
}

describe('lane_ledger_archive_trim.trim', () => {
	it('drops non-merge records past 30 days and keeps merges and newer records', () => {
		const ledger = ledger_with(
			'trim',
			[
				line('load', OLD_DAYS),
				line('merge', OLD_DAYS),
				line('dispatch', OLD_DAYS),
				line('dispatch', NEW_DAYS),
			].join(''),
		)

		expect(lane_ledger_archive_trim.trim(ledger, NOW_MS)).toBe(2)
		expect(archive_text(ledger)).toBe(`${line('merge', OLD_DAYS)}${line('dispatch', NEW_DAYS)}`)
	})

	it('keeps a malformed line and an unfinished last line', () => {
		const ledger = ledger_with('malformed', `${MALFORMED}\n${line('load', OLD_DAYS)}${PARTIAL}`)

		expect(lane_ledger_archive_trim.trim(ledger, NOW_MS)).toBe(1)
		expect(archive_text(ledger)).toBe(`${MALFORMED}\n${PARTIAL}`)
	})

	it('leaves the archive untouched when nothing is past the retention', () => {
		const text = line('load', NEW_DAYS)
		const ledger = ledger_with('fresh', text)

		expect(lane_ledger_archive_trim.trim(ledger, NOW_MS)).toBe(0)
		expect(archive_text(ledger)).toBe(text)
	})

	it('answers 0 for a ledger with no archive', () => {
		expect(lane_ledger_archive_trim.trim(path.join(scratch, 'none.jsonl'), NOW_MS)).toBe(0)
	})
})

describe('lane_ledger_archive_trim.trim of startup spans', () => {
	it('drops a startup span past its one-day retention long before 30 days (#10021)', () => {
		const ledger = ledger_with(
			'startup',
			[line('startup', STARTUP_OLD_DAYS), line('load', STARTUP_OLD_DAYS)].join(''),
		)

		expect(lane_ledger_archive_trim.trim(ledger, NOW_MS)).toBe(1)
		expect(archive_text(ledger)).toBe(line('load', STARTUP_OLD_DAYS))
	})
})

describe('lane_ledger_archive_trim.trim beside the rotation', () => {
	it('does nothing while a rotation holds the lock', () => {
		const text = line('load', OLD_DAYS)
		const ledger = ledger_with('held', text)
		const trimmed = repository_lock.with_lock_sync(
			() => lane_ledger_archive_trim.trim(ledger, NOW_MS),
			`${ledger}.rotate.lock`,
			0,
		)

		expect(trimmed).toBe(0)
		expect(archive_text(ledger)).toBe(text)
	})

	it('leaves the history readable after a trim', () => {
		const ledger = ledger_with('history', `${line('load', OLD_DAYS)}${line('merge', OLD_DAYS)}`)

		writeFileSync(ledger, line('dispatch', 1), { mode: 0o600 })
		lane_ledger_archive_trim.trim(ledger, NOW_MS)

		const kinds = lane_ledger_archive.history_at(ledger).map((entry) => entry.kind)

		expect(kinds).toStrictEqual(['merge', 'dispatch'])
	})
})
