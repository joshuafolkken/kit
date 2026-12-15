import { git_gh_api_path } from '#scripts/gh/git-gh-api-path'
import { git_gh_etag_read } from '#scripts/gh/git-gh-etag-read'
import { parse_json } from '#scripts/git/parse-json-array'
import { z } from 'zod'
import { issue_release_gate } from './issue-release-gate'
import type { PullRead } from './issue-sample-gate'

// The reads `issue_release_gate` waits on, made ahead where bodies first arrive, beside the sample
// gate's prime: the cited pull request's merge commit, the latest published GitHub Release's tag — read
// once per prime — and one compare of that commit against the tag. A tag alone is not a release:
// `publish.yml` publishes the Release after `auto-tag.yml` pushes the tag.

const release_schema = z.looseObject({ tag_name: z.string() })
const compare_schema = z.looseObject({ status: z.string() })
// The compare statuses where the tag's history holds the merge commit.
const CONTAINED: ReadonlySet<string> = new Set(['ahead', 'identical'])

type ReadPull = (pr: number) => Promise<PullRead>

interface ReleasePorts {
	latest_tag: () => Promise<string>
	contains: (tag: string, sha: string) => Promise<boolean>
}

async function read_latest_tag(): Promise<string> {
	const raw = await git_gh_etag_read.read(git_gh_api_path.latest_release_api_path())
	const release = parse_json.parse_json_object_or_undefined(raw, release_schema)

	if (release === undefined) throw new Error('gh api answered something other than a release')

	return release.tag_name
}

async function read_contains(tag: string, sha: string): Promise<boolean> {
	const raw = await git_gh_etag_read.read(git_gh_api_path.compare_api_path(sha, tag))
	const compare = parse_json.parse_json_object_or_undefined(raw, compare_schema)

	if (compare === undefined) throw new Error('gh api answered something other than a comparison')

	return CONTAINED.has(compare.status)
}

const DEFAULT_PORTS: ReleasePorts = { latest_tag: read_latest_tag, contains: read_contains }

// An unmerged pull request is in no release. A merged one read without its merge commit — the issue
// endpoint fallback for one too large to serve — stays unread.
async function released(
	pr: number,
	tag: string,
	read_pull: ReadPull,
	ports: ReleasePorts,
): Promise<boolean | undefined> {
	const { merged_at, merge_commit_sha } = await read_pull(pr)

	if (merged_at === undefined) return false
	if (merge_commit_sha === undefined) return undefined

	return await ports.contains(tag, merge_commit_sha)
}

// A repository with no published release, or a failed read, leaves every condition unread.
async function latest_tag_of(ports: ReleasePorts): Promise<string | undefined> {
	try {
		return await ports.latest_tag()
	} catch {
		return undefined
	}
}

// A failed read stays unread, so the next prime asks again.
async function remember(pr: number, read: () => Promise<boolean | undefined>): Promise<void> {
	try {
		issue_release_gate.record(pr, await read())
	} catch {
		issue_release_gate.record(pr, undefined)
	}
}

// Reads ahead what the bodies' release conditions need. Nothing is read for bodies that declare none.
async function prime(
	bodies: ReadonlyArray<string | undefined>,
	read_pull: ReadPull,
	ports: ReleasePorts = DEFAULT_PORTS,
): Promise<void> {
	const unread = issue_release_gate.unread_of(bodies)

	if (unread.length === 0) return

	const tag = await latest_tag_of(ports)

	await Promise.all(
		unread.map(async (pr) => {
			await remember(pr, async () =>
				tag === undefined ? undefined : await released(pr, tag, read_pull, ports),
			)
		}),
	)
}

const issue_release_prime = { prime }

export type { ReleasePorts }
export { issue_release_prime }
