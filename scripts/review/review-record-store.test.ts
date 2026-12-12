import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { review_record_store } from './review-record-store'
import { review_record_store_fixture } from './review-record-store-fixture'

const make_directory = temporary_directory('suite')
const TEST_DIR = make_directory('review-record-store-')
const ISSUE = 9509
const OTHER_ISSUE = 9400
const LINE = '- rf:none:none:none:2026-12-08:#9509'
const OTHER_LINE = '- rf:none:none:none:2026-12-07:#9400'

afterEach(() => {
	vi.restoreAllMocks()
})

describe('review_record_store.file_path', () => {
	it('names one file per issue under the store directory', () => {
		const home = path.join(TEST_DIR, 'named')

		expect(review_record_store.file_path(ISSUE, home)).toBe(
			path.join(home, 'josh-review-record-9509.md'),
		)
	})
})

describe('review_record_store.append and read', () => {
	it('reads back every issue in name order, each line ending in a newline', async () => {
		const home = path.join(TEST_DIR, 'appended')

		await review_record_store.append(ISSUE, [LINE], home)
		await review_record_store.append(OTHER_ISSUE, [OTHER_LINE], home)

		expect(await review_record_store.read(home)).toBe(`${OTHER_LINE}\n${LINE}\n`)
	})

	it('writes nothing for no lines and reads an absent store as empty', async () => {
		const home = path.join(TEST_DIR, 'absent')

		await review_record_store.append(ISSUE, [], home)

		expect(await review_record_store.read(home)).toBe('')
	})

	it('ignores a file that is not a review record and ends an unterminated record', async () => {
		const home = path.join(TEST_DIR, 'mixed')

		mkdirSync(home, { recursive: true })
		writeFileSync(path.join(home, 'josh-other-1.md'), 'noise\n', 'utf8')
		writeFileSync(review_record_store.file_path(ISSUE, home), LINE, 'utf8')

		expect(await review_record_store.read(home)).toBe(`${LINE}\n`)
	})
})

describe('review_record_store.read_kept', () => {
	it('reads the store for a checkout that keeps the observation ledger', async () => {
		const root = review_record_store_fixture.recorded_root(
			path.join(TEST_DIR, 'kept'),
			ISSUE,
			`${LINE}\n`,
		)

		expect(await review_record_store.read_kept(root)).toBe(`${LINE}\n`)
	})

	it('answers undefined for a checkout without the ledger, never reading the store', async () => {
		const directory = vi.spyOn(review_record_store, 'directory')

		expect(await review_record_store.read_kept(path.join(TEST_DIR, 'consumer'))).toBeUndefined()
		expect(directory).not.toHaveBeenCalled()
	})
})
