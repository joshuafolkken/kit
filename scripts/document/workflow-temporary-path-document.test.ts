import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// joshuafolkken/kit#6114: every workflow-commands procedure that has a session write a body, brief,
// rationale or memo names `.josh/tmp/` as its path, so nothing lands in an untracked `scratchpad/`.
// The rule itself lives in `shell-body.md`; SKILL.md points at it once.
const DIRECTORY = '.claude/skills/workflow-commands'
const SKILL = path.join(DIRECTORY, 'SKILL.md')
const OPTIONAL_MARKUP = /[[\]]/gu
const TEMP_PREFIX = '.josh/tmp/'
// joshuafolkken/kit#9166, #9168: the path `run:handoff brief-path` or `scratch:path <name>` prints,
// fresh under `.josh/tmp/` (`scratch-path.test.ts`); a procedure naming it names where it comes from.
const PRINTED_PATH = '<path>'
const PRINTED_PATH_SOURCES = ['brief-path`', 'scratch:path']
// A fixed working-file name every session of the checkout would share: `.josh/tmp/` then a literal
// name ending in `.md`, no `<placeholder>` in it (joshuafolkken/kit#9168).
const TEMP_RUN = /\.josh\/tmp\/[\w./-]+/gu
const MARKDOWN_END = /\.md\.*$/u
const PROSE_DIRECTORIES = [DIRECTORY, 'docs', 'prompts/collaboration-workflow']
// `docs/josh-commands-*.md` and the catalog are generated from `scripts/josh/josh-commands-*.ts`.
const GENERATED_DOCUMENT = /^docs\/josh-command/u
const BODY_NAME = '.josh/tmp/body.md'
// Sentences another document test still quotes whole; each goes when its pinning test is reworded.
const PINNED: ReadonlyArray<[string, string]> = [
	// `requested-filing-document.test.ts` → NEW_FILING and the split child line.
	[path.join(DIRECTORY, 'kickoff.md'), BODY_NAME],
	[path.join(DIRECTORY, 'halfrun.md'), BODY_NAME],
	[path.join(DIRECTORY, 'fullrun-steps.md'), BODY_NAME],
	// `contradictory-instructions-document-rule.test.ts` → PLAN_COMMENT.
	['prompts/collaboration-workflow/plan-comment.md', '.josh/tmp/plan.md'],
]

function is_pinned(file: string, name: string): boolean {
	return PINNED.some(([pinned_file, pinned_name]) => pinned_file === file && pinned_name === name)
}

function is_session_path(value: string): boolean {
	return value.startsWith(TEMP_PREFIX) || value === PRINTED_PATH
}

function markdown_files(directory: string): Array<string> {
	return readdirSync(directory, { recursive: true, encoding: 'utf8' })
		.filter((name) => name.endsWith('.md'))
		.map((name) => path.join(directory, name))
}

function fixed_names_in(text: string): Array<string> {
	return [...text.matchAll(TEMP_RUN)]
		.map((match) => match[0])
		.filter((run) => MARKDOWN_END.test(run))
}

function fixed_names(): Array<[string, string]> {
	return PROSE_DIRECTORIES.flatMap((directory) => markdown_files(directory))
		.filter((file) => !GENERATED_DOCUMENT.test(file))
		.flatMap((file) =>
			fixed_names_in(readFileSync(file, 'utf8')).map((name): [string, string] => [file, name]),
		)
		.filter(([file, name]) => !is_pinned(file, name))
}

function is_file_flag(token: string): boolean {
	return token.startsWith('--') && token.endsWith('-file')
}

// Commands live in code spans, so the text between backticks is read and prose is not — a fence's
// three backticks flip the parity once, like one. A flag that opens its span is an option named
// bare (a table cell); anywhere else it is a command, and the token after it is its argument — a
// flag that ends its span reads as an empty argument, so it fails (joshuafolkken/kit#6125).
function code_spans(text: string): Array<string> {
	return text.split('`').filter((_segment, index) => index % 2 === 1)
}

function span_file_arguments(span: string): Array<string> {
	const tokens = span
		.replaceAll(OPTIONAL_MARKUP, '')
		.split(/[\s=]+/u)
		.filter((token) => token !== '')

	return tokens
		.map((token, index) => ({ token, value: tokens[index + 1] ?? '' }))
		.filter((pair, index) => index > 0 && is_file_flag(pair.token))
		.map((pair) => pair.value)
}

function file_arguments(): Array<[string, string]> {
	const names = readdirSync(DIRECTORY).filter((name) => name.endsWith('.md'))

	return names.flatMap((name) =>
		code_spans(readFileSync(path.join(DIRECTORY, name), 'utf8'))
			.flatMap((span) => span_file_arguments(span))
			.map((value): [string, string] => [name, value]),
	)
}

function printed_path_files(): Array<string> {
	const names = file_arguments()
		.filter(([, value]) => value === PRINTED_PATH)
		.map(([name]) => name)

	return [...new Set(names)]
}

describe('workflow-commands name .josh/tmp/ for the files they have a session write', () => {
	it('finds the file arguments it checks', () => {
		expect(file_arguments().length).toBeGreaterThan(0)
	})

	it.each(file_arguments())('%s passes "%s" under .josh/tmp/', (_name, value) => {
		expect(is_session_path(value)).toBe(true)
	})

	it.each(printed_path_files())('%s names where its "<path>" comes from', (name) => {
		const text = readFileSync(path.join(DIRECTORY, name), 'utf8')

		expect(PRINTED_PATH_SOURCES.some((source) => text.includes(source))).toBe(true)
	})

	it('reads a glued --x-file=<path> and a flag that ends its span', () => {
		expect(span_file_arguments('pnpm josh notify --body-file=.josh/tmp/a.md')).toStrictEqual([
			'.josh/tmp/a.md',
		])
		expect(span_file_arguments('gh issue edit <N> --body-file')).toStrictEqual([''])
		expect(span_file_arguments('--notify-message-file')).toStrictEqual([])
	})

	it('SKILL.md points at shell-body.md as the single source', () => {
		expect(readFileSync(SKILL, 'utf8')).toContain(
			'Write it under `.josh/tmp/` | `prompts/collaboration-workflow/shell-body.md` → "安全な書き方"',
		)
	})
})

describe('procedures, docs and prompts name no working file every session would share', () => {
	it('leaves no fixed .josh/tmp/<name>.md that two sessions of a checkout would share', () => {
		expect(fixed_names()).toStrictEqual([])
	})

	it('reads a fixed name and passes a placeholder or a printed path', () => {
		expect(fixed_names_in('see .josh/tmp/body.md. and .josh/tmp/split/x.md')).toStrictEqual([
			'.josh/tmp/body.md.',
			'.josh/tmp/split/x.md',
		])
		expect(fixed_names_in('.josh/tmp/<dir>/a.md, <path>, .josh/tmp/scratch/a.mjs')).toStrictEqual(
			[],
		)
	})
})
