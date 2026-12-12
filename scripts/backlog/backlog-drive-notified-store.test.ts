import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { backlog_drive_notified_store } from './backlog-drive-notified-store'

// joshuafolkken/kit#9643: the announced parks survive a `backlog:drive` restart.

const create_directory = temporary_directory()
const PREFIX = 'notified-store-'

describe('backlog_drive_notified_store', () => {
	it('reads back what it saved, creating missing directories', () => {
		const file = path.join(create_directory(PREFIX), 'deep', 'n.json')

		backlog_drive_notified_store.save(new Set(['1', '2']), file)

		expect(backlog_drive_notified_store.load(file)).toStrictEqual(new Set(['1', '2']))
	})

	it('reads an absent file as an empty record', () => {
		const file = path.join(create_directory(PREFIX), 'none.json')

		expect(backlog_drive_notified_store.load(file)).toStrictEqual(new Set())
	})

	it('reads a corrupt or non-list file as an empty record', () => {
		const file = path.join(create_directory(PREFIX), 'bad.json')

		writeFileSync(file, '{not json')
		expect(backlog_drive_notified_store.load(file)).toStrictEqual(new Set())
		writeFileSync(file, '{"a":1}')
		expect(backlog_drive_notified_store.load(file)).toStrictEqual(new Set())
	})
})
