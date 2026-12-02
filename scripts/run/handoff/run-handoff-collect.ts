import { lane_child_record } from '#scripts/lane/lane-child-record'
import { lane_handoff } from '#scripts/lane/lane-handoff'
import { lane_registry } from '#scripts/lane/lane-registry'
import { poll } from '#scripts/lib/poll'
import { MS_PER_SECOND } from '#scripts/lib/timeouts'
import { run_merge_collect } from '#scripts/run/merge/run-merge-collect'

// A `run:handoff fullrun` child in its lane has no `backlogrun` parent to collect it, so its merge was
// never recorded and its lane stayed open (joshuafolkken/kit#9336). This waits, detached, until the
// child and its detached ship are gone, then collects the lane through the parent's own path. Only a
// merged lane is collected: any other ending is left as the child left it.

const SECONDS_PER_READ = 30
const INTERVAL_MS = SECONDS_PER_READ * MS_PER_SECOND
// Two idle reads in a row, so a child between its exit and the ship it detached is not read as gone.
const IDLE_READS = 2

type Sleeper = (duration_ms: number) => Promise<void>

function is_busy(issue: string): boolean {
	return (
		lane_child_record.live_pids(issue).length > 0 ||
		lane_handoff.is_ship_running(issue, process.cwd())
	)
}

async function wait_idle(issue: string, sleeper: Sleeper): Promise<void> {
	const state = { idle: 0 }

	await poll.wait_for(
		function read(): true | undefined {
			state.idle = is_busy(issue) ? 0 : state.idle + 1

			return state.idle >= IDLE_READS ? true : undefined
		},
		{ interval_ms: INTERVAL_MS, sleeper },
	)
}

async function collect(issue: string, sleeper: Sleeper = poll.sleep): Promise<void> {
	await wait_idle(issue, sleeper)

	const lane = await lane_registry.find_open_lane(issue)

	if (lane !== undefined) await run_merge_collect.collect_handed(lane)
}

const run_handoff_collect = { collect }

export { run_handoff_collect }
