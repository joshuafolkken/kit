import { review_interaction } from '#scripts/review/review-interaction'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { wip_verdict_interaction } from './wip-verdict-interaction'

afterEach(() => {
	vi.restoreAllMocks()
})

describe('wip_verdict_interaction.is_due', () => {
	it.each([
		['missing', true],
		['ok', false],
		['not-required', false],
	] as const)('reads pending %s as due %s', async (status, is_due) => {
		vi.spyOn(review_interaction, 'pending').mockResolvedValue(status)

		await expect(wip_verdict_interaction.is_due()).resolves.toBe(is_due)
	})
})
