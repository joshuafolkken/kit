// REST path construction for `gh api`, in one place.
//
// Every repository-scoped path starts with the same segment, and the same `repo ?? '{owner}/{repo}'`
// decision was already being spelled out per call site — in `git-gh-issue-read.ts`, and as a bare
// string concatenation in `git-gh-pr.ts` and `epic-cross-repo.ts`. All three now build their paths
// from here. Converting kit's GitHub calls to REST multiplies those call sites, so the decision is
// made once rather than at each one.

// One full page of a listing. REST answers 30 rows by default, and every listing this tooling reads
// is paged through with `--paginate`, so asking for the largest page turns a long listing into fewer
// round trips. Named once because three readers append it; the size alone is what an ETag read of the
// first page compares a page against (joshuafolkken/kit#6700).
const FULL_PAGE_SIZE = 100
const FULL_PAGE_QUERY = `?per_page=${String(FULL_PAGE_SIZE)}`

// `gh api` expands `{owner}` and `{repo}` from the current repository, so the unqualified form needs
// no extra lookup to name a path. An explicit `repo` names another repository — the form a
// cross-repository reference takes.
function repo_api_path(repo = '{owner}/{repo}'): string {
	return `repos/${repo}`
}

// The issue collection — what a listing pages through and what a creation posts to. One segment,
// named once: the reads, the listing and the writes all build on it.
function issues_api_path(repo?: string): string {
	return `${repo_api_path(repo)}/issues`
}

function issue_api_path(issue_number: string, repo?: string): string {
	return `${issues_api_path(repo)}/${issue_number}`
}

// One issue's labels — a pull request is an issue to this endpoint. Named here because the label
// writes and reads in `git-gh-issue-write.ts` and the CI classification read in `pr-classification.ts`
// all address it.
function issue_labels_api_path(issue_number: string, repo?: string): string {
	return `${issue_api_path(issue_number, repo)}/labels`
}

// The dependency relations, which REST serves from their own endpoint rather than inside the issue.
// Named here because three call sites address it — the read in `git-gh-issue-read.ts` and both
// writes in `git-gh-issue-write.ts`.
function blocked_by_api_path(issue_number: string, repo?: string): string {
	return `${issue_api_path(issue_number, repo)}/dependencies/blocked_by`
}

// A pull request's *conversation* comments. REST serves them from the issue endpoint rather than the
// pull one — `pulls/{N}/comments` is the review thread, which is a different listing with a
// different shape, and reading one where the other was meant is a silent mistake rather than a 404.
function issue_comments_api_path(issue_number: string, repo?: string): string {
	return `${issue_api_path(issue_number, repo)}/comments`
}

// The pull request collection — what a branch lookup filters with `?head=<owner>:<branch>`.
function pulls_api_path(repo?: string): string {
	return `${repo_api_path(repo)}/pulls`
}

// One pull request, addressed by number. `gh pr view` accepted a branch name and REST does not, so
// every read below the branch lookup names the number instead.
function pull_api_path(pr_number: string, repo?: string): string {
	return `${pulls_api_path(repo)}/${pr_number}`
}

// The merge of one pull request. `gh pr merge <branch> --merge` is the GraphQL call this replaces,
// and the method it named is sent as the `merge_method` field of the request body rather than being
// left to the endpoint's default.
function pull_merge_api_path(pr_number: string, repo?: string): string {
	return `${pull_api_path(pr_number, repo)}/merge`
}

// The latest GitHub-recorded change to one branch (a push, a force push, a deletion): the activity
// list, newest first, cut to one entry.
function branch_activity_api_path(branch_name: string, repo?: string): string {
	const reference = encodeURIComponent(`refs/heads/${branch_name}`)

	return `${repo_api_path(repo)}/activity?ref=${reference}&per_page=1`
}

// The files one pull request changes — its own diff, not the merge ref's.
function pull_files_api_path(pr_number: string, repo?: string): string {
	return `${pull_api_path(pr_number, repo)}/files`
}

// The code scanning alerts — what CodeQL raised, each with its rule and its most recent location.
function code_scanning_alerts_api_path(repo?: string): string {
	return `${repo_api_path(repo)}/code-scanning/alerts`
}

// The review history of one pull request. There is no REST counterpart to GraphQL's
// `reviewDecision`, so the merge gate folds this listing into one instead.
function pull_reviews_api_path(pr_number: string, repo?: string): string {
	return `${pull_api_path(pr_number, repo)}/reviews`
}

// One commit, addressed by SHA. The two halves of what `gh` merged into `statusCheckRollup` hang off
// it, and they are keyed by the pull request's *head* commit rather than by its number.
function commit_api_path(commit_sha: string, repo?: string): string {
	return `${repo_api_path(repo)}/commits/${commit_sha}`
}

// The check runs GitHub Actions and check-run apps post — the `CheckRun` half of the rollup.
function commit_check_runs_api_path(commit_sha: string, repo?: string): string {
	return `${commit_api_path(commit_sha, repo)}/check-runs`
}

// The combined commit status — the `StatusContext` half. A different endpoint with a different
// element shape (`state` / `context` rather than `status` / `conclusion` / `name`), which is why the
// two are merged by the caller rather than read as one listing.
function commit_status_api_path(commit_sha: string, repo?: string): string {
	return `${commit_api_path(commit_sha, repo)}/status`
}

// The rules that apply to one branch, from every ruleset that targets it — readable without the
// admin access the classic branch protection endpoint needs.
// Ref names are encoded as one segment: a `?` or `#` would otherwise end the path, and GitHub reads
// an encoded `/` back as part of the branch name.
function branch_rules_api_path(branch_name: string, repo?: string): string {
	return `${repo_api_path(repo)}/rules/branches/${encodeURIComponent(branch_name)}`
}

// The status checks classic branch protection requires — the half of the required checks rulesets
// do not carry.
function branch_protection_checks_api_path(branch_name: string, repo?: string): string {
	return `${repo_api_path(repo)}/branches/${encodeURIComponent(branch_name)}/protection/required_status_checks`
}

// A single tag reference. REST answers 404 when the tag does not exist, which is the whole of the
// question the release command's tag watch asks.
function tag_reference_api_path(tag: string, repo?: string): string {
	return `${repo_api_path(repo)}/git/ref/tags/${encodeURIComponent(tag)}`
}

// The GitHub Release published for one tag. REST answers 404 until `publish.yml`'s `create-release`
// job has run, which is what the release command's progress watch asks.
function release_by_tag_api_path(tag: string, repo?: string): string {
	return `${repo_api_path(repo)}/releases/tags/${encodeURIComponent(tag)}`
}

// The latest published GitHub Release — not a draft nor a prerelease. REST answers 404 when there is none.
function latest_release_api_path(repo?: string): string {
	return `${repo_api_path(repo)}/releases/latest`
}

// How `head` relates to `base`; one commit per page, as the issue gates read only the status.
function compare_api_path(base: string, head: string, repo?: string): string {
	return `${repo_api_path(repo)}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}?per_page=1`
}

const git_gh_api_path = {
	FULL_PAGE_SIZE,
	FULL_PAGE_QUERY,
	repo_api_path,
	tag_ref_api_path: tag_reference_api_path,
	release_by_tag_api_path,
	latest_release_api_path,
	compare_api_path,
	issues_api_path,
	issue_api_path,
	issue_labels_api_path,
	blocked_by_api_path,
	issue_comments_api_path,
	pulls_api_path,
	pull_api_path,
	pull_merge_api_path,
	pull_files_api_path,
	branch_activity_api_path,
	code_scanning_alerts_api_path,
	pull_reviews_api_path,
	commit_api_path,
	commit_check_runs_api_path,
	commit_status_api_path,
	branch_rules_api_path,
	branch_protection_checks_api_path,
}

export { git_gh_api_path, FULL_PAGE_QUERY }
