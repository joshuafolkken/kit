import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { board_smooth_check_cli } from './board-smooth-check-cli'
import { board_smooth_golden } from './board-smooth-golden'

// The smooth motion's record: where each scene's is kept, the arguments that check or record it, and
// what a run that moved from it prints. The replays themselves: `board-smooth-golden-<scene>.test.ts`.

const { check_argv, golden_path, verdict } = board_smooth_golden
const FAILURE_EXIT_CODE = 2
// A directory the arguments name and nothing reads.
const DIRECTORY = 'records/'
const SAME_LINE =
	'wopr r          frames 1/1 bytes 1/1 close 0/0  boundaries EQUAL  saved: off SAME on SAME'
const DIFF_LINE =
	'skynet r        frames 1/1 bytes 1/1 close 0/0  boundaries EQUAL  saved: off SAME on DIFF'
const NEW_LINE =
	'ghost r         frames 1/1 bytes 1/1 close 0/0  boundaries EQUAL  saved: off NEW on NEW'
const PARTED_LINE =
	'magi r          frames 1/1 bytes 1/1 close 0/0  boundaries DIFFER 1 from 50 ms  saved: off SAME on SAME'
const SUMMARY_LINE = 'saved: on DIFF: 1 of 10 (skynet r)'

function test_file_of(scene: string): string {
	return fileURLToPath(new URL(`board-smooth-golden-${scene}.test.ts`, import.meta.url))
}

describe('board_smooth_golden — the scenes', () => {
	it('replays every scene the command checks in a test file of its own', () => {
		const missing = board_smooth_check_cli.SCENES.filter(
			(scene) => !existsSync(test_file_of(scene)),
		)

		expect(missing).toStrictEqual([])
	})
})

describe('board_smooth_golden.check_argv', () => {
	it('compares a scene against its record, or records it', () => {
		expect(check_argv('r', false, DIRECTORY)).toStrictEqual([
			'--scene',
			'r',
			'--against',
			golden_path('r', DIRECTORY),
		])
		expect(check_argv('idle', true, DIRECTORY)).toStrictEqual([
			'--scene',
			'idle',
			'--save',
			`${DIRECTORY}smooth-idle.json`,
		])
	})
})

describe('board_smooth_golden.verdict', () => {
	it('passes a run that exited 0 with every theme SAME', () => {
		expect(verdict('r', 0, [SAME_LINE, SUMMARY_LINE])).toBeUndefined()
	})

	it('names each theme that moved or is new, smoothness on or off, and how to record again', () => {
		const text = verdict('r', 0, [SAME_LINE, DIFF_LINE, NEW_LINE, SUMMARY_LINE]) ?? ''

		expect(text).toContain(
			`moved from tools/board/golden/smooth-r.json:\n${DIFF_LINE}\n${NEW_LINE}\n`,
		)
		expect(text).not.toContain(SAME_LINE)
		expect(text).not.toContain(SUMMARY_LINE)
		expect(text).toContain('--scene r --theme <theme> --cells')
		expect(text).toContain('BOARD_GOLDEN_UPDATE=1 pnpm josh test:unit')
	})

	it('names a theme whose smoothness on and off part at a tick', () => {
		expect(verdict('r', 1, [SAME_LINE, PARTED_LINE])).toContain(PARTED_LINE)
	})

	it('shows the whole output of a refused run, such as one with no record', () => {
		const refusal = 'board:smooth-check — ENOENT: no such file or directory'

		expect(verdict('r', FAILURE_EXIT_CODE, [refusal])).toContain(refusal)
	})
})
