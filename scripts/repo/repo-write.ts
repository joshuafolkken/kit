import { gh_spawn } from '#scripts/gh/gh-spawn'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { gh_failure } from '#scripts/gh/git-gh-failure'
import { PROJECT_ROOT } from '#scripts/init/init-paths'
import { repo_apply } from './repo-apply'
import { repo_apply_report } from './repo-apply-report'
import type { ApplyMode } from './repo-diff-logic'
import { repo_setting } from './repo-setting'
import { repo_snapshot } from './repo-snapshot'
import { repo_write_logic, type WriteRequest, type WriteResult } from './repo-write-logic'

// The writes behind `josh repo:apply --apply` (and `--enforce --apply`): read, report, send what the
// mode carries out, read everything back and report each write as it landed. The planning and the
// reading of answers are `repo-write-logic.ts`'s; this file only talks to GitHub. Agents never reach
// it: the `repo-admin` row refuses the command line (`scripts/rules/repo-admin.ts`), `josh start`
// writes only on an interactive run, and `josh theme:launch` needs the person's npm login first.

type SendOutcome =
	{ ok: true } | { ok: false; status: number | undefined; message: string | undefined }

const FAILURE_EXIT_CODE = 1

function execute(repo: string, request: WriteRequest): SendOutcome {
	const body = request.body === undefined ? {} : { body: JSON.stringify(request.body) }

	try {
		git_gh_exec.exec_gh_api_sync({
			path: repo_snapshot.endpoint_path(repo, request.endpoint),
			method: request.method,
			...body,
			cwd: PROJECT_ROOT,
			timeout_ms: repo_setting.GH_TIMEOUT_MS,
		})

		return { ok: true }
	} catch (error) {
		const message = repo_write_logic.refusal_message(gh_failure.body_of(error))

		return { ok: false, status: gh_failure.failure_of(error)?.status, message }
	}
}

// A mixed request refused for its plan-dependent items is resent without them.
function send(repo: string, request: WriteRequest): Array<WriteResult> {
	const outcome = execute(repo, request)
	if (outcome.ok) return [repo_write_logic.success_result(request)]
	const { status, message } = outcome
	const retry = repo_write_logic.retry_of(request, status)
	if (retry === undefined) return [repo_write_logic.failure_result(request, status, message)]

	return [repo_write_logic.plan_remainder(request, retry, status, message), ...send(repo, retry)]
}

// Exits non-zero when a write failed or anything is left unreadable; a second run with nothing to
// write sends nothing and reads nothing back.
function apply(repo: string, root: string, mode: ApplyMode): number {
	const before = repo_apply.read_state(repo, root)

	repo_setting.print_section(repo_apply_report.format_report(before.entries, repo, mode))
	const requests = repo_write_logic.plan_writes({ ...before, mode })
	const sent = requests.flatMap((request) => send(repo, request))
	const after = requests.length === 0 ? before.entries : repo_apply.inspect(repo, root)
	const results = repo_write_logic.read_back(sent, after, mode)

	repo_setting.print_section(repo_apply_report.format_write_report(results, mode))

	return repo_write_logic.has_write_failure(results, after) ? FAILURE_EXIT_CODE : 0
}

// The repository `gh` resolves from the directory the command runs in, then `apply`: the one write
// path behind `josh repo:apply --apply`, the last step of `josh start` and of `josh theme:launch`.
function apply_here(root: string, mode: ApplyMode): number {
	const repo = gh_spawn.get_repo_name_with_owner()

	if (repo !== undefined) return apply(repo, root, mode)
	console.error('josh repo:apply: the repository could not be resolved (`gh` unauthenticated?).')

	return FAILURE_EXIT_CODE
}

const repo_write = { apply, apply_here }

export { repo_write }
