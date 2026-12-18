import { pr_classification, type ReleaseClassification } from '#scripts/ci/pr-classification'
import { git_command } from '#scripts/git/git-command'
import { poll } from '#scripts/lib/poll'
import { git_gh_api_path } from './git-gh-api-path'
import { git_gh_exec } from './git-gh-exec'
import { gh_failure } from './git-gh-failure'
import { git_gh_helpers } from './git-gh-helpers'
import { git_gh_issue_write } from './git-gh-issue-write'
import {
	forget_pr_numbers,
	git_gh_pr_read,
	read_pull,
	read_pull_or_listed,
	require_pr_number,
} from './git-gh-pr-read'
import { git_gh_pr_rest } from './git-gh-pr-rest'
import { git_gh_pr_snapshot } from './git-gh-pr-snapshot'
import { gh_retry } from './git-gh-retry'

// The pull-request writes, through REST.
//
// `gh pr create` / `comment` / `merge` / `checkout` all go through GraphQL, which a cloud session is
// answered 403 for while the REST endpoints are served normally. The reads
// converted first — the ones `gh pr view` served in `git-gh-pr-read.ts` and
// the merge gate's snapshot in `git-gh-pr-snapshot.ts` — and these are the
// last four calls, plus the one whose API use the epic left unconfirmed.
//
// **Every path here was measured against the live API before it was written**, on a throwaway pull
// request opened between two throwaway branches so that neither `main` nor any real pull request was
// touched. Two of the four did not behave as reading the documentation would suggest: see
// `pr_create` for the duplicate-head response. The other, `pr_checkout`, is gone with its one caller,
// `sync-dependabot-pins`.
//
// `pr_checks` — a `gh pr checks <branch>` wrapper — is gone rather than converted. Nothing called it:
// the merge gate reads the rollup out of the snapshot and `git-pr-checks-watch.ts` runs the watching
// variant, so rebuilding it on REST would have added a second, unread path to the same data.

// The browser URL of the pull request, which is what `gh pr create` printed and what `git-pr.ts`
// displays. REST answers the whole object, so the same value is unwrapped out of it.
const HTML_URL_FILTER = '.html_url'
const PUT_METHOD = 'PUT'
const PATCH_METHOD = 'PATCH'
// `gh pr merge --merge` produced a merge commit, and this repository allows nothing else
// (`allow_squash_merge` and `allow_rebase_merge` are both false). Sent explicitly rather than left to
// the endpoint's default, so a change to either would fail loudly instead of silently squashing.
const MERGE_COMMIT_METHOD = 'merge'
// The one write worth waiting longer for, and the only per-request override in this file. It is the
// least idempotent request the layer makes, so the failure the shared 60-second budget produces is
// the expensive one: a merge that landed while the request was already being abandoned. Three
// minutes lowers how often that happens without leaving the request unbounded — the recovery below
// is what actually removes the failure mode, and this only makes it rarer.
const MERGE_REQUEST_TIMEOUT_MS = 180_000
// What a failed merge whose outcome could not be read back is reported as. Deliberately neither
// "merged" nor "not merged": nobody read it.
const MERGE_UNCONFIRMED_MESSAGE =
	'gh api could not read the pull request back after the merge request failed'
const MERGE_READ_BACK_ATTEMPTS = 3
const MERGE_READ_BACK_INTERVAL_MS = 1000
// GitHub's 405 body for a merge it is still carrying out — typically the earlier request of a pair
// whose first answer was a 504. The read-back then waits for it to land, about a minute at most.
const MERGE_IN_PROGRESS_MESSAGE = 'Merge already in progress'
const MERGE_IN_PROGRESS_ATTEMPTS = 30
const MERGE_IN_PROGRESS_INTERVAL_MS = 2000
// `PUT pulls/{N}/merge` with a `sha` that is no longer the branch head.
const HEAD_MOVED_STATUS = 409
const PR_NUMBER_PATTERN = /\/pull\/([1-9]\d*)$/u

// A pull request is an issue to the labels endpoint, so the write is the issue one: a failed answer
// is confirmed by reading the labels back before it is reported as a failed write.
async function add_pr_classification(number: string, label: ReleaseClassification): Promise<void> {
	const write = await git_gh_issue_write.issue_apply_label(number, label)

	if (!write.is_applied) throw new Error(write.reason)
}

// Labels that could not be read are not "no classification": answering that would add a second
// classification beside the one a person already put on the pull request.
async function pr_get_classification(
	branch_name: string,
): Promise<ReleaseClassification | undefined> {
	const number = await require_pr_number(branch_name)
	const labels = await git_gh_issue_write.read_label_names(String(number))
	if (labels === undefined) throw new Error(`Unreadable labels on branch ${branch_name}`)
	const names = labels.map((name) => name.toLowerCase())
	const selected = names.filter((name) => pr_classification.is_classification(name))
	if (selected.length === 0) return undefined

	const error = pr_classification.classification_error(names, 'human')
	if (error !== undefined) throw new Error(error)

	return selected[0]
}

async function pr_ensure_classification(
	branch_name: string,
	label: ReleaseClassification,
): Promise<void> {
	if ((await pr_get_classification(branch_name)) !== undefined) return

	const number = await require_pr_number(branch_name)

	await add_pr_classification(String(number), label)
}

// **`head` is required and `gh pr create` never asked for it.** The CLI inferred it from the current
// branch; REST does not, and a request without it is a 422. The branch is read from git rather than
// from the pull request the run is about to create.
//
// A branch whose previous pull request merged gets a second one, so the branch → number resolution
// the reads memoize is stale from here on. Clearing it is what keeps `pr_get_url` from answering
// with the merged pull request afterwards.
//
// **The duplicate-head answer is the trap.** `gh pr create` wrote `a pull request for branch … into
// branch … already exists` to stderr, and `handle_pr_create_error` turns any `already exists` into
// the `PR_ALREADY_EXISTS` that `git-pr.ts` recovers from. REST answers 422 with
// `{"message":"Validation Failed","errors":[{"resource":"PullRequest","code":"custom","message":"A
// pull request already exists for <owner>:<branch>."}]}` — which `gh` writes to **stdout**, putting
// only `gh: Validation Failed (HTTP 422)` on stderr. The body reaches the thrown Error because
// `to_gh_error` appends stdout; the `already exists` match itself is
// unchanged, because both wordings contain it and the 422 carries no machine-readable code for the
// case (`"code":"custom"`).
async function post_pull_request(title: string, body: string): Promise<string> {
	const base = await git_command.get_default_branch()
	const head = await git_command.branch()

	forget_pr_numbers()

	try {
		return await git_gh_exec.exec_gh_api({
			path: git_gh_api_path.pulls_api_path(),
			body: JSON.stringify({ title, body, head, base }),
			jq_filter: HTML_URL_FILTER,
		})
	} catch (error) {
		return git_gh_helpers.handle_pr_create_error(error)
	}
}

async function pr_create(
	title: string,
	body: string,
	label: ReleaseClassification,
): Promise<string> {
	const classification_error = pr_classification.classification_error([label], 'human')
	if (classification_error !== undefined) throw new Error(classification_error)

	const url = await post_pull_request(title, body)
	const number = PR_NUMBER_PATTERN.exec(url)?.[1]

	if (number === undefined) throw new Error(`Could not identify the created pull request: ${url}`)

	await add_pr_classification(number, label)

	return url
}

// A pull request's conversation comment is an **issue** comment: `POST issues/{N}/comments` is the
// endpoint, and it answers the same `html_url` for a pull request as for an issue (measured on the
// throwaway pull request). `git-gh-issue-write.ts` already posts to it, so this resolves the number
// and reuses that writer rather than adding a second call site for one endpoint.
async function pr_comment(branch_name: string, body: string): Promise<string> {
	const pr_number = await require_pr_number(branch_name)

	return await git_gh_issue_write.issue_comment(String(pr_number), body)
}

// Replaces the body of the branch's open pull request. `git -y` opens a pull request once, so a
// body supplied on a later run — the live-execution evidence `followup` gates the merge on
// — reaches an already-open one only through this write. The remembered
// detail read holds the old body, so it is cleared first.
async function pr_update_body(branch_name: string, body: string): Promise<void> {
	const pr_number = await require_pr_number(branch_name)

	forget_pr_numbers()
	await git_gh_exec.exec_gh_api({
		path: git_gh_api_path.pull_api_path(String(pr_number)),
		method: PATCH_METHOD,
		body: JSON.stringify({ body }),
	})
}

// A merge moves the remembered detail read's state, so it is cleared first.
//
// **`sha` binds the merge to the head the checks passed on** (#4036): without it GitHub merges
// whatever the branch points at, so a commit pushed after the gate went green would land unverified.
// A head that moved is answered 409 (`is_head_moved`).
async function put_merge(pr_number: number, head_sha: string): Promise<void> {
	forget_pr_numbers()
	await git_gh_exec.exec_gh_api({
		path: git_gh_api_path.pull_merge_api_path(String(pr_number)),
		method: PUT_METHOD,
		body: JSON.stringify({ merge_method: MERGE_COMMIT_METHOD, sha: head_sha }),
		timeout_ms: MERGE_REQUEST_TIMEOUT_MS,
		should_retry: false,
	})
}

// GitHub's answer to a merge whose `sha` is no longer the branch head.
function is_head_moved(error: unknown): boolean {
	return gh_failure.failure_of(error)?.status === HEAD_MOVED_STATUS
}

// `undefined` is "nobody read it", kept apart from the `false` that means "the pull request is not
// merged". Folding the two would report an unread state as a settled answer. The listing row, which
// carries `merged_at` too, stands in for a detail GitHub refuses as too many files changed.
async function read_merge_state(
	branch_name: string,
	pr_number: number,
): Promise<boolean | undefined> {
	try {
		return git_gh_pr_rest.is_merged(await read_pull_or_listed(branch_name, pr_number, read_pull))
	} catch (error) {
		// The reason goes in the line, for the same reason the poll loop's warning carries one: the
		// failure this throws below names the *merge* request as its cause, so without this an operator
		// is told the pull request could not be read back and never why.
		console.warn(`Could not read the pull request back: ${String(error)}`)

		return undefined
	}
}

function is_merge_in_progress(error: unknown): boolean {
	return error instanceof Error && error.message.includes(MERGE_IN_PROGRESS_MESSAGE)
}

// **"Not merged" is not a verdict while GitHub says the merge is still running** (#7171), so only an
// answer of merged ends the wait early. Out of attempts it answers false, and the caller rethrows the
// 405 itself.
async function has_in_progress_merge_landed(
	branch_name: string,
	pr_number: number,
): Promise<boolean> {
	return await poll.poll_until(
		async () => (await read_merge_state(branch_name, pr_number)) === true,
		{ attempts: MERGE_IN_PROGRESS_ATTEMPTS, interval_ms: MERGE_IN_PROGRESS_INTERVAL_MS },
	)
}

// Whether the merge is actually there, asked only after the request failed.
//
// **The read-back is retried, because the outage that killed the merge request is the one most
// likely to kill the read that follows it** — the same rate limit, the same dropped connection. One
// unretried request would therefore fail hardest in exactly the case this recovery exists for. Three
// attempts a second apart get past a dropped connection; a real outage still ends below, and a
// re-run of `followup` recovers from that.
//
// **A read that failed is still not an answer.** Out of attempts it throws rather than reporting
// `false`, carrying the merge failure as its `cause`, so no run ever concludes "the merge did not
// happen" from a read nobody got.
async function has_merge_landed(
	branch_name: string,
	pr_number: number,
	merge_error: unknown,
): Promise<boolean> {
	if (is_merge_in_progress(merge_error)) {
		return await has_in_progress_merge_landed(branch_name, pr_number)
	}

	const is_merged = await poll.poll_for(
		async () => await read_merge_state(branch_name, pr_number),
		{ attempts: MERGE_READ_BACK_ATTEMPTS, interval_ms: MERGE_READ_BACK_INTERVAL_MS },
	)
	if (is_merged !== undefined) return is_merged

	throw new Error(MERGE_UNCONFIRMED_MESSAGE, { cause: merge_error })
}

// **The least idempotent write in this layer, made re-entrant**.
//
// The request carries a budget like everything else, and a merge that lands server-side but overruns
// it throws: on its own that would make `followup` skip its completion notification and the epic
// auto-close, and a re-run answer 405 on a pull request that is already merged. The budget does not
// create that — without it the same request hangs forever, with no notification either and no end to
// the run — it only turns a silent hang into a loud failure.
//
// **A failed merge request is not proof the merge did not happen**, so the pull request's own state
// settles it: merged, and this returns as if the request had succeeded, which is what lets
// `followup` carry on to the notification and the epic close, and what makes re-running it recover
// instead of failing on the 405. Not merged, and the original failure reaches the bounded retry.
//
// **The question is "is this pull request merged", not "did my request merge it"**, and that is
// deliberate: the state the recovery has to act on is whether the branch is in, and a merge someone
// made by hand between the failure and the read leaves `followup` with exactly the same work to
// finish. REST offers nothing that would tell the two apart without keeping the merge commit's SHA
// across a request that never answered.
async function put_confirmed(
	branch_name: string,
	pr_number: number,
	head_sha: string,
): Promise<void> {
	try {
		await put_merge(pr_number, head_sha)
	} catch (error) {
		if (!(await has_merge_landed(branch_name, pr_number, error))) throw error
	}
}

// **An in-progress merge that ends without landing released GitHub's lock, not the merge** (#8965):
// the pull request is still open and mergeable, so the request is sent once more. Only once — a
// second 405 waits out its own bound and then fails, so a merge that never lands still ends.
async function merge_with_confirmation(
	branch_name: string,
	pr_number: number,
	head_sha: string,
): Promise<void> {
	try {
		await put_confirmed(branch_name, pr_number, head_sha)
	} catch (error) {
		if (!is_merge_in_progress(error)) throw error

		await put_confirmed(branch_name, pr_number, head_sha)
	}
}

// The merge of a pull request already resolved to its number (`pr-human-merge.ts`); `branch_name` is
// its head, which the read-back after a failed request resolves through.
async function pr_merge_number(
	branch_name: string,
	pr_number: number,
	head_sha: string,
): Promise<void> {
	await gh_retry.with_retry(async () => {
		await merge_with_confirmation(branch_name, pr_number, head_sha)
	})
}

async function pr_merge(branch_name: string, head_sha: string): Promise<void> {
	await pr_merge_number(branch_name, await require_pr_number(branch_name), head_sha)
}

const git_gh_pr = {
	...git_gh_pr_read,
	...git_gh_pr_snapshot,
	pr_create,
	pr_get_classification,
	pr_ensure_classification,
	pr_comment,
	pr_merge,
	pr_merge_number,
	pr_update_body,
	is_head_moved,
}

export {
	git_gh_pr,
	MERGE_COMMIT_METHOD,
	MERGE_IN_PROGRESS_ATTEMPTS,
	MERGE_REQUEST_TIMEOUT_MS,
	MERGE_UNCONFIRMED_MESSAGE,
}
