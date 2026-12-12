import { spawnSync } from 'node:child_process'
import { PROBE_TIMEOUT_MS } from '#scripts/lib/timeouts'
import {
	PROCESS_ALIVE,
	PROCESS_NONE,
	PROCESS_UNKNOWN,
	type ProcessTrace,
} from '#scripts/run/liveness/run-liveness'
import { process_tools } from './process-tools'

const PROCESS_FOUND = 0
const PROCESS_NOT_FOUND = 1
const PGREP_COMMAND = 'pgrep'

// Three answers, not two: only pgrep's own "no match" exit is `none`. A pgrep that failed or hit its
// timeout never looked, and `run:liveness` answers `undetermined` for it rather than booking a live
// child as stopped. A pgrep that is not installed could never look, so it is refused by name.
function trace_of(pattern: string): ProcessTrace {
	const result = spawnSync(PGREP_COMMAND, ['-f', pattern], {
		encoding: 'utf8',
		timeout: PROBE_TIMEOUT_MS,
	})

	process_tools.throw_if_missing(PGREP_COMMAND, result.error)
	if (result.status === PROCESS_FOUND) return PROCESS_ALIVE

	return result.status === PROCESS_NOT_FOUND ? PROCESS_NONE : PROCESS_UNKNOWN
}

const lane_process_trace = { trace_of }

export { lane_process_trace }
