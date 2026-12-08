import { read_unwrapped } from '#scripts/document/ai-document-fixture'
import { describe, expect, it } from 'vitest'

const PARK_DOC = '.claude/skills/workflow-commands/backlogrun-park.md'

// joshuafolkken/kit#6671: a park the parent resolves by `--adopt` and a park left for a person are
// two named sections.
const PARK_HEADINGS: ReadonlyArray<string> = [
	'### A park the parent session resolves',
	'### A park left for a person',
]

describe('the parent-resolved and person-kept parks are told apart', () => {
	it.each(PARK_HEADINGS)('backlogrun-park.md has the heading %s', (heading) => {
		expect(read_unwrapped(PARK_DOC)).toContain(heading)
	})
})
