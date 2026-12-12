import { describe, it } from 'vitest'
import { run_board_motion_board_fixture } from './run-board-motion-board-fixture'
import { run_board_theme_registry } from './theme/run-board-theme-registry'

const { TIMEOUT_MS, VALUES, board_of, expect_motion } = run_board_motion_board_fixture
const BOARD = board_of(200, 50)

describe('run_board_motion_check — every theme on 200x50', () => {
	it.each(VALUES)(
		'%s keeps every motion rule in every scene',
		async (value) => {
			await expect_motion(BOARD, value, run_board_theme_registry.factory_of)
		},
		TIMEOUT_MS,
	)
})
