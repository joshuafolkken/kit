import { machine_capacity, type MachineSample } from '#scripts/gate/machine-capacity'
import { MS_PER_SECOND } from '#scripts/lib/timeouts'
import { run_board_machine_line, type MachineGauges } from './run-board-machine-line'

// The machine line of `run:board`: whether a quiet run is stuck or only slow on a machine that has
// run out of room. This file reads the gauges; `run-board-machine-line.ts` draws them.
//
// **The reading is the gate's own** (`machine-capacity.ts`), so the board shows what the core budget
// admits against. 💪 is the busy share of the CPU between two samples; 🧠 the kernel's memory pressure,
// never a GB figure that would disagree with Activity Monitor's "memory used"; 💾 how fast pages are
// swapped, never how much swap is held — macOS grows its swap files, so a usage share reads near 100%
// and the amount itself does no harm. A figure that needs two samples is not drawn on the first, and a
// figure that could not be read is not drawn at all.

const { PERCENT } = run_board_machine_line

// One sample and the moment it was taken, so a rate is over the time that really passed.
interface MachineMark {
	sample: MachineSample
	at_ms: number
}

function cpu_percent(before: MachineMark | undefined, after: MachineMark): number | undefined {
	if (before === undefined) return undefined

	const share = machine_capacity.busy_share_between(before.sample.cpu, after.sample.cpu)

	return share === undefined ? undefined : share * PERCENT
}

function memory_percent(sample: MachineSample): number | undefined {
	const { available_mb } = sample.memory

	return available_mb === undefined
		? undefined
		: PERCENT - (available_mb / sample.total_mb) * PERCENT
}

function swap_rate(before: MachineMark | undefined, after: MachineMark): number | undefined {
	if (before === undefined) return undefined

	const swapped = machine_capacity.swapped_between(
		before.sample.memory.swapped_mb,
		after.sample.memory.swapped_mb,
	)
	const seconds = (after.at_ms - before.at_ms) / MS_PER_SECOND

	return swapped === undefined || seconds <= 0 ? undefined : swapped / seconds
}

function gauges_of(before: MachineMark | undefined, after: MachineMark): MachineGauges {
	return {
		cpu_percent: cpu_percent(before, after),
		memory_percent: memory_percent(after.sample),
		swap_mb_per_s: swap_rate(before, after),
		memory_pressure: after.sample.memory.pressure_level,
	}
}

const run_board_machine = { ...run_board_machine_line, gauges_of }

export { run_board_machine }
export type { MachineMark }

export { type Alert, type MachineGauges } from './run-board-machine-line'
