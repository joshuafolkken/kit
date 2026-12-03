import { describe, expect, it } from 'vitest'
import { board_bench_cli } from './board-bench-cli'

// `josh board:bench` on the smallest pane: every frame kind's line, and the frames' hash the same on
// every run, so a change that keeps the frames byte-identical keeps it.

const SMALL = [
	'--columns',
	'80',
	'--rows',
	'24',
	'--frames',
	'3',
	'--ticks',
	'2',
	'--switches',
	'1',
]
const FAILURE_EXIT_CODE = 2
const TIMEOUT_MS = 60_000

function bench(argv: ReadonlyArray<string>): { code: number; lines: Array<string> } {
	const lines: Array<string> = []
	const code = board_bench_cli.run(argv, (text) => {
		lines.push(text)
	})

	return { code, lines }
}

function hashes(lines: ReadonlyArray<string>): Array<string> {
	return lines.filter((line) => line.startsWith('hash '))
}

describe('board_bench_cli.run', () => {
	it(
		'prints each frame kind and the same hashes on every run',
		() => {
			const first = bench([...SMALL, '--theme', 'wopr'])
			const second = bench([...SMALL, '--theme', 'wopr'])
			const labels = first.lines.map((line) => line.split(/\s{2,}/u, 1)[0])

			expect(first.code).toBe(0)
			expect(labels).toEqual(
				expect.arrayContaining(['turn wopr', 'turn all', 'switch', 'tick idle', 'tick change']),
			)
			expect(hashes(second.lines)).toEqual(hashes(first.lines))
		},
		TIMEOUT_MS,
	)

	it('refuses a board the stress fixture does not hold', () => {
		const { code, lines } = bench(['--columns', '81'])

		expect(code).toBe(FAILURE_EXIT_CODE)
		expect(lines.join('\n')).toContain('Usage: josh board:bench')
	})
})
