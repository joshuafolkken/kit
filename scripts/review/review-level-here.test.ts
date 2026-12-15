import { beforeEach, describe, expect, it, vi } from 'vitest'
import { review_level_here } from './review-level-here'

const { read_changed_paths, read_size } = vi.hoisted(() => ({
	read_changed_paths: vi.fn<(is_staged: boolean) => Promise<Array<string>>>(),
	read_size: vi.fn<(paths: ReadonlyArray<string>) => Promise<number | undefined>>(),
}))

vi.mock('#scripts/git/changed-paths', () => ({ changed_paths: { read_changed_paths } }))
vi.mock('./review-size', () => ({ review_size: { read: read_size } }))

const SOURCE = 'scripts/review/review-level.ts'
const TINY_SIZE = 3
const LARGE_SIZE = 400

beforeEach(() => {
	read_changed_paths.mockReset()
	read_size.mockReset()
})

describe('review_level_here.is_low', () => {
	it('is low for a tiny change, read over the unstaged change', async () => {
		read_changed_paths.mockResolvedValue([SOURCE])
		read_size.mockResolvedValue(TINY_SIZE)

		await expect(review_level_here.is_low()).resolves.toBe(true)
		expect(read_changed_paths).toHaveBeenCalledWith(false)
		expect(read_size).toHaveBeenCalledWith([SOURCE], false)
	})

	it('is not low for a large source change', async () => {
		read_changed_paths.mockResolvedValue([SOURCE])
		read_size.mockResolvedValue(LARGE_SIZE)

		await expect(review_level_here.is_low()).resolves.toBe(false)
	})
})

describe('review_level_here.LOW_LINE', () => {
	it('names the no-review verdict', () => {
		expect(review_level_here.LOW_LINE).toBe('low: no review')
	})
})
