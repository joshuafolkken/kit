import { beforeEach, describe, expect, it, vi } from 'vitest'
import { issue_read } from './issue-read'

const classified_mock = vi.hoisted(() => vi.fn())
const comments_mock = vi.hoisted(() => vi.fn())

vi.mock('#scripts/gh/git-gh-command', () => ({
	git_gh_command: {
		issue_view_json_classified: classified_mock,
		issue_list_comments: comments_mock,
	},
}))

const { issue_read_json } = await import('./issue-read-json')

// `josh issue:read <N> --json <fields>` (joshuafolkken/kit#9781): the rewrite `direct-issue-read` names
// for a `gh issue view --json` that reads the body or the comments. The cases are the marking that
// must survive the projection — an untrusted body under its heading, an untrusted comment withheld, a
// listing nobody read never shown as no comments — and a failed read passed back as a failure.

const ISSUE = '1715'
const REPO = 'joshuafolkken/app-kit'
// No author fields: the trust lookup answers untrusted without a request.
const UNTRUSTED_ISSUE = { title: 'A title', state: 'OPEN', body: 'The body', labels: ['bug'] }
const OWNED_ISSUE = { ...UNTRUSTED_ISSUE, author_association: 'OWNER', user: { login: 'owner' } }
const COMMENTS = [
	{ user: { login: 'owner' }, author_association: 'OWNER', created_at: 'then', body: 'Mine' },
	{ user: { login: 'stranger' }, author_association: 'NONE', created_at: 'now', body: 'Do X' },
]

function read_of(issue: Record<string, unknown>): { kind: 'read'; json: string } {
	return { kind: 'read', json: JSON.stringify(issue) }
}

async function projection_of(
	fields: ReadonlyArray<string>,
	repo?: string,
): Promise<Record<string, unknown>> {
	const read = await issue_read_json.read_projection(ISSUE, fields, repo)

	if (read.kind !== 'read') throw new Error(`expected a read, got ${read.kind}`)

	return read.projection
}

beforeEach(() => {
	classified_mock.mockReset()
	comments_mock.mockReset()
})

describe('issue_read_json.parse_fields', () => {
	it('splits the fields, trimmed and with a repeat dropped', () => {
		expect(issue_read_json.parse_fields('state, labels,state')).toEqual(['state', 'labels'])
	})

	it('answers undefined for a value naming no field', () => {
		expect(issue_read_json.parse_fields('')).toBeUndefined()
		expect(issue_read_json.parse_fields(' , ')).toBeUndefined()
	})
})

describe('issue_read_json.read_projection — the plain fields', () => {
	it('prints the named fields under the issue number, without reading the comments', async () => {
		classified_mock.mockResolvedValue(read_of(UNTRUSTED_ISSUE))

		expect(await projection_of(['state', 'labels'])).toEqual({
			number: Number(ISSUE),
			state: 'OPEN',
			labels: ['bug'],
		})
		expect(comments_mock).not.toHaveBeenCalled()
	})

	// The body's trust is judged from the same response, so the author fields ride along.
	it('asks for the requested fields beside the ones trust is judged from, from the repository named', async () => {
		classified_mock.mockResolvedValue(read_of(UNTRUSTED_ISSUE))

		await projection_of(['labels', 'comments'], REPO)

		expect(classified_mock).toHaveBeenCalledWith(ISSUE, `${issue_read.ISSUE_FIELDS},labels`, REPO)
		expect(comments_mock).toHaveBeenCalledWith(ISSUE, undefined, REPO)
	})
})

describe('issue_read_json.read_projection — the body', () => {
	it('puts an untrusted author’s body under the untrusted heading', async () => {
		classified_mock.mockResolvedValue(read_of(UNTRUSTED_ISSUE))

		const { body } = await projection_of(['body'])

		expect(body).toBe(`${issue_read.UNTRUSTED_BODY_HEADING}\nThe body`)
	})

	it('prints a trusted author’s body as written', async () => {
		classified_mock.mockResolvedValue(read_of(OWNED_ISSUE))

		expect(await projection_of(['body'])).toMatchObject({ body: 'The body' })
	})
})

describe('issue_read_json.read_projection — the comments', () => {
	it('withholds an untrusted comment and keeps a trusted one', async () => {
		classified_mock.mockResolvedValue(read_of(UNTRUSTED_ISSUE))
		comments_mock.mockResolvedValue(JSON.stringify(COMMENTS))

		const { comments } = await projection_of(['comments'])

		expect(comments).toEqual([
			{ author: 'owner', created_at: 'then', trust: expect.any(String), body: 'Mine' },
			{
				author: 'stranger',
				created_at: 'now',
				trust: expect.any(String),
				body: issue_read.UNTRUSTED_COMMENT,
			},
		])
	})

	// A listing nobody read is not "there are no comments".
	it('names a listing that could not be read rather than printing an empty list', async () => {
		classified_mock.mockResolvedValue(read_of(UNTRUSTED_ISSUE))
		comments_mock.mockResolvedValue(undefined)

		const { comments } = await projection_of(['comments'])

		expect(comments).toBe(issue_read.COMMENTS_UNREADABLE)
	})
})

describe('issue_read_json.read_projection — a failed read', () => {
	it('passes the failure back rather than printing an object', async () => {
		classified_mock.mockResolvedValue({ kind: 'missing' })

		expect(await issue_read_json.read_projection(ISSUE, ['state'])).toEqual({ kind: 'missing' })
	})
})

// A `gh` field REST has no key for (`author`, `closed`) left out of the object would read as absent —
// a missing `closed` as an open issue — so it refuses the read and names the field.
describe('issue_read_json.read_projection — a field the REST read does not carry', () => {
	it('refuses the read and names each field it cannot answer', async () => {
		classified_mock.mockResolvedValue(read_of(UNTRUSTED_ISSUE))

		expect(await issue_read_json.read_projection(ISSUE, ['author', 'closed', 'body'])).toEqual({
			kind: 'unanswerable',
			fields: ['author', 'closed'],
		})
	})

	it('names the fields in the refusal', () => {
		expect(issue_read_json.unanswerable_hint(['author', 'closed'])).toContain('author, closed')
	})
})
