import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// joshuafolkken/kit#7654: the path for consumers the migration entry stops on is reached from the
// other entry docs.
// joshuafolkken/kit#7680: the document is written in English, so its anchors are English too.
const DOCS_DIR = path.join(import.meta.dirname, '..', '..', 'docs')
const DOCUMENT = 'registry-migration.md'
const ANCHOR = `${DOCUMENT}#when-the-entry-stops`
const WORK_LEFT_ANCHOR = `${DOCUMENT}#work-left-after-the-migration`
const UTF8 = 'utf8'

function read_document(relative: string): string {
	return readFileSync(path.join(DOCS_DIR, relative), UTF8)
}

describe('registry-migration.md stopped-entry section', () => {
	it.each([
		['troubleshooting.md', ANCHOR],
		[path.join('how-to', 'update-kit.md'), ANCHOR],
		['authentication.md', WORK_LEFT_ANCHOR],
	])('is linked from %s at %s', (relative, anchor) => {
		expect(read_document(relative)).toContain(anchor)
	})
})
