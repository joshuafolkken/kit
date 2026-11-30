import { describe, expect, it } from 'vitest'
import { run_event_setup } from './run-event-setup'
import { run_event_stage } from './run-event-stage'

const { LANE_STAGE, STAGE } = run_event_stage

describe('run_event_stage', () => {
	it('names every stage with words of its own', () => {
		const words = [...Object.values(STAGE), ...Object.values(LANE_STAGE)]

		expect(new Set(words).size).toBe(words.length)
	})

	it('is the words the setup steps write a lane’s launch with, in its order', () => {
		const written = [
			run_event_setup.opening_lane('278'),
			run_event_setup.installing('278'),
			run_event_setup.dispatching('278'),
		]
		const stages = [LANE_STAGE.OPENING, LANE_STAGE.INSTALLING, LANE_STAGE.DISPATCHING]

		expect(written.map((text, index) => text.startsWith(`${stages[index] ?? ''} `))).toStrictEqual([
			true,
			true,
			true,
		])
	})

	it('is the stage words the setup steps re-export', () => {
		expect(run_event_setup.STAGE).toBe(STAGE)
	})
})
