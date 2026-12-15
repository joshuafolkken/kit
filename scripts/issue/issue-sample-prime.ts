import { git_gh_api_path } from '#scripts/gh/git-gh-api-path'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { git_gh_issue_rest } from '#scripts/gh/git-gh-issue-rest'
import { read_pull_by_etag } from '#scripts/gh/git-gh-pr-read'
import { git_gh_pr_too_large } from '#scripts/gh/git-gh-pr-too-large'
import { git_closes_keyword } from '#scripts/git/git-closes-keyword'
import { lane_ledger, type LedgerEntry, type MergeEntry } from '#scripts/lane/lane-ledger'
import { issue_closing_pr } from './issue-closing-pr'
import { issue_observation_prime } from './issue-observation-prime'
import { issue_release_prime } from './issue-release-prime'
import {
	issue_sample_gate,
	type Condition,
	type MergeSample,
	type MergesSince,
	type PullRead,
} from './issue-sample-gate'

// The reads `issue_sample_gate` waits on, made ahead where bodies first arrive (joshuafolkken/kit#4414):
// when the cited pull request merged, and the merges the lane ledger recorded. Kept apart from the
// gate so that only the primers reach the ledger's reader (joshuafolkken/kit#5220).

// The fields `read_source` takes from a pull request, whichever endpoint served them. The issue
// endpoint carries no merge commit.
interface PullFields {
	body?: string | null | undefined
	merged_at?: string | null | undefined
	merge_commit_sha?: string | null | undefined
}

// `closing` reads the pull request that closes an issue; one not merged yet reads as unmerged.
interface PrimePorts {
	pull: (pr: number) => Promise<PullRead>
	closing: (issue: number) => Promise<PullRead>
	ledger_path: () => Promise<string | undefined>
}

// joshuafolkken/kit#5241: GitHub refuses the single pull request read of a large one with 422 `too many
// files changed`, and a closing number carries no branch to read the listing row by. The issue
// endpoint serves the same pull request's body and merge time.
async function read_as_issue(pr: number): Promise<PullFields> {
	const json = await git_gh_exec.exec_gh_api({ path: git_gh_api_path.issue_api_path(String(pr)) })
	const issue = git_gh_issue_rest.parse_rest_issue(json)

	return { body: issue.body, merged_at: issue.pull_request?.merged_at }
}

async function read_fields(pr: number): Promise<PullFields> {
	try {
		return await read_pull_by_etag(pr)
	} catch (error) {
		if (!git_gh_pr_too_large.is_too_many_files(error)) throw error

		return await read_as_issue(pr)
	}
}

// The merge commit as a field only where the read carries one, so a read without it stays as before.
function sha_field({ merge_commit_sha }: PullFields): Pick<PullRead, 'merge_commit_sha'> {
	return typeof merge_commit_sha === 'string' ? { merge_commit_sha } : {}
}

async function read_source(pr: number): Promise<PullRead> {
	const pull = await read_fields(pr)
	const closes = git_closes_keyword.parse_closes_issue_number(pull.body ?? undefined)

	return {
		merged_at: pull.merged_at ?? undefined,
		closes: closes === undefined ? undefined : Number(closes),
		...sha_field(pull),
	}
}

// The merged pull request closing the issue; `closes` is the issue itself, whichever pull request it is.
async function read_closing_source(issue: number): Promise<PullRead> {
	const pr = await issue_closing_pr.read_closing_number(issue)

	if (pr === undefined) return { merged_at: undefined, closes: issue }

	const { merged_at } = await read_source(pr)

	return { merged_at, closes: issue }
}

const DEFAULT_PORTS: PrimePorts = {
	pull: read_source,
	closing: read_closing_source,
	ledger_path: lane_ledger.target,
}

function is_merge(entry: LedgerEntry): entry is MergeEntry {
	return entry.kind === lane_ledger.KIND.MERGE
}

// joshuafolkken/kit#8133: one store for the process, so a later prime keeps the windows read.
const merge_windows = lane_ledger.window_store({ is_kept: is_merge })

// joshuafolkken/kit#8057: the ledger's merges at or after `since_ms`, read on each judgement so a merge
// recorded since the prime counts; the whole ledger is never read. The board judges each waiting issue
// on every redraw while a run appends to the ledger every few seconds, so only the appended bytes are
// parsed again (joshuafolkken/kit#8133). An absent or unreadable ledger records none.
function merges_of(path: string | undefined): MergesSince {
	return function merges(since_ms: number): ReadonlyArray<MergeSample> {
		return path === undefined ? [] : merge_windows.read(path, since_ms).filter(is_merge)
	}
}

// A failed read stays unread, so the next prime asks again.
async function remember(condition: Condition, ports: PrimePorts): Promise<void> {
	const read = condition.via === 'pull' ? ports.pull : ports.closing

	try {
		issue_sample_gate.record(condition, await read(condition.cited))
	} catch {
		issue_sample_gate.record(condition, undefined)
	}
}

// Reads ahead what the bodies' conditions need. Nothing is read for bodies that declare none.
async function prime(
	bodies: ReadonlyArray<string | undefined>,
	ports: PrimePorts = DEFAULT_PORTS,
): Promise<void> {
	await Promise.all([
		issue_observation_prime.prime(bodies),
		issue_release_prime.prime(bodies, ports.pull),
	])
	const unread = issue_sample_gate.unread_of(bodies)

	if (unread.length === 0) return

	issue_sample_gate.use_merges(merges_of(await ports.ledger_path()))
	await Promise.all(
		unread.map(async (condition) => {
			await remember(condition, ports)
		}),
	)
}

const issue_sample_prime = {
	prime,
	read_closing: read_closing_source,
	read_source,
}

export type { PrimePorts }
export { issue_sample_prime }
