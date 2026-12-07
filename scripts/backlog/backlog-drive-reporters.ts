import type { DrivePorts } from './backlog-drive'
import type { HoldRecorder } from './backlog-drive-hold'
import { backlog_drive_idle } from './backlog-drive-idle'
import { backlog_drive_park_sweep } from './backlog-drive-park-sweep'
import { backlog_drive_paused } from './backlog-drive-paused'

type ReportPorts = Pick<DrivePorts, 'hold' | 'idle' | 'parks' | 'shortfall' | 'paused'>

// The reports an offered pass leaves in production: why it started nothing, the idle, park and paused
// notices (`backlog-drive-cli.ts`).
function reporters(holds: HoldRecorder): ReportPorts {
	return {
		hold: holds.hold,
		idle: backlog_drive_idle.notify,
		parks: backlog_drive_park_sweep.sweep,
		shortfall: backlog_drive_idle.shortfall,
		paused: backlog_drive_paused.notify,
	}
}

const backlog_drive_reporters = { reporters }

export type { ReportPorts }
export { backlog_drive_reporters }
