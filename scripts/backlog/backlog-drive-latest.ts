import { stash_push_cli } from '#scripts/git/stash/stash-push-cli'
import { josh_command, type JoshResult } from '#scripts/josh/josh-run'
import { run_park_body } from '#scripts/run/park/run-park-body'
import { run_park_permission } from '#scripts/run/park/run-park-permission'
import { development_engines_verdict } from '#scripts/version/development-engines-verdict'
import { backlog_drive_launch } from './backlog-drive-launch'

// A park recommending the parent's `josh latest` (joshuafolkken/kit#9441): a new advisory reddened a
// lane's pre-push audit mid-run, and a lane may not update dependencies (`latest-lane-guard.ts`). The
// driver updates in the primary checkout and stashes the update under the name its next `lane:launch
// --stash` hands the relaunched lane. A moved protected pin or a failed update stays a person's; an
// audit still red after the update parks the lane again, which the driver's once-per-Issue rule leaves
// to a person. Procedure: `backlogrun-park.md` → "A park the driver decides".

// The park itself shows the update is owed, so the session's fresh stamp must not answer `skip`
// (`latest-stamp.ts` reads the window from this variable; zero falls back to its default).
const OWED_NOW = { JOSH_LATEST_MAX_AGE_HOURS: '0.0001' }
const OVERRIDES_PREFIX = 'overrides:'
const OVERRIDES_KEPT = 'overrides: keep'
const ENGINES_PREFIX = 'devEngines:'
const SUCCESS_EXIT_CODE = 0

type LatestRunner = (
	argv: ReadonlyArray<string>,
	environment?: Record<string, string>,
) => Promise<JoshResult>

async function run_josh(
	argv: ReadonlyArray<string>,
	environment?: Record<string, string>,
): Promise<JoshResult> {
	return await josh_command.josh_run(argv, { should_forward_stderr: true, environment })
}

// Whether the recommended option of a schema-conforming park is the parent's `josh latest`.
function is_latest_pick(park: string): boolean {
	if (run_park_body.problem_of(park) !== undefined) return false
	const permission = run_park_body.parent_pick_permission(park)

	return permission?.includes(run_park_permission.LATEST_COMMAND) === true
}

function verdicts(out: string, prefix: string): ReadonlyArray<string> {
	return out
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line.startsWith(prefix))
}

// Both verdict lines printed and keeping their pins; a missing line is a check that did not run.
function is_kept(out: string): boolean {
	const overrides = verdicts(out, OVERRIDES_PREFIX)
	const engines = verdicts(out, ENGINES_PREFIX)

	if (overrides.length === 0 || engines.length === 0) return false

	return (
		overrides.every((line) => line === OVERRIDES_KEPT) &&
		engines.every((line) => development_engines_verdict.is_intact(line))
	)
}

// The update run and stashed for the relaunch; `false` leaves the park for a person.
async function update(run: LatestRunner = run_josh): Promise<boolean> {
	const latest = await run(['latest:if-required'], OWED_NOW)

	if (latest.code !== SUCCESS_EXIT_CODE || !is_kept(latest.out)) return false
	const stash = await run(['stash:push', backlog_drive_launch.LATEST_STASH_MESSAGE])

	return stash.code === SUCCESS_EXIT_CODE && stash.out.startsWith(stash_push_cli.STASHED_VERDICT)
}

const backlog_drive_latest = { is_latest_pick, update }

export type { LatestRunner }
export { backlog_drive_latest }
