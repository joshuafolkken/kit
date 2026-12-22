import { josh_command } from '#scripts/josh/josh-run'
import { error_text } from '#scripts/lib/error-message'

// What `backlog:drive` owes once per repository before its first lane opens: `josh run:prime`
// (`main:sync`, `latest:if-required`, `lane:prune`, `run:tidy`). Nothing else calls it mechanically, so
// a drive that skipped the skill's step left the dependencies stale (joshuafolkken/kit#10030). A failed
// prime does not stop the drive — a registry hiccup must not hold the whole backlog — but it is named on
// stderr with its exit code, so a stale lock file is never silent.
const SUCCESS_EXIT_CODE = 0
const should_forward_stderr = true

function failure_line(detail: string): string {
	return `backlog:drive: \`josh run:prime\` failed (${detail}) — continuing without the once-per-repository preparation`
}

async function run(): Promise<void> {
	try {
		const result = await josh_command.josh_run(['run:prime'], { should_forward_stderr })

		if (result.code !== SUCCESS_EXIT_CODE) {
			console.error(failure_line(`exit ${String(result.code)}`))
		}
	} catch (error) {
		console.error(failure_line(error_text.message_of(error)))
	}
}

const backlog_drive_prime = { run }

export { backlog_drive_prime }
