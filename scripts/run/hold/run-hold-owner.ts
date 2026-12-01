import { git_directory } from '#scripts/discovery/git-directory'
import { process_identity } from '#scripts/josh/process-identity'
import { stamp_file } from '#scripts/josh/stamp-file'
import { error_text } from '#scripts/lib/error-message'
import { run_hold, type RunHold, type SessionOwner } from './run-hold'

// Who carries a single run in a lane on (joshuafolkken/kit#9238): a resumed child becomes its hold's
// owner, and a detached ship is recorded beside that owner. Every other hold — a `backlogrun` child's,
// the main checkout's, a stopped run's — is left as written. Both writes replace the record in place,
// so a failed one throws and leaves the record as it was.

interface HandOver {
	issue: string
	// The hold's owner when the cut was taken. It may still be running when the successor resumes, so only
	// a live owner that took the hold since is refused.
	cut_owner?: SessionOwner | undefined
}

interface LaunchedChild {
	directory: string
	issue: string
	pid: number
}

type Successor = Pick<RunHold, 'owner_pid' | 'owner_start' | 'owner_transcript'>

// What belonged to the replaced owner's attempt, its ship included. JSON drops an `undefined` field.
const CLEARED_CARRIERS = {
	owner_pid: undefined,
	owner_start: undefined,
	owner_transcript: undefined,
	ship_pid: undefined,
	ship_start: undefined,
}

// The hold of a single run in a lane that has not stopped; `undefined` for any other record.
function single_hold(target: string): RunHold | undefined {
	const read = run_hold.read_hold(target)
	if (read.kind !== 'held' && read.kind !== 'stale') return undefined
	if (read.hold.is_single_in_lane !== true || run_hold.is_stop_marked(read.hold)) return undefined

	return read.hold
}

// What a cut records as its `cut_owner`.
function owner_of(hold: RunHold | undefined): SessionOwner | undefined {
	if (hold?.owner_pid === undefined) return undefined

	return { owner_pid: hold.owner_pid, owner_start: hold.owner_start }
}

function is_owned_by(hold: RunHold, owner: SessionOwner | undefined): boolean {
	return hold.owner_pid === owner?.owner_pid && hold.owner_start === owner?.owner_start
}

function is_ownerless({ owner_pid, owner_start }: RunHold): boolean {
	return owner_pid === undefined || run_hold.is_process_gone(owner_pid, owner_start)
}

function is_transferable(hold: RunHold, { issue, cut_owner }: HandOver): boolean {
	if (!run_hold.is_own_hold(hold, issue)) return false
	if (is_ownerless(hold)) return true

	return is_owned_by(hold, cut_owner) || is_owned_by(hold, run_hold.session_owner())
}

// Why a resume may not take the hold over; `undefined` where it may, or where there is none to take.
function refusal(target: string, hand_over: HandOver): string | undefined {
	const hold = single_hold(target)

	if (hold === undefined || is_transferable(hold, hand_over)) return undefined

	return run_hold.held_message(hold)
}

// Whether the owner and its ship are both confirmed to have exited (joshuafolkken/kit#9267). Only a
// single run in a lane can say: every resume writes itself over the owner there, so no live successor
// is missing from the record.
function is_abandoned(target: string, issue: string): boolean {
	const hold = single_hold(target)
	if (hold === undefined || !run_hold.is_own_hold(hold, issue)) return false

	return run_hold.is_owner_gone(hold)
}

function this_session(): Successor {
	return { ...run_hold.session_owner(), ...run_hold.transcript_mark() }
}

// The hold is read again, so one released or taken since `refusal` was asked is not overwritten.
function transfer(target: string, hand_over: HandOver, successor = this_session()): void {
	const reason = refusal(target, hand_over)
	if (reason !== undefined) throw new Error(reason)

	const hold = single_hold(target)
	if (hold === undefined) return

	stamp_file.replace_stamp(target, { ...hold, ...CLEARED_CARRIERS, ...successor })
}

// A child relaunched after a ship stop adopts no cut, so its launcher names it as the owner. The child
// already runs, so a refusal or a failed write is returned rather than thrown. Its transcript is not
// known yet. A cut's relaunch never comes here: its owner changes once its resume is accepted.
function hand_to_launched({ directory, issue, pid }: LaunchedChild): string | undefined {
	try {
		const lane = git_directory.own_git_directory(directory)
		if (lane === undefined) return undefined

		const successor = { owner_pid: pid, owner_start: process_identity.read_start(pid) }

		transfer(run_hold.hold_path(lane), { issue }, successor)

		return undefined
	} catch (error) {
		return error_text.message_of(error)
	}
}

// Each ship process, a successor included, writes its own identity. One whose start cannot be read
// writes nothing, as the launch record's claim does; a released hold is not written back.
function mark_ship(target: string, issue: string): void {
	const hold = single_hold(target)
	const { pid, process_start } = process_identity.own_fields()

	if (hold === undefined || process_start === undefined || !run_hold.is_own_hold(hold, issue)) {
		return
	}

	stamp_file.replace_stamp(target, { ...hold, ship_pid: pid, ship_start: process_start })
}

const run_hold_owner = {
	hand_to_launched,
	is_abandoned,
	mark_ship,
	owner_of,
	refusal,
	transfer,
}

export type { HandOver }
export { run_hold_owner }
