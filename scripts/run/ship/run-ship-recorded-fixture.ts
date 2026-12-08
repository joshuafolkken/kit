import path from 'node:path'
import { cost_cli } from '#scripts/cost-runtime/cost-cli'
import { git_command } from '#scripts/git/git-command'
import { stamp_file } from '#scripts/josh/stamp-file'
import { run_review_pinned_accepted } from '#scripts/run/review/run-review-pinned-accepted'
import { run_step_section } from '#scripts/run/step/run-step-section'
import { temporary_directory } from '#tools/test/temporary-directory'
import { vi } from 'vitest'
import { run_ship_conflict_probe } from './run-ship-conflict-probe'

// joshuafolkken/kit#5003: a `josh ship --review` given no `--unpinned-ok` carries the reason recorded for
// this branch in the work tree's git directory (`run-ship-pre-detach-pinned.ts` →
// `with_recorded_reason`). A ship CLI suite run in a lane that recorded one read it, and its `--review`
// cases failed. `isolate` answers no record; `with_record` puts one for this branch where the real reader
// looks, so a case can show the suite stays apart from the checkout it runs in.
//
// `isolate` also prints no governing section, so a suite reads the ship's own report as its first
// line, whatever this session printed before.
//
// joshuafolkken/kit#5815: a launched detach reads this session's `cost --cut` verdict
// (`run-ship-detach-wait.ts`), and on `under` runs a live `ship:wait` against the checkout's branch, so a
// suite run from an interactive session timed out. `isolate` answers a session that cannot be measured.
//
// joshuafolkken/kit#7058: the commit stage's catch-up reads origin/main's conflicts, fetching it.
// `isolate` answers a read that could not tell, so the catch-up takes the suite's mocked merge.

const RECORDED_REASON = 'a reason an earlier ship on this branch recorded'
const SUCCESS_EXIT_CODE = 0
const UNMEASURABLE_VERDICT = 'unmeasurable'
const make_directory = temporary_directory()

function isolate(): void {
	vi.spyOn(run_review_pinned_accepted, 'recorded_reason').mockResolvedValue(undefined)
	vi.spyOn(run_step_section, 'print_once').mockReturnValue(SUCCESS_EXIT_CODE)
	vi.spyOn(cost_cli, 'session_verdict').mockReturnValue(UNMEASURABLE_VERDICT)
	vi.spyOn(run_ship_conflict_probe, 'read_conflicts').mockResolvedValue(undefined)
}

// `run(argv)` — the ship CLI — with this branch's record in place.
async function with_record(
	run: (argv: ReadonlyArray<string>) => Promise<number>,
	argv: ReadonlyArray<string>,
): Promise<number> {
	const directory = make_directory('josh-ship-recorded-')
	const record = { branch: await git_command.branch(), reason: RECORDED_REASON, unpinned: [] }

	stamp_file.replace_stamp(path.join(directory, run_review_pinned_accepted.RECORD_NAME), record)
	const directories = vi.spyOn(git_command, 'git_directories').mockResolvedValue([directory])

	try {
		return await run(argv)
	} finally {
		directories.mockRestore()
	}
}

const run_ship_recorded_fixture = { isolate, with_record }

export { run_ship_recorded_fixture }
