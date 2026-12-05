import { durable_state_cap } from '#scripts/josh/durable-state-cap'
import { claude_lane_broker } from '#scripts/lane/claude-lane-broker'
import { poll } from '#scripts/lib/poll'
import { run_carry } from '#scripts/run/carry/run-carry'
import type { WakeContext } from './run-wake-describe'
import { run_wake_loop, type LoopPorts, type LoopStop } from './run-wake-loop'
import { run_wake_restart, type RestartPorts } from './run-wake-restart'

// The supervisor's whole life: the restarting loop (`run-wake-restart.ts`), with the Claude lanes
// brokered beside it.
//
// **The lanes are brokered for the supervisor's life, not one drive's**: a lane's ship asks for its
// reviewer or its relaunch whenever it gets there, a hand-back to a session included, and only this
// process holds the token those sessions sign in with (joshuafolkken/kit#3817, `claude-lane-broker.ts`).

interface SuperviseTarget {
	context: WakeContext
	ports: LoopPorts
	interval_ms: number
	note: (text: string) => void
}

// **The wake log is cut on every tick, not only by the prune**: the supervisor's detached sessions
// append to it for the run's whole life, and a prune pass may not come for days (joshuafolkken/kit#9420).
function capping(ports: LoopPorts, log_target: string): LoopPorts {
	return {
		...ports,
		refresh: () => {
			durable_state_cap.cap_log(log_target)
			ports.refresh?.()
		},
	}
}

function restart_ports(target: SuperviseTarget): RestartPorts {
	const { context, interval_ms } = target
	const ports = capping(target.ports, context.log_target)

	return {
		pass: async () => await run_wake_loop.run_loop(context.wake_target, ports, interval_ms),
		is_resumable: () => run_carry.read_carry(context.carry_target).kind === 'carried',
		pause: async () => {
			await poll.sleep(interval_ms)
		},
		note: target.note,
	}
}

async function supervise(target: SuperviseTarget): Promise<LoopStop> {
	return await claude_lane_broker.serve_during(
		async () => await run_wake_restart.supervise(restart_ports(target)),
	)
}

const run_wake_supervise = { supervise }

export { run_wake_supervise }
export type { SuperviseTarget }
