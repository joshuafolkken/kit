import { describe, expect, it, vi } from 'vitest'

// A worker thread enables the compile cache its starter handed it, and nothing for anything else.

const enable_compile_cache = vi.hoisted(() => vi.fn())
const CACHE = 'compile-cache-directory'

vi.mock('node:module', () => ({ enableCompileCache: enable_compile_cache }))

const { thread_compile_cache } = await import('./thread-compile-cache')

describe('thread_compile_cache.enable', () => {
	it('enables the directory a thread was handed', () => {
		thread_compile_cache.enable({ compile_cache: CACHE })

		expect(enable_compile_cache).toHaveBeenCalledWith(CACHE)
	})

	it.each([undefined, 0, {}, { compile_cache: undefined }, 'cache'])(
		'enables nothing for %j',
		(given) => {
			enable_compile_cache.mockClear()
			thread_compile_cache.enable(given)

			expect(enable_compile_cache).not.toHaveBeenCalled()
		},
	)
})
