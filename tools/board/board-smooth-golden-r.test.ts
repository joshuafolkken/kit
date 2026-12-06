import { describe, expect, it } from 'vitest'
import { board_smooth_check_cli } from './board-smooth-check-cli'
import { board_smooth_golden_fixture } from './board-smooth-golden-fixture'

const { TIMEOUT_MS, scene_verdict } = board_smooth_golden_fixture
const { run } = board_smooth_check_cli

describe('board_smooth_golden — the demo event r (ROW)', () => {
	it(
		'moves every theme as recorded, smoothness on and off',
		async () => {
			expect(await scene_verdict('r', run)).toBeUndefined()
		},
		TIMEOUT_MS,
	)
})
