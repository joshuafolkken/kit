import { existsSync, readFileSync } from 'node:fs'
import { stamp_file } from '#scripts/josh/stamp-file'
import { atomic_write } from '#scripts/lib/atomic-write'
import { lane_ledger } from './lane-ledger'
import { lane_ledger_archive } from './lane-ledger-archive'
import { lane_ledger_write } from './lane-ledger-write'

// **The archive's non-merge records past 30 days are dropped** (joshuafolkken/kit#9358): the archive
// only grew, and its older lines are read by nothing but a per-issue look back. 30 days covers that
// look back; the 3-day median reads the ledger and the baseline reads merges, which stay for all time
// — the rule the rotation already applies (`lane-ledger-archive.ts`), at a longer cutoff. A malformed
// line stays, as it does there.
//
// The archive is replaced by a rename under the rotation's lock, so a rotation appending to it and a
// trim never meet; the ledger itself is not touched, so the ledger's writers are not either.

const ARCHIVE_RETENTION_DAYS = 30

const { LINE_SEPARATOR } = lane_ledger_write
const { LEDGER_FILE_MODE, MS_PER_DAY, archive_of, partition, with_rotation_lock } =
	lane_ledger_archive

function trim_held(archive: string, cutoff_ms: number): number {
	const text = readFileSync(archive, 'utf8')
	const end = text.lastIndexOf(LINE_SEPARATOR) + 1
	const split = partition(text.slice(0, end), cutoff_ms)

	if (split.count === 0) return 0

	atomic_write.replace_file(archive, `${split.kept}${text.slice(end)}`, { mode: LEDGER_FILE_MODE })

	return split.count
}

// The count of records dropped: 0 when none is past the retention, the archive is absent or not this
// account's, or a rotation or another trim holds the lock.
function trim(ledger: string, now_ms: number = Date.now()): number {
	const archive = archive_of(ledger)

	if (!existsSync(archive) || !stamp_file.is_own_regular_file(archive)) return 0

	const cutoff_ms = now_ms - ARCHIVE_RETENTION_DAYS * MS_PER_DAY

	return with_rotation_lock(ledger, () => trim_held(archive, cutoff_ms))
}

// This repository's archive trimmed; a test run has no ledger (`lane_ledger.target`).
async function trim_target(): Promise<number> {
	const ledger = await lane_ledger.target()

	return ledger === undefined ? 0 : trim(ledger)
}

const lane_ledger_archive_trim = { ARCHIVE_RETENTION_DAYS, trim, trim_target }

export { lane_ledger_archive_trim }
