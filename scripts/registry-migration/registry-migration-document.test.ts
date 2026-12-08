import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// joshuafolkken/kit#7654: the path for consumers the migration entry stops on is reached from the
// other entry docs, and never weakens the integrity check.
// joshuafolkken/kit#7680: the document is written in English, so its anchors are English too.
const DOCS_DIR = path.join(import.meta.dirname, '..', '..', 'docs')
const DOCUMENT = 'registry-migration.md'
const ANCHOR = `${DOCUMENT}#when-the-entry-stops`
const WORK_LEFT_ANCHOR = `${DOCUMENT}#work-left-after-the-migration`
const UTF8 = 'utf8'
const HEADING = '## When the entry stops'
const NEXT_HEADING = '\n## '
const INTEGRITY_BYPASS = /--no-verify|verify-store-integrity\s*=\s*false|--force/u

function read_document(relative: string): string {
	return readFileSync(path.join(DOCS_DIR, relative), UTF8)
}

function stopped_entry_section(): string {
	const text = read_document(DOCUMENT)
	const start = text.indexOf(HEADING)
	const end = text.indexOf(NEXT_HEADING, start + HEADING.length)

	return text.slice(start, end)
}

describe('registry-migration.md stopped-entry section', () => {
	it('never recommends disabling checksums or rewriting integrity', () => {
		const section = stopped_entry_section()

		expect(section).toContain(HEADING)
		expect(section).not.toMatch(INTEGRITY_BYPASS)
	})

	it.each([
		['troubleshooting.md', ANCHOR],
		[path.join('how-to', 'update-kit.md'), ANCHOR],
		['authentication.md', WORK_LEFT_ANCHOR],
	])('is linked from %s at %s', (relative, anchor) => {
		expect(read_document(relative)).toContain(anchor)
	})
})
