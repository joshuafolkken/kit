import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { document_reachability } from './document-reachability'
import { entry_read_set } from './entry-read-set'

const ROOT = process.cwd()
const ORDINARY_ENTRIES = ['kickoff', 'fullrun', 'halfrun', 'prrun', 'backlogrun']
const DEFERRED = ['delegation.md', 'issue-scout.md']

describe('decision procedures are delivered when needed', () => {
	it.each(ORDINARY_ENTRIES)('%s costs decision documents after entry', (entry) => {
		const read_set = entry_read_set.read_set(ROOT, entry)
		const later = entry_read_set.costed(ROOT, entry).point_of_use.map((one) => one.file)

		for (const name of DEFERRED) {
			expect(read_set.files).not.toContain(name)
			expect(later).toContain(name)
		}
	})

	it('covers the deferred documents in the total-read budget', () => {
		const covered = document_reachability.covered_documents(ROOT)

		for (const name of DEFERRED) {
			expect(covered).toContain(path.join(entry_read_set.SKILL_DIRECTORY, name))
		}
	})
})
