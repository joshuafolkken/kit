import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { acceptance_map } from '#scripts/review/acceptance-map'
import { live_evidence } from '#scripts/review/live-evidence'
import { removed_tests } from '#scripts/review/removed-tests'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShipArguments } from './run-ship-steps'

const make_directory = temporary_directory('suite')

const directories_mock = vi.hoisted(() => vi.fn<() => Promise<Array<string>>>())

vi.mock('#scripts/git/git-command', () => ({
	git_command: { git_directories: directories_mock },
}))

const { run_ship_body_draft } = await import('./run-ship-body-draft')

// joshuafolkken/kit#4168: the acceptance rows a ship refused on land in a file the ship reads when
// `--body-file` is omitted, so the run fills them in before the ship rather than after its stop.

const ISSUE = '4168'
const ROWS = '## 受け入れ条件の対応\n\n- `ac-12345678` the criterion — 未記入'
const FILLED = '## 受け入れ条件の対応\n\n- `ac-12345678` the criterion — 満たした: test\n'
const TEMPORARY = make_directory('josh-ship-body-draft-')
const OWN_BODY = path.join(TEMPORARY, 'own-body.md')
const GIT_DIRECTORY = path.join(TEMPORARY, 'git')
const BODY_FLAG = '--body-file'
const NOTE_HEADING = '## wip verdict'
const NOTE_LINE = 'wip verdict: reused tree aaaaaaaaaaaa (gate + review rounds)'
const PENDING = `josh-ship-note-${ISSUE}.md`
const RUNTIME_PATH = 'scripts/run/ship/run-ship-body-draft.ts'
const ARGS: ShipArguments = {
	title: 'Satisfy the preconditions #4168',
	number: ISSUE,
	notify: [],
	body: [],
	body_path: undefined,
	cites: [],
	is_review: false,
	is_detach: false,
	unpinned_ok: [],
}

mkdirSync(GIT_DIRECTORY)

beforeEach(() => {
	rmSync(path.join(GIT_DIRECTORY, `josh-ship-body-${ISSUE}.md`), { force: true })
	rmSync(path.join(GIT_DIRECTORY, PENDING), { force: true })
	directories_mock.mockReset().mockResolvedValue([GIT_DIRECTORY, TEMPORARY])
})

describe('run_ship_body_draft.prepare — the draft in the work tree git directory', () => {
	it('writes the rows and an evidence heading under the work tree git directory', async () => {
		const draft = await run_ship_body_draft.prepare(ISSUE, ROWS)
		const text = readFileSync(draft, 'utf8')

		expect(path.dirname(draft)).toBe(GIT_DIRECTORY)
		expect(text.startsWith(`${ROWS}\n\n`)).toBe(true)
		expect(text.endsWith(`\n\n${live_evidence.EVIDENCE_HEADING}\n`)).toBe(true)
	})

	it('keeps a draft the run already filled in', async () => {
		const draft = await run_ship_body_draft.path_of(ISSUE)

		writeFileSync(draft, FILLED)

		expect(await run_ship_body_draft.prepare(ISSUE, ROWS)).toBe(draft)
		expect(readFileSync(draft, 'utf8')).toBe(FILLED)
	})

	it('refuses when git names no directory', async () => {
		directories_mock.mockResolvedValue([])

		await expect(run_ship_body_draft.prepare(ISSUE, ROWS)).rejects.toThrow('no git directory')
	})
})

// joshuafolkken/kit#4478: lanes met each format only at the refusal and shipped into it twice.
describe('run_ship_body_draft.prepare — the formats the preflight asks for', () => {
	it.each([
		['the acceptance rows', acceptance_map.ROW_FORMAT],
		['the live evidence', live_evidence.EVIDENCE_FORMAT],
		['the removed tests', removed_tests.ROW_FORMAT],
	])('names the format of %s in a comment', async (_label, format) => {
		const text = readFileSync(await run_ship_body_draft.prepare(ISSUE, ROWS), 'utf8')
		const lines = text.split('\n')

		expect(lines.some((line) => line.startsWith('<!--') && line.includes(format))).toBe(true)
	})

	it('meets no acceptance row and no live evidence by its comments alone', async () => {
		const text = readFileSync(await run_ship_body_draft.prepare(ISSUE, ROWS), 'utf8')
		const output_only = `${text}\n\`\`\`text\nok\n\`\`\`\n`

		expect(acceptance_map.rows_of(text).met.size).toBe(0)
		expect(live_evidence.verdict_for([RUNTIME_PATH], output_only)).toBe('required')
	})
})

describe('run_ship_body_draft.remove — the draft goes once the pull request merged', () => {
	it('removes the draft so a reopened issue never ships the old body', async () => {
		await run_ship_body_draft.prepare(ISSUE, ROWS)
		await run_ship_body_draft.remove(ISSUE)

		expect(await run_ship_body_draft.existing(ISSUE)).toBeUndefined()
	})

	it('succeeds when no draft exists', async () => {
		await expect(run_ship_body_draft.remove(ISSUE)).resolves.toBeUndefined()
	})

	it('removes a note still waiting for a draft, so a reopened issue never ships it', async () => {
		await run_ship_body_draft.note(ISSUE, 'wip verdict: old')
		await run_ship_body_draft.remove(ISSUE)

		expect(existsSync(path.join(GIT_DIRECTORY, PENDING))).toBe(false)
	})
})

describe('run_ship_body_draft.note — what a lane did not check again (joshuafolkken/kit#9302)', () => {
	const LINE = NOTE_LINE

	it('puts the line above the evidence heading', async () => {
		const draft = await run_ship_body_draft.prepare(ISSUE, ROWS)

		await expect(run_ship_body_draft.note(ISSUE, LINE)).resolves.toBe(true)

		const text = readFileSync(draft, 'utf8')

		expect(text.indexOf(LINE)).toBeLessThan(text.lastIndexOf(live_evidence.EVIDENCE_HEADING))
		expect(text.endsWith(`\n\n${live_evidence.EVIDENCE_HEADING}\n`)).toBe(true)
	})

	it('replaces the line on a second call', async () => {
		const draft = await run_ship_body_draft.prepare(ISSUE, ROWS)

		const first = 'wip verdict: first'

		await run_ship_body_draft.note(ISSUE, first)
		await run_ship_body_draft.note(ISSUE, LINE)

		const text = readFileSync(draft, 'utf8')

		expect(text).not.toContain(first)
		expect(text.split(NOTE_HEADING)).toHaveLength(2)
	})

	it('keeps the line for the draft prepare writes', async () => {
		await expect(run_ship_body_draft.note(ISSUE, LINE)).resolves.toBe(false)

		const draft = await run_ship_body_draft.prepare(ISSUE, ROWS)
		const text = readFileSync(draft, 'utf8')

		expect(text.indexOf(LINE)).toBeGreaterThan(-1)
		expect(text.indexOf(LINE)).toBeLessThan(text.lastIndexOf(live_evidence.EVIDENCE_HEADING))
		expect(existsSync(path.join(GIT_DIRECTORY, PENDING))).toBe(false)
	})
})

describe('run_ship_body_draft.note — only a real heading places the section (joshuafolkken/kit#9446)', () => {
	const LINE = NOTE_LINE

	it('ignores a quoted evidence heading inside a criterion row, and adds one section on two calls', async () => {
		const row = `${ROWS}\n- \`ac-87654321\` a row naming \`${live_evidence.EVIDENCE_HEADING}\` in text — 未記入`
		const draft = await run_ship_body_draft.prepare(ISSUE, row)

		await run_ship_body_draft.note(ISSUE, LINE)
		await run_ship_body_draft.note(ISSUE, LINE)

		const text = readFileSync(draft, 'utf8')

		expect(text).toContain(`${row}\n\n`)
		expect(text.split(NOTE_HEADING)).toHaveLength(2)
		expect(text.indexOf(LINE)).toBeGreaterThan(text.indexOf(row) + row.length)
		expect(text.endsWith(`\n\n${live_evidence.EVIDENCE_HEADING}\n`)).toBe(true)
	})

	it('ignores a heading inside a code block', async () => {
		const fenced = `${ROWS}\n\n\`\`\`\n${live_evidence.EVIDENCE_HEADING}\n\`\`\``
		const draft = await run_ship_body_draft.prepare(ISSUE, fenced)

		await run_ship_body_draft.note(ISSUE, LINE)

		const text = readFileSync(draft, 'utf8')

		expect(text).toContain(`${fenced}\n\n`)
		expect(text.indexOf(LINE)).toBeGreaterThan(text.indexOf('```\n\n'))
	})
})

describe('run_ship_body_draft.note — an old section ends at the next heading (joshuafolkken/kit#9446)', () => {
	const OLDER = 'an older line'

	async function noted_over(old_text: string): Promise<string> {
		const draft = await run_ship_body_draft.prepare(ISSUE, ROWS)

		writeFileSync(draft, `${ROWS}\n\n${NOTE_HEADING}\n\n${OLDER}\n${old_text}`)
		await run_ship_body_draft.note(ISSUE, NOTE_LINE)

		return readFileSync(draft, 'utf8')
	}

	it('keeps the text of a heading that follows the old section', async () => {
		const kept = '## Notes\n\nkept text\n'
		const text = await noted_over(`\n${kept}`)

		expect(text).not.toContain(OLDER)
		expect(text).toContain(kept)
		expect(text.split(NOTE_HEADING)).toHaveLength(2)
		expect(text).toContain(NOTE_LINE)
	})

	it('replaces an old section that ends the text', async () => {
		const text = await noted_over('')

		expect(text).not.toContain(OLDER)
		expect(text.split(NOTE_HEADING)).toHaveLength(2)
	})

	it('keeps the text of a level-1 heading that follows the old section', async () => {
		const kept = '# Top\n\nkept top\n'
		const text = await noted_over(`\n${kept}`)

		expect(text).not.toContain(OLDER)
		expect(text).toContain(kept)
	})
})

describe('run_ship_body_draft.note — a lone inline fence hides nothing (joshuafolkken/kit#9446)', () => {
	it('places the line before the real evidence heading', async () => {
		const row = `${ROWS}\n- \`ac-87654321\` a row with a lone \`\`\` fence — 未記入`
		const draft = await run_ship_body_draft.prepare(ISSUE, row)

		await run_ship_body_draft.note(ISSUE, NOTE_LINE)

		const text = readFileSync(draft, 'utf8')

		expect(text.indexOf(NOTE_LINE)).toBeLessThan(text.lastIndexOf(live_evidence.EVIDENCE_HEADING))
		expect(text.indexOf(NOTE_LINE)).toBeGreaterThan(text.indexOf(row))
	})
})

describe('run_ship_body_draft.with_draft — the body josh ship delivers', () => {
	it('hands the draft as --body-file when it was omitted', async () => {
		const draft = await run_ship_body_draft.prepare(ISSUE, ROWS)

		expect(await run_ship_body_draft.with_draft(ARGS)).toStrictEqual({
			...ARGS,
			body: [BODY_FLAG, draft],
			body_path: draft,
		})
	})

	it('keeps an explicit --body-file over the draft', async () => {
		await run_ship_body_draft.prepare(ISSUE, ROWS)
		const own = { ...ARGS, body: [BODY_FLAG, OWN_BODY], body_path: OWN_BODY }

		expect(await run_ship_body_draft.with_draft(own)).toBe(own)
	})

	it('leaves the arguments alone when no draft exists', async () => {
		expect(await run_ship_body_draft.existing(ISSUE)).toBeUndefined()
		expect(await run_ship_body_draft.with_draft(ARGS)).toBe(ARGS)
	})
})
