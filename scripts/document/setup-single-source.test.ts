import { describe, expect, it } from 'vitest'
import { linked_paths, read_document } from './ai-document-fixture'
import { document_section } from './document-section'

// Each setup explanation has one home (joshuafolkken/kit#2897): the init-or-start choice lives in
// init.md, the self-sync refusal in sync.md, and the josh subcommands in josh-commands.md. The other
// pages link to that home; these tests check the links and headings exist.
const INIT = 'docs/init.md'
const COMMANDS = 'docs/josh-commands.md'
const FULL_SETUP = 'docs/setup/full.md'
const INIT_RATIONALE = 'docs/maintainers/init-rationale.md'
const CHOICE_ANCHOR = '../init.md#josh-init-or-josh-start'
const INIT_REFUSAL_HEADING = "Refused inside the package's own repository"
const FORMER_TABLE_COMMANDS: ReadonlyArray<string> = [
	'lint',
	'format',
	'cspell:dot',
	'test:unit',
	'main:sync',
	'main:merge',
	'check',
]

function section_text(path: string, heading: string): string {
	const found = document_section.section(read_document(path), heading)

	expect(found, `${path} → ${heading}`).toBeDefined()

	return found?.text ?? ''
}

describe('the init-or-start choice', () => {
	it('is linked by the full setup guide', () => {
		const text = section_text(FULL_SETUP, '1. Choose `josh init` or `josh start`')

		expect(text).toContain(CHOICE_ANCHOR)
	})
})

describe('the self-sync refusal', () => {
	it('is linked from init.md', () => {
		const text = section_text(INIT, INIT_REFUSAL_HEADING)

		expect(text).toContain('./sync.md#refused-inside-the-distribution-packages-own-repository')
	})
})

describe('the josh subcommands', () => {
	it('are linked from init.md', () => {
		expect(linked_paths(INIT)).toContain(COMMANDS)
	})

	it.each(FORMER_TABLE_COMMANDS)('josh-commands.md documents josh %s', (command) => {
		expect(read_document(COMMANDS)).toContain(`### \`josh ${command}\``)
	})

	it('links the init rationale from init.md', () => {
		expect(linked_paths(INIT)).toContain(INIT_RATIONALE)
	})
})
