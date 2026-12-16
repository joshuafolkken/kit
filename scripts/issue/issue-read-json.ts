import { gh_comment_input } from '#scripts/gh/gh-comment-input'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import type { IssueReadFailure } from '#scripts/gh/git-gh-issue-read'
import { git_gh_issue_rest } from '#scripts/gh/git-gh-issue-rest'
import { parse_json_object_or_undefined } from '#scripts/git/parse-json-array'
import { z } from 'zod'
import { issue_read, type IssueComment } from './issue-read'

// `josh issue:read <N> --json <fields>` — the fields a `gh issue view <N> --json <fields>` names, read
// the way `issue:read` reads (joshuafolkken/kit#9781). `direct-issue-read` refuses that `gh` call when
// it names the body or the comments, and this is the rewrite it hands back, so a run that needs the
// labels beside the body has somewhere to go.
//
// **The body and the comments keep `issue:read`'s marking**: a body from an author without write
// access carries the untrusted heading, and such a comment's text is withheld. Every other field is
// the issue's own value under `gh`'s name, through the REST read `gh issue view --json` stands for.
//
// **`number` is on every object**, for the reason `format_issue` puts it on every block: a failed read
// is left out, and an object attributed by position would then name the wrong issue.
//
// **A field the REST read does not carry is refused by name**, never left out: `gh`'s `author` or
// `closed` has no REST key, and an object silently missing `closed` reads as an open issue.

const COMMENTS_FIELD = 'comments'
const BODY_FIELD = 'body'
const record_schema = z.record(z.string(), z.unknown())

type JsonRead =
	| IssueReadFailure
	| { kind: 'unanswerable'; fields: ReadonlyArray<string> }
	| { kind: 'read'; projection: Record<string, unknown> }

interface ProjectionSource {
	json: string
	comments_json: string | undefined
	repo: string | undefined
}

function to_json_comment(comment: IssueComment): Record<string, unknown> {
	return {
		author: comment.author,
		created_at: comment.created_at,
		trust: gh_comment_input.trust_of(comment.author, comment.is_trusted),
		body: issue_read.comment_text(comment),
	}
}

async function comments_value(source: ProjectionSource): Promise<unknown> {
	const comments = await issue_read.parse_comments(source.comments_json, source.repo)

	if (comments === undefined) return issue_read.COMMENTS_UNREADABLE

	return comments.map((comment) => to_json_comment(comment))
}

async function body_value(source: ProjectionSource): Promise<string | undefined> {
	const fields = await issue_read.parse_issue_fields(source.json, source.repo)

	return fields === undefined ? undefined : issue_read.marked_body(fields)
}

async function field_value(field: string, source: ProjectionSource): Promise<unknown> {
	if (field === COMMENTS_FIELD) return await comments_value(source)
	if (field === BODY_FIELD) return await body_value(source)

	return parse_json_object_or_undefined(source.json, record_schema)?.[field]
}

async function project(
	issue_number: string,
	fields: ReadonlyArray<string>,
	source: ProjectionSource,
): Promise<Record<string, unknown>> {
	const entries = await Promise.all(
		fields.map(async (field) => [field, await field_value(field, source)] as const),
	)

	return { number: Number(issue_number), ...Object.fromEntries(entries) }
}

// The requested fields beside the ones the body's trust is judged from, without `comments`, which
// the comment listing answers.
function read_fields(fields: ReadonlyArray<string>): string {
	return [issue_read.ISSUE_FIELDS, ...fields.filter((field) => field !== COMMENTS_FIELD)].join(',')
}

async function read_comments_json(
	issue_number: string,
	fields: ReadonlyArray<string>,
	repo: string | undefined,
): Promise<string | undefined> {
	if (!fields.includes(COMMENTS_FIELD)) return undefined

	return await git_gh_command.issue_list_comments(issue_number, undefined, repo)
}

async function read_projection(
	issue_number: string,
	fields: ReadonlyArray<string>,
	repo?: string,
): Promise<JsonRead> {
	const [read, comments_json] = await Promise.all([
		git_gh_command.issue_view_json_classified(issue_number, read_fields(fields), repo),
		read_comments_json(issue_number, fields, repo),
	])

	if (read.kind !== 'read') return read

	const projection = await project(issue_number, fields, { json: read.json, comments_json, repo })
	const unanswered = fields.filter((field) => projection[field] === undefined)

	return unanswered.length > 0
		? { kind: 'unanswerable', fields: unanswered }
		: { kind: 'read', projection }
}

// The refusal for fields the REST read does not carry, naming each one.
function unanswerable_hint(fields: ReadonlyArray<string>): string {
	return `the REST read carries no --json field ${fields.join(', ')}; name the REST field (\`user\` for \`author\`)`
}

// `title,body` as typed after `--json`, or `undefined` when it names nothing.
function parse_fields(value: string): ReadonlyArray<string> | undefined {
	const fields = git_gh_issue_rest.split_fields(value)

	return fields.length === 0 ? undefined : [...new Set(fields)]
}

const issue_read_json = { parse_fields, read_projection, unanswerable_hint }

export type { JsonRead }
export { issue_read_json }
