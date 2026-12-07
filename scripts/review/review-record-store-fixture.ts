import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { OBSERVATION_LEDGER_DIRECTORY } from '#scripts/observations/observation-ledger'
import { vi } from 'vitest'
import { review_record_store } from './review-record-store'

// Fixtures shared by the suites whose subject reads the review round records
// (joshuafolkken/kit#9509): a checkout that keeps the observation ledger — the records are owed — with
// the store pointed at a directory of its own, never the clone's run state.

const STORE_DIRECTORY_NAME = 'review-store'

// `root` keeps the ledger and the store lives under it; call after `vi.restoreAllMocks` resets spies.
function kept_root(root: string): string {
	mkdirSync(path.join(root, OBSERVATION_LEDGER_DIRECTORY), { recursive: true })
	vi.spyOn(review_record_store, 'directory').mockReturnValue(path.join(root, STORE_DIRECTORY_NAME))

	return root
}

// `kept_root`, its store holding `content` as the issue's records.
function recorded_root(root: string, issue: number, content: string): string {
	kept_root(root)
	const home = review_record_store.directory()

	mkdirSync(home, { recursive: true })
	writeFileSync(review_record_store.file_path(issue, home), content, 'utf8')

	return root
}

const review_record_store_fixture = { kept_root, recorded_root }

export { review_record_store_fixture }
