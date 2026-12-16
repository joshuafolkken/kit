import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { run_ship_body_draft } from '#scripts/run/ship/run-ship-body-draft'
import { run_ship_preflight } from '#scripts/run/ship/run-ship-preflight'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { acceptance_map } from './acceptance-map'
import { acceptance_settle } from './acceptance-settle'

// What `acceptance:check` settles before it asks: a pending row for a criterion the draft lacks, and
// the Issue's tick for an open criterion a met row claims.

const ISSUE = '7727'
const MET = 'A met criterion'
const MOVED = 'A moved criterion'
const ADDED = 'An added criterion'
const ISSUE_BODY = ['## 受け入れ条件', `- [ ] ${MET}`, `- [ ] ${MOVED}`, `- [ ] ${ADDED}`].join(
	'\n',
)

function id(text: string): string {
	return acceptance_map.criterion_id(text)
}

const DRAFT_TEXT = [
	acceptance_map.MAP_HEADING,
	'',
	`- \`${id(MET)}\` ${MET} — 満たした: a test`,
	`- \`${id(MOVED)}\` ${MOVED} — 見送り: #9104 split off`,
	'',
].join('\n')

const DIRECTORY = await mkdtemp(path.join(tmpdir(), 'acceptance-settle-'))
const draft = path.join(DIRECTORY, 'draft.md')

beforeEach(async () => {
	await writeFile(draft, DRAFT_TEXT)
	vi.spyOn(git_gh_command, 'issue_get_body_classified').mockResolvedValue({
		kind: 'read',
		text: ISSUE_BODY,
	})
	vi.spyOn(git_gh_command, 'issue_edit_body').mockResolvedValue('')
	vi.spyOn(run_ship_body_draft, 'existing').mockResolvedValue(draft)
	vi.spyOn(run_ship_preflight, 'body_text').mockImplementation(
		async () => await readFile(draft, 'utf8'),
	)
})

afterEach(() => {
	vi.restoreAllMocks()
})

afterAll(async () => {
	await rm(DIRECTORY, { recursive: true, force: true })
})

describe('acceptance_settle.settle — a readable Issue and a draft', () => {
	it('adds a pending row for the criterion the draft has no row for', async () => {
		const settled = await acceptance_settle.settle(ISSUE)

		expect(await readFile(draft, 'utf8')).toContain(`- \`${id(ADDED)}\` ${ADDED} — 未記入`)
		expect(settled.body).toContain(id(ADDED))
	})

	it('ticks only the met criterion on the Issue, leaving the deferral and the pending one open', async () => {
		await acceptance_settle.settle(ISSUE)

		expect(git_gh_command.issue_edit_body).toHaveBeenCalledWith(
			ISSUE,
			acceptance_map.tick(ISSUE_BODY, [id(MET)]),
		)
	})

	it('names what it settled', async () => {
		const { lines } = await acceptance_settle.settle(ISSUE)

		expect(lines.join('\n')).toContain(draft)
		expect(lines.join('\n')).toContain(id(MET))
	})
})

describe('acceptance_settle.settle — nothing to settle from', () => {
	it('writes nothing when the Issue cannot be read', async () => {
		vi.mocked(git_gh_command.issue_get_body_classified).mockResolvedValue({
			kind: 'unreadable',
			reason: 'unreachable',
			status: undefined,
		})

		const settled = await acceptance_settle.settle(ISSUE)

		expect(settled).toEqual({ body: DRAFT_TEXT, lines: [] })
		expect(git_gh_command.issue_edit_body).not.toHaveBeenCalled()
		expect(await readFile(draft, 'utf8')).toBe(DRAFT_TEXT)
	})

	it('adds no row with no draft, yet still ticks from the open PR body', async () => {
		vi.mocked(run_ship_body_draft.existing).mockResolvedValue(undefined)
		vi.mocked(run_ship_preflight.body_text).mockResolvedValue(DRAFT_TEXT)

		await acceptance_settle.settle(ISSUE)

		expect(await readFile(draft, 'utf8')).toBe(DRAFT_TEXT)
		expect(git_gh_command.issue_edit_body).toHaveBeenCalledOnce()
	})

	it('edits nothing with no body to read', async () => {
		vi.mocked(run_ship_body_draft.existing).mockResolvedValue(undefined)
		vi.mocked(run_ship_preflight.body_text).mockResolvedValue(undefined)

		await expect(acceptance_settle.settle(ISSUE)).resolves.toEqual({ body: undefined, lines: [] })
		expect(git_gh_command.issue_edit_body).not.toHaveBeenCalled()
	})
})
