import { lane_registry } from '#scripts/lane/lane-registry'
import { lane_single_hold } from '#scripts/lane/lane-single-hold'
import { afterEach, expect, it, vi } from 'vitest'
import { run_board_read } from './run-board-read'
import { run_board_read_fixture } from './run-board-read-fixture'

const { CARRY, LANE_LIMIT, arrange, lane } = run_board_read_fixture
const WORKING = '3432'
const SINGLE = '3433'

afterEach(() => {
	vi.restoreAllMocks()
})

// joshuafolkken/kit#9242: the heading's count and the free lanes the drive starts with leave it out alike.
it('excludes a single run’s lane from the heading and the free lanes (ac-48096c0a, ac-ed3ce78e)', async () => {
	arrange({ kind: 'carried', carry: CARRY }, undefined)
	vi.mocked(lane_registry.list_lanes).mockResolvedValue([lane(WORKING), lane(SINGLE)])
	vi.spyOn(lane_single_hold, 'is_held').mockImplementation(
		(directory) => directory === lane(SINGLE).directory,
	)

	await expect(run_board_read.read_local()).resolves.toMatchObject({
		occupied_count: 1,
		occupied_lanes: [WORKING],
		free_lanes: LANE_LIMIT - 1,
	})
})
