import { git_stash } from '#scripts/git/stash/git-stash'
import { PROJECT_ROOT } from '#scripts/init/init-paths'
import { josh_command } from '#scripts/josh/josh-run'
import { stamp_file } from '#scripts/josh/stamp-file'
import { error_text } from '#scripts/lib/error-message'
import { latest_stamp } from '#scripts/version/latest-stamp'

// What `backlog:drive` owes once per run before its first lane opens: `josh run:prime`
// (`main:sync`, `latest:if-required`, `lane:prune`, `run:tidy`). Nothing else calls it mechanically, so
// a drive that skipped the skill's step left the dependencies stale (joshuafolkken/kit#10030). A failed
// prime does not stop the drive — a registry hiccup must not hold the whole backlog — but it is named on
// stderr with its exit code, so a stale lock file is never silent.
//
// **Two preconditions**: the supervisor restarts the driver every window, so an attempt marker keyed to
// the run's owner makes the prime once per run, failed or not; and a tree with changes, which
// `run:prime` refuses, skips the prime here so that no marker is written and a cleaned tree is primed.
const SUCCESS_EXIT_CODE = 0
const should_forward_stderr = true
const MARKER_PREFIX = 'josh-drive-prime-'
const MARKER_FRESH_HOURS = 12
// A killed prime leaves the same files a person's own dependency edit would, so the line names the
// possibility and the clean-up instead of taking the changes away.
const SKIPPED_LINE =
	'backlog:drive: `josh run:prime` skipped — the primary checkout has uncommitted changes. ' +
	'If they are only dependency files (`package.json`, `pnpm-lock.yaml`, `THIRD-PARTY-NOTICES`), an interrupted `run:prime` may have left them: ' +
	'check `git diff`, then set them aside with `pnpm josh stash:push "interrupted run:prime"`; the next run primes again'

function failure_line(detail: string): string {
	return `backlog:drive: \`josh run:prime\` failed (${detail}) — continuing without the once-per-repository preparation`
}

function marker_path(owner: string): string {
	return stamp_file.stamp_path(MARKER_PREFIX, `${PROJECT_ROOT}:${owner}`)
}

function was_attempted(path: string): boolean {
	const stamp = latest_stamp.read_stamp(path)

	return stamp !== undefined && latest_stamp.is_fresh(stamp, new Date(), MARKER_FRESH_HOURS)
}

async function prime(): Promise<void> {
	try {
		const result = await josh_command.josh_run(['run:prime'], { should_forward_stderr })

		if (result.code !== SUCCESS_EXIT_CODE) {
			console.error(failure_line(`exit ${String(result.code)}`))
		}
	} catch (error) {
		console.error(failure_line(error_text.message_of(error)))
	}
}

async function run(owner: string): Promise<void> {
	const path = marker_path(owner)

	if (was_attempted(path)) return

	if (await git_stash.has_stashable_changes()) {
		console.error(SKIPPED_LINE)

		return
	}

	latest_stamp.write_stamp(path)
	await prime()
}

const backlog_drive_prime = { run }

export { backlog_drive_prime }
