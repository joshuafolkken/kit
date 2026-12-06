import type { Scene } from '#scripts/run/board/run-board-motion-fixture'
import { vi } from 'vitest'
import { board_golden } from './board-golden'
import { board_smooth_golden } from './board-smooth-golden'

// A scene's smooth motion, every theme, replayed as `josh board:smooth-check` replays it and compared
// with its record (`board-smooth-golden.ts`); `BOARD_GOLDEN_UPDATE=1` records it again. Colour is fixed
// as the command fixes it; the unit suite blanks `JOSH_BOARD_MAX_FPS` and pins `TZ`, so the record is
// the default frame ceiling's on any machine.

// Every theme in the scene, smoothness on and off, the command's default seconds on the live board.
const TIMEOUT_MS = 120_000

// The command's `run` (`board_smooth_check_cli.run`), handed in by the test: the command's entry carries
// a main guard, so no module but a test imports it (`scripts/build/main-guard-boundary.test.ts`).
type CheckRun = (argv: ReadonlyArray<string>, write: (text: string) => void) => Promise<number>

// `scene` checked against its record, or recorded: undefined where it moved as recorded, else why not.
async function scene_verdict(scene: Scene, run: CheckRun): Promise<string | undefined> {
	const lines: Array<string> = []
	const argv = board_smooth_golden.check_argv(scene, board_golden.is_update(process.env))

	vi.stubEnv('FORCE_COLOR', '3')
	vi.stubEnv('NO_COLOR', undefined)

	try {
		const code = await run(argv, (text) => {
			lines.push(text)
		})

		return board_smooth_golden.verdict(scene, code, lines)
	} finally {
		vi.unstubAllEnvs()
	}
}

const board_smooth_golden_fixture = { TIMEOUT_MS, scene_verdict }

export { board_smooth_golden_fixture }
