import { json_value } from '#scripts/lib/json-value'
import { z } from 'zod'
import { git_gh_api_path } from './git-gh-api-path'
import { git_gh_issue_graphql } from './git-gh-issue-graphql'
import { git_gh_transport } from './git-gh-transport'

// **An Issue body's earlier revisions**, read from its edit history (`userContentEdits`, the
// filing's own revision included). `auto-ok:judge` reads them for the provenance of a
// `run:manual`, which the body's current text no longer carries once its section is removed
// (joshuafolkken/kit#9997). A deleted revision answers a `null` diff and drops out; only the first
// page is read, so a longer history reads as fewer revisions.

const EDITS_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
	repository(owner: $owner, name: $name) {
		issue(number: $number) {
			userContentEdits(first: ${String(git_gh_api_path.FULL_PAGE_SIZE)}) { nodes { diff } }
		}
	}
}`

const edit_schema = z.object({ diff: z.string().nullable() })
const edits_schema = z.object({ nodes: z.array(edit_schema) })
const issue_schema = z.looseObject({ userContentEdits: edits_schema })

const response_schema = z.looseObject({
	data: z.looseObject({ repository: z.looseObject({ issue: issue_schema }) }),
})

/** The body's recorded revisions, or `undefined` when the history cannot be read. */
async function body_revisions(issue_number: string): Promise<ReadonlyArray<string> | undefined> {
	const repository = git_gh_issue_graphql.repository_variables_of()
	if (repository === undefined) return undefined

	const variables = { ...repository, number: Number(issue_number) }
	const json = await git_gh_transport.query({ query: EDITS_QUERY, variables })
	const parsed = json === undefined ? undefined : json_value.parse_with(json, response_schema)
	const nodes = parsed?.data.repository.issue.userContentEdits.nodes

	return nodes?.flatMap((edit) => (edit.diff === null ? [] : [edit.diff]))
}

const git_gh_issue_edits = { body_revisions }

export { git_gh_issue_edits }
