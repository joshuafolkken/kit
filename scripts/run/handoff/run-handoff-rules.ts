import { document_section_cli } from '#scripts/document/document-section-cli'
import type { WorkflowHandoff } from './run-handoff-args'
import { run_handoff_template } from './run-handoff-template'

// The rules an investigated `kickoff new` child files and plans by, carried in its prompt so it reads
// no document before filing (joshuafolkken/kit#9616). Each is a section of the document that holds it,
// read at launch, so the child is handed whatever the document says now — never a copy of it.

type SectionReader = (file: string, heading: string) => string | undefined

interface Source {
	file: string
	heading: string
}

const KICKOFF_FILE = '.claude/skills/workflow-commands/kickoff.md'
const TEMPLATE_FILE = 'prompts/collaboration-workflow/issue-template.md'
const SOURCES: ReadonlyArray<Source> = [
	{ file: KICKOFF_FILE, heading: '`kickoff new`' },
	{ file: KICKOFF_FILE, heading: 'Words typed after `new`' },
	{ file: TEMPLATE_FILE, heading: 'Step 1: Issue 作成テンプレ' },
]
// The template's own section runs on through its `###` notes, which an investigated brief has already
// applied; the child is handed the template up to the first of them.
const NOTE_HEADING = /^###\s/u
const HEADER =
	'The rules and the Issue template this run files by are below, read from their documents at this launch: do not read the workflow skill, `kickoff.md` or `issue-template.md`; a section or document a rule below points to and does not carry (a split, `split-assessment.md`) is read only when that rule applies.'

function lead_of(text: string): string {
	const lines = text.split('\n')
	const end = lines.findIndex((line) => NOTE_HEADING.test(line))

	return (end === -1 ? lines : lines.slice(0, end)).join('\n').trim()
}

function block_of(source: Source, read: SectionReader): string | undefined {
	const text = read(source.file, source.heading)

	return text === undefined
		? undefined
		: `--- ${source.file} → "${source.heading}" ---\n${lead_of(text)}`
}

function read_section(file: string, heading: string): string | undefined {
	return document_section_cli.section_text(file, heading)
}

// Every section or none: a child handed part of its rules would take the rest as absent, so a section
// that no longer resolves leaves the child to read the documents as before.
function embedded(
	handoff: WorkflowHandoff,
	brief: string,
	read: SectionReader = read_section,
): string | undefined {
	const is_embeddable =
		run_handoff_template.is_kickoff_new(handoff.line) && run_handoff_template.is_investigated(brief)

	if (!is_embeddable) return undefined

	const blocks = SOURCES.map((source) => block_of(source, read))

	if (blocks.includes(undefined)) return undefined

	return [HEADER, ...blocks].join('\n\n')
}

const run_handoff_rules = { HEADER, SOURCES, embedded }

export type { SectionReader }
export { run_handoff_rules }
