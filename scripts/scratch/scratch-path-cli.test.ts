import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { scratch_path_cli } from './scratch-path-cli'

const NAME = 'comment.md'
const CHECKOUT_PREFIX = 'scratch-path-cli-'
const create_directory = temporary_directory()

interface Captured {
	code: number
	out: Array<string>
	err: Array<string>
}

function run(argv: ReadonlyArray<string>, cwd: string): Captured {
	const out: Array<string> = []
	const error: Array<string> = []
	const code = scratch_path_cli.run(argv, {
		cwd,
		write: (line) => {
			out.push(line)
		},
		error: (line) => {
			error.push(line)
		},
	})

	return { code, out, err: error }
}

describe('josh scratch:path', () => {
	it('prints a fresh path ending in the asked name, a different one each call', () => {
		const cwd = create_directory(CHECKOUT_PREFIX)
		const first = run([NAME], cwd)
		const second = run([NAME], cwd)

		expect(first.code).toBe(0)
		expect(path.basename(first.out[0] ?? '')).toBe(NAME)
		expect(first.out[0]).not.toBe(second.out[0])
	})

	it.each([[[]], [['../x.md']], [['a.md', 'b.md']]])('refuses %j with the usage', (argv) => {
		const cwd = create_directory(CHECKOUT_PREFIX)
		const result = run(argv, cwd)

		expect(result.code).toBe(1)
		expect(result.out).toStrictEqual([])
		expect(result.err[0]).toContain('Usage: josh scratch:path')
	})
})
