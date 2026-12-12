import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { z } from 'zod'

// The parks `backlog:drive` already announced (joshuafolkken/kit#9643). `--window` ends the process and a
// supervisor restarts it, so the record lives in a file, not in memory. Best-effort: an unreadable or
// unwritable file is the same as an empty record.

const NOTIFIED_PATH = '.josh/tmp/backlog-drive-notified.json'

function parse(text: string): Set<string> {
	// A non-list file throws here and `load` reads it as an empty record.
	return new Set(z.array(z.string()).parse(JSON.parse(text)))
}

function load(file: string = NOTIFIED_PATH): Set<string> {
	try {
		return existsSync(file) ? parse(readFileSync(file, 'utf8')) : new Set()
	} catch {
		return new Set()
	}
}

function save(notified: ReadonlySet<string>, file: string = NOTIFIED_PATH): void {
	try {
		mkdirSync(path.dirname(file), { recursive: true })
		writeFileSync(file, JSON.stringify([...notified]))
	} catch {
		// Best-effort: a record we could not write is announced again after a restart.
	}
}

const backlog_drive_notified_store = { load, save }

export { backlog_drive_notified_store }
