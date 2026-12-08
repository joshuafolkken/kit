import { followup_completed } from '#scripts/followup/followup-completed'
import { error_text } from '#scripts/lib/error-message'
import { run_hold } from '#scripts/run/hold/run-hold'
import { run_hold_owner } from '#scripts/run/hold/run-hold-owner'
import { run_step_section } from '#scripts/run/step/run-step-section'
import { run_ship, type ShipSection } from './run-ship'
import { run_ship_detach } from './run-ship-detach'
import { run_ship_lane_close } from './run-ship-lane-close'
import { run_ship_probe } from './run-ship-probe'
import type { ShipArguments } from './run-ship-steps'

// The detached supervisor's own bookkeeping around a ship: it claims the launch record's identity
// before the first stage and writes the result there once the ship ends. A ship nobody detached
// has no record and does neither.

const SUCCESS_EXIT_CODE = 0

async function supervised_repository(): Promise<string | undefined> {
	return run_ship_detach.is_supervised() ? await run_ship_probe.repository_directory() : undefined
}

// The hold names the ship too, so it outlives the session that detached it (`run-hold-owner.ts`). A
// failed write is reported and the ship goes on: it reads nothing from that mark.
async function mark_hold(issue: string): Promise<void> {
	try {
		const directory = await run_hold.worktree_directory()

		if (directory !== undefined) run_hold_owner.mark_ship(run_hold.hold_path(directory), issue)
	} catch (error) {
		console.error(`ship: the run hold does not name this ship — ${error_text.message_of(error)}`)
	}
}

async function claim_identity(args: ShipArguments): Promise<void> {
	const repository = await supervised_repository()
	if (repository === undefined) return

	await run_ship_detach.claim_identity(repository, args.number)
	await mark_hold(args.number)
}

async function record_result(
	args: ShipArguments,
	sections: ReadonlyArray<ShipSection>,
): Promise<void> {
	const repository = await supervised_repository()
	if (repository === undefined) return
	await run_ship_detach.mark_result(repository, args.number, run_ship.exit_code(sections))
}

function is_followup_completed(sections: ReadonlyArray<ShipSection>): boolean {
	const followup = sections.find((section) => section.header === run_ship.FOLLOWUP_HEADER)

	return followup_completed.is_completed(followup?.out)
}

// The result first, then the lane: closing it first would remove the directory `record_result` reads
// the repository from. Only a supervised ship that succeeded closes its lane; one nobody detached
// leaves it to its session, yet records the merge itself: that session may end first
// (joshuafolkken/kit#9274).
async function finish(args: ShipArguments, sections: ReadonlyArray<ShipSection>): Promise<void> {
	await record_result(args, sections)

	if (run_ship.exit_code(sections) !== SUCCESS_EXIT_CODE) return

	const probes = run_ship_lane_close.probes_for(is_followup_completed(sections))

	if (run_ship_detach.is_supervised()) await run_ship_lane_close.close_merged(args.number, probes)
	else await run_ship_lane_close.record_merged(args.number, probes)
}

// The section is printed to the session that typed the ship, never into a detached supervisor's log.
function print_section(): number {
	return run_ship_detach.is_supervised() ? SUCCESS_EXIT_CODE : run_step_section.print_once('ship')
}

const run_ship_supervised = { claim_identity, finish, print_section, record_result }

export { run_ship_supervised }
