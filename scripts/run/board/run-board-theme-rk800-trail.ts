import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'

// The rk800 theme's afterimages through the reconstruction: the earlier places of the panel's
// replayed figure (`run-board-theme-rk800-recon.ts`), left as dimmer outlines while the head
// rewinds.
//
// Source (video JASyd9kQqnM, The Hostage): the replayed figure standing doubled, 226 to 237 s and
// 354 to 372 s. Chosen, the source not giving it: how far apart the places stand.

const { RGB } = run_board_theme_rk800_data
const { ink, mix } = run_board_theme_rk800_parts

// The figure's earlier places behind a rewind: how many stand and how far apart, and how far the
// nearest is taken to the night, each farther one that much more.
const TRAIL = { count: 4, step: 3, dim: 0.35, fade: 0.15 }

// An earlier place: how many steps back it is (1 the nearest), its columns from the place now, and
// its ink.
interface Step {
	rank: number
	shift: number
	style: string
}

// The figure's earlier places behind a rewind, to its right, the farthest first and dimmest.
function steps(): Array<Step> {
	const { count, step } = TRAIL

	return Array.from({ length: count }, (_, index) => {
		const rank = count - index
		const dim = 1 - TRAIL.dim - index * TRAIL.fade

		return { rank, shift: rank * step, style: ink(mix(RGB.white, RGB.night, dim)) }
	})
}

const run_board_theme_rk800_trail = { steps }

export { run_board_theme_rk800_trail }
export type { Step }
