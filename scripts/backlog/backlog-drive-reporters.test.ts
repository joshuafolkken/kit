import { describe, expect, it } from 'vitest'
import type { HoldRecorder } from './backlog-drive-hold'
import { backlog_drive_idle } from './backlog-drive-idle'
import { backlog_drive_park_sweep } from './backlog-drive-park-sweep'
import { backlog_drive_paused } from './backlog-drive-paused'
import { backlog_drive_reporters } from './backlog-drive-reporters'

async function hold(): Promise<void> {
	await Promise.resolve()
}

const HOLDS: HoldRecorder = {
	hold,
	answering: (offer) => offer,
	end: hold,
}

describe('backlog_drive_reporters.reporters', () => {
	it('wires the production reports, the park sweep among them (joshuafolkken/kit#9485)', () => {
		expect(backlog_drive_reporters.reporters(HOLDS)).toStrictEqual({
			hold,
			idle: backlog_drive_idle.notify,
			parks: backlog_drive_park_sweep.sweep,
			shortfall: backlog_drive_idle.shortfall,
			paused: backlog_drive_paused.notify,
		})
	})
})
