import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { board_smooth_check_cli } from './board-smooth-check-cli'

// `josh board:smooth-check` on a short replay: a line per theme × scene and the summary, a run saved
// and compared SAME against itself, and a refusal for an unknown theme or a saved run of other seconds.

const FAILURE_EXIT_CODE = 2
const TIMEOUT_MS = 60_000
const NONE_IDLE = ['--theme', 'none', '--scene', 'idle', '--seconds', '1']

interface Checked {
	code: number
	lines: Array<string>
}

async function checked(argv: ReadonlyArray<string>): Promise<Checked> {
	const lines: Array<string> = []
	const code = await board_smooth_check_cli.run(argv, (text) => {
		lines.push(text)
	})

	return { code, lines }
}

// `argv` run after a run of `NONE_IDLE` saved, `--against` that saved run added.
async function against_saved(argv: ReadonlyArray<string>): Promise<Checked> {
	const directory = await mkdtemp(path.join(tmpdir(), 'board-smooth-cli-'))
	const saved = path.join(directory, 'saved.json')

	try {
		await checked([...NONE_IDLE, '--save', saved])

		return await checked([...argv, '--against', saved])
	} finally {
		await rm(directory, { recursive: true, force: true })
	}
}

beforeEach(() => {
	vi.stubEnv('FORCE_COLOR', '3')
})

afterEach(() => {
	vi.unstubAllEnvs()
})

describe('board_smooth_check_cli.run', () => {
	it(
		'prints a line per theme × scene and the summary, and exits 0 where nothing differs',
		async () => {
			const { code, lines } = await checked(NONE_IDLE)

			expect(code).toBe(0)
			expect(lines.some((line) => line.startsWith('none idle'))).toBe(true)
			expect(lines).toContain('boundaries differ: 0 of 1')
		},
		TIMEOUT_MS,
	)

	it('refuses a theme or scene it does not know', async () => {
		const { code, lines } = await checked(['--theme', 'nope'])

		expect(code).toBe(FAILURE_EXIT_CODE)
		expect(lines.join('\n')).toContain('Usage: josh board:smooth-check')
	})
})

describe('board_smooth_check_cli.run --against', () => {
	it(
		'says SAME against a saved run of itself',
		async () => {
			const { code, lines } = await against_saved(NONE_IDLE)

			expect(code).toBe(0)
			expect(lines.join('\n')).toContain('saved: off SAME on SAME')
		},
		TIMEOUT_MS,
	)

	it(
		'refuses a saved run of other seconds a scene',
		async () => {
			const { code, lines } = await against_saved([...NONE_IDLE, '--seconds', '2'])

			expect(code).toBe(FAILURE_EXIT_CODE)
			expect(lines.join('\n')).toContain('holds no run of 2 s a scene')
		},
		TIMEOUT_MS,
	)
})
