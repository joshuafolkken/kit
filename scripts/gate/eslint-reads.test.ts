import { describe, expect, it, vi } from 'vitest'
import { eslint_reads } from './eslint-reads'

// joshuafolkken/kit#9492: eslint answers which paths it lints; any doubt keeps a path an input.

const SOURCE = 'scripts/thing.ts'

function resolver_answering(answer: () => Promise<unknown>): {
	calculateConfigForFile: () => Promise<unknown>
} {
	return { calculateConfigForFile: answer }
}

describe('eslint_reads.is_input_in', () => {
	it('counts a path eslint configures and leaves out one it does not', async () => {
		const resolver = resolver_answering(async () => ({ rules: {} }))
		const none = resolver_answering(async () => undefined)

		await expect(eslint_reads.is_input_in(SOURCE, '/root-a', async () => resolver)).resolves.toBe(
			true,
		)
		await expect(eslint_reads.is_input_in(SOURCE, '/root-b', async () => none)).resolves.toBe(false)
	})

	it('keeps a path an input when eslint throws or cannot be loaded', async () => {
		const throwing = resolver_answering(async () => {
			throw new Error('broken config')
		})

		await expect(eslint_reads.is_input_in(SOURCE, '/root-c', async () => throwing)).resolves.toBe(
			true,
		)
		await expect(eslint_reads.is_input_in(SOURCE, '/root-d', async () => undefined)).resolves.toBe(
			true,
		)
	})

	it('loads the resolver once per root', async () => {
		const load = vi.fn(async () => resolver_answering(async () => undefined))

		await eslint_reads.is_input_in(SOURCE, '/root-e', load)
		await eslint_reads.is_input_in('scripts/other.ts', '/root-e', load)

		expect(load).toHaveBeenCalledTimes(1)
	})
})
