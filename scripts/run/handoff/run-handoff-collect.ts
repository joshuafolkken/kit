import { lane_handoff } from '#scripts/lane/lane-handoff'
import { lane_reap } from '#scripts/lane/lane-reap'
import { poll } from '#scripts/lib/poll'
import { MS_PER_SECOND } from '#scripts/lib/timeouts'
import { run_merge_collect } from '#scripts/run/merge/run-merge-collect'

// A `run:handoff fullrun` child in its lane has no `backlogrun` parent to collect it, so its merge was
// never recorded and its lane stayed open (joshuafolkken/kit#9336). This waits, detached, until the
// child and its detached ship are gone, then collects the merge through the parent's own path. Only a
// merged child is collected: any other ending is left as the child left it.

const SECONDS_PER_READ = 30
const INTERVAL_MS = SECONDS_PER_READ * MS_PER_SECOND
// Two idle reads in a row, so a child between its exit and the ship it detached is not read as gone.
const IDLE_READS = 2

type Sleeper = (duration_ms: number) => Promise<void>

// `is_child_running` reads the recorded pids and every process on the lane's child command line, so
// a child `lane:restart` or a cut's relaunch started, which no record names, keeps the wait going.
function is_busy(issue: string): boolean {
	return lane_reap.is_child_running(issue) || lane_handoff.is_ship_running(issue, process.cwd())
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

// Collected by issue, not by open lane: a `run:tidy` sweep may close the merged lane first, and it
// writes no `merge` event.
async function collect(issue: string, sleeper: Sleeper = poll.sleep): Promise<void> {
	await wait_idle(issue, sleeper)
	await run_merge_collect.collect_handed(issue)
}

const run_handoff_collect = { collect }

export { run_handoff_collect }
