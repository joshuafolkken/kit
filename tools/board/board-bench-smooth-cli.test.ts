import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { board_bench_smooth_cli } from './board-bench-smooth-cli'

// `josh board:bench --smooth`: a heading, each theme's cold first frame, a line a pair — smoothness on,
// then off — and the load after; `--reverse` times the pairs the other way round, `--save` keeps them.

const HEAVY_TIMEOUT_MS = 120_000
const PICK = ['--smooth', '--theme', 'none', '--scene', 'idle', '--size', '80x24', '--seconds', '1']

async function ran(argv: ReadonlyArray<string>): Promise<{ code: number; lines: Array<string> }> {
	const lines: Array<string> = []
	const code = await board_bench_smooth_cli.run(argv, (text) => {
		lines.push(text)
	})

	return { code, lines }
}

describe('board_bench_smooth_cli.run', () => {
	it('prints the usage and the themes for a choice it does not know', async () => {
		const { code, lines } = await ran(['--smooth', '--seconds', '0'])

		expect(code).toBe(2)
		expect(lines[0]).toMatch(/^Usage: josh board:bench --smooth/u)
		expect(lines[0]).toContain('themes: ')
	})

	it(
		'times each pair, on then off, between a heading and the load after',
		async () => {
			const { code, lines } = await ran(PICK)

			expect(code).toBe(0)
			expect(lines[0]).toMatch(/^board:bench --smooth · 1 s a scene · forward · load /u)
			expect(lines[1]).toMatch(/^cold none 80x24 {2}first \d+\.\d{2} ms/u)
			expect(
				lines.slice(2, 4).map((line) => line.split(/\s+/u).slice(0, 4).join(' ')),
			).toStrictEqual(['none 80x24 idle on', 'none 80x24 idle off'])
			expect(lines.at(-1)).toMatch(/^load after /u)
		},
		HEAVY_TIMEOUT_MS,
	)
})

describe('board_bench_smooth_cli.run --reverse --save', () => {
	it(
		'times the pairs in reverse and saves every pair’s figures',
		async () => {
			const directory = await mkdtemp(path.join(tmpdir(), 'bench-smooth-'))
			const file = path.join(directory, 'saved.json')

			try {
				const { lines } = await ran([...PICK, '--reverse', '--save', file])
				const saved = JSON.parse(await readFile(file, 'utf8')) as {
					results: Array<{ mode: string }>
				}

				expect(lines[0]).toContain('· reversed ·')
				expect(saved.results.map(({ mode }) => mode)).toStrictEqual(['off', 'on'])
			} finally {
				await rm(directory, { recursive: true, force: true })
			}
		},
		HEAVY_TIMEOUT_MS,
	)
})
