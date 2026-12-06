import { fileURLToPath } from 'node:url'
import type { Scene } from '#scripts/run/board/run-board-motion-fixture'
import { board_golden } from './board-golden'

// The smooth motion's record: per scene, every theme's `josh board:smooth-check` run — smoothness off
// and on, its default seconds on the live board — saved as `--save` keeps it, a hash of every write and
// when. A run that writes a byte otherwise, or at another moment, fails the unit tests: the motion
// between the ticks, which the look goldens (smoothness off, the opening alone) do not pin. One test file
// a scene (`board-smooth-golden-<scene>.test.ts`), so the shards run the scenes side by side.

const GOLDEN_DIRECTORY = fileURLToPath(new URL('golden/', import.meta.url))
// A theme × scene's line against the record: `<theme> <scene> … saved: off <verdict> on <verdict>`.
const SAVED = /saved: off (?<off>\w+) on (?<on>\w+)$/u
const SAME = 'SAME'
const BOUNDARIES_DIFFER = 'boundaries DIFFER'
const TESTS = 'tools/board/board-smooth-golden'
// The records' directory as a message names it, from the repository root.
const RECORDS = 'tools/board/golden/'

// The directory defaults to `tools/board/golden/`; a test passes another.
function golden_path(scene: Scene, directory = GOLDEN_DIRECTORY): string {
	return `${directory}smooth-${scene}.json`
}

// The `board:smooth-check` arguments of `scene`'s run: compared against its record, or recording it.
function check_argv(scene: Scene, is_update: boolean, directory?: string): Array<string> {
	const mode = is_update ? '--save' : '--against'

	return ['--scene', scene, mode, golden_path(scene, directory)]
}

// A theme × scene line that moved from its record, or whose smoothness on and off part at a tick.
function is_changed(line: string): boolean {
	const saved = SAVED.exec(line)?.groups

	if (line.includes(BOUNDARIES_DIFFER)) return true

	return saved !== undefined && (saved['off'] !== SAME || saved['on'] !== SAME)
}

function hint_of(scene: Scene): string {
	return [
		`The record holds hashes, not cells: see the motion (board-theme SKILL.md → "4. Show it"); where smoothness on and off part at a tick: pnpm josh board:smooth-check --scene ${scene} --theme <theme> --cells.`,
		`An intended motion change: record again in this PR — ${board_golden.UPDATE_VARIABLE}=1 pnpm josh test:unit ${TESTS} — and commit ${RECORDS}.`,
	].join('\n')
}

// Undefined where the run exited 0 with every theme SAME on and off; else the lines that moved (or the
// whole output, where none is named), where to look and how to record again.
function verdict(scene: Scene, code: number, lines: ReadonlyArray<string>): string | undefined {
	const changed = lines.filter((line) => is_changed(line))

	if (code === 0 && changed.length === 0) return undefined
	const shown = changed.length === 0 ? lines : changed
	const heading = `board:smooth-check — ${scene} moved from ${golden_path(scene, RECORDS)}:`

	return `${heading}\n${shown.join('\n')}\n${hint_of(scene)}\n`
}

const board_smooth_golden = { check_argv, golden_path, verdict }

export { board_smooth_golden }
