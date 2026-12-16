import { beforeEach, describe, expect, it, vi } from 'vitest'
import { issue_body_keys } from './issue-body-keys'
import { size_restate } from './size-restate'

// joshuafolkken/kit#5758, #7726: a record's estimate line replaces the issue's own. The write is mocked.

const { issue_edit_body } = vi.hoisted(() => ({
	issue_edit_body: vi.fn<(issue_number: string, body: string, repo?: string) => Promise<string>>(),
}))

vi.mock('#scripts/gh/git-gh-command', () => ({ git_gh_command: { issue_edit_body } }))

function size_line(files: string, lines: string): string {
	return `${issue_body_keys.prefix('size')} ${issue_body_keys.size_value(files, lines)}`
}

// Getters, not consts: each read follows the session language in force (#9800).
const SIZE = {
	get old(): string {
		return size_line('6', '110')
	},
	get new(): string {
		return size_line('8', '160')
	},
}
const OTHER_REPO = 'joshuafolkken/kit'

function body_of(line: string): string {
	return [issue_body_keys.heading('background'), line].join('\n')
}

beforeEach(() => {
	issue_edit_body.mockResolvedValue('')
})

describe('size_restate.apply — the record’s estimate replaces the issue’s', () => {
	it('writes the restated body to the named repository', async () => {
		expect(
			await size_restate.apply('7', body_of(SIZE.old), `## Plan\n${SIZE.new}`, OTHER_REPO),
		).toBe(true)
		expect(issue_edit_body).toHaveBeenCalledWith('7', body_of(SIZE.new), OTHER_REPO)
	})

	it.each([
		{ name: 'the record states no estimate', record: '## Plan' },
		{ name: 'the issue already declares it', record: SIZE.new },
	])('writes nothing when $name', async (row) => {
		expect(await size_restate.apply('7', body_of(SIZE.new), row.record)).toBe(true)
		expect(issue_edit_body).not.toHaveBeenCalled()
	})

	it('is false when the write fails', async () => {
		issue_edit_body.mockRejectedValue(new Error('gh failed'))

		expect(await size_restate.apply('7', body_of(SIZE.old), SIZE.new)).toBe(false)
	})
})
