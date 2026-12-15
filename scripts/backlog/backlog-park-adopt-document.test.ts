import { read_unwrapped } from '#scripts/document/ai-document-fixture'
import { describe, expect, it } from 'vitest'

const PARK_DOC = '.claude/skills/workflow-commands/backlogrun-park.md'

// joshuafolkken/kit#6671: a park the parent resolves by `--adopt` and a park left for a person are
// two named sections.
const PARK_HEADINGS: ReadonlyArray<string> = [
	'### A park the parent session resolves',
	'### A park left for a person',
	'### A wait is declared',
]

// 2026-12-15: a child wrote its wait as a prose line, which nothing holds the Issue on.
const WAIT_DECLARATIONS: ReadonlyArray<string> = [
	'`blocked-by` on another Issue',
	'`実施可能日` (a date)',
	'`実施可能条件` (K merges after a PR)',
	'`実施可能リリース` (a published release containing a PR)',
	'a prose `待ち:` line is not a wait',
]

describe('the parent-resolved and person-kept parks are told apart', () => {
	it.each(PARK_HEADINGS)('backlogrun-park.md has the heading %s', (heading) => {
		expect(read_unwrapped(PARK_DOC)).toContain(heading)
	})
})

describe('a wait is declared, never prose', () => {
	it.each(WAIT_DECLARATIONS)('backlogrun-park.md names the declared wait %s', (phrase) => {
		expect(read_unwrapped(PARK_DOC)).toContain(phrase)
	})
})
