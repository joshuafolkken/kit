import { run_event_stage } from '#scripts/run/event/run-event-stage'
import { describe, expect, it } from 'vitest'
import { run_board_setup_working } from './run-board-setup-working'

const { STAGE } = run_event_stage
const { is_working } = run_board_setup_working

describe('run_board_setup_working.is_working', () => {
	it('takes no stage as no work', () => {
		expect(is_working(undefined, true)).toBe(false)
	})

	it('takes a stage the session does not own as work, whatever the session', () => {
		const stages = [STAGE.PLANNING, STAGE.WATCHING]

		expect(stages.map((stage) => is_working(stage, false))).toStrictEqual([true, true])
	})

	it.each([STAGE.JUDGING, STAGE.SESSION])(
		'takes the session stage “%s” as work only while the session holds the carry',
		(stage) => {
			expect([is_working(stage, true), is_working(stage, undefined)]).toStrictEqual([true, true])
			expect(is_working(stage, false)).toBe(false)
		},
	)
})
