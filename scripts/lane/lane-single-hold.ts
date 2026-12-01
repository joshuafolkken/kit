import { git_directory } from '#scripts/discovery/git-directory'
import { run_hold, type HoldRead } from '#scripts/run/hold/run-hold'
import { run_hold_released } from '#scripts/run/hold/run-hold-released'

// Whether a lane is a single run's — the one answer `run:board`'s runs section and the lane count
// (`backlog-occupied.ts`) share, so a run drawn in one is never counted in the other
// (joshuafolkken/kit#9242).

const FREE_READ: HoldRead = { kind: 'free' }

/**
 * The hold of the lane at `directory` when a single run took it (`run_hold.lane_mark`); free for a
 * dispatched child's. The hold sits in the lane's own git directory, read through the lane's `.git`
 * file: git suffixes its name on a collision, so the issue alone misses it.
 */
function read(directory: string): HoldRead {
	const own = git_directory.own_git_directory(directory)

	if (own === undefined) return FREE_READ

	const held = run_hold.read_hold(run_hold.hold_path(own))

	return held.kind === 'held' && held.hold.is_single_in_lane === true ? held : FREE_READ
}

function is_held(directory: string): boolean {
	return read(directory).kind === 'held'
}

/**
 * Whether no run has claimed the lane at `directory`: the record itself reads free, where `read`
 * also answers free for a dispatched child's, a stale and an unreadable one (joshuafolkken/kit#9263).
 */
function is_unclaimed(directory: string): boolean {
	const own = git_directory.own_git_directory(directory)

	return own !== undefined && run_hold.read_hold(run_hold.hold_path(own)).kind === 'free'
}

/** When the hold of the lane at `directory` was last released; `undefined` where none was. */
function released_ms(directory: string): number | undefined {
	const own = git_directory.own_git_directory(directory)

	return own === undefined ? undefined : run_hold_released.released_ms(run_hold.hold_path(own))
}

const lane_single_hold = { is_held, is_unclaimed, read, released_ms }

export { lane_single_hold }
