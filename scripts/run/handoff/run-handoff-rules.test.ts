import { describe, expect, it } from 'vitest'
import type { WorkflowHandoff } from './run-handoff-args'
import { run_handoff_rules, type SectionReader } from './run-handoff-rules'

// joshuafolkken/kit#9616: an investigated `kickoff new` child is handed its rules in the prompt, read
// from their documents at launch.

const INVESTIGATED = '- 調査済み: はい'
const NOT_INVESTIGATED = '- 調査済み: いいえ'
const NEW: WorkflowHandoff = {
	kind: 'workflow',
	keyword: 'kickoff',
	line: 'kickoff new',
	brief_file: 'b',
}
const NUMBERED: WorkflowHandoff = { ...NEW, line: 'kickoff #5' }

const RULE = 'rule'

function reader(text: string): SectionReader {
	return (file, heading) => `${text} from ${file} at ${heading}\n### Note\nnot handed over`
}

function partial(file: string, heading: string): string | undefined {
	return heading.startsWith('Words') ? undefined : `${file} ${heading}`
}

describe('run_handoff_rules.embedded', () => {
	it('carries every section the reader answers, each up to its first ### note', () => {
		const embedded = run_handoff_rules.embedded(NEW, INVESTIGATED, reader(RULE))

		expect(embedded?.startsWith(run_handoff_rules.HEADER)).toBe(true)

		for (const { file, heading } of run_handoff_rules.SOURCES) {
			expect(embedded).toContain(`rule from ${file} at ${heading}`)
		}

		expect(embedded).not.toContain('not handed over')
	})

	it('follows the document: a changed section changes the embedding', () => {
		const before = run_handoff_rules.embedded(NEW, INVESTIGATED, reader(RULE))
		const changed = 'changed rule'
		const after = run_handoff_rules.embedded(NEW, INVESTIGATED, reader(changed))

		expect(after).not.toEqual(before)
		expect(after).toContain(changed)
	})

	it('lets the child read a section a rule points to but does not carry, only when it applies', () => {
		expect(run_handoff_rules.HEADER).toContain(
			'`split-assessment.md`) is read only when that rule applies',
		)
	})

	it('resolves every section of the real documents', () => {
		expect(run_handoff_rules.embedded(NEW, INVESTIGATED)).toContain('issue:file')
	})

	it('embeds nothing when one section does not resolve', () => {
		expect(run_handoff_rules.embedded(NEW, INVESTIGATED, partial)).toBeUndefined()
	})

	it.each([
		['a brief not investigated', NEW, NOT_INVESTIGATED],
		['kickoff #N', NUMBERED, INVESTIGATED],
	])('embeds nothing for %s', (_label, handoff, brief) => {
		expect(run_handoff_rules.embedded(handoff, brief, reader(RULE))).toBeUndefined()
	})
})
