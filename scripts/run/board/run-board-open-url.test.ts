import { describe, expect, it, vi } from 'vitest'
import { run_board_open_url } from './run-board-open-url'

// How a board on a terminal opens a link a click lands on: in the person's browser, a failure to start
// one leaving the board as it was.

const opened = vi.hoisted(() => vi.fn<(url: string) => Promise<unknown>>())

vi.mock('open', () => ({ default: opened }))

const URL_TEXT = 'https://github.com/joshuafolkken/kit/issues/9182'

describe('run_board_open_url.open_url', () => {
	it('opens the link in the browser', async () => {
		opened.mockResolvedValueOnce(undefined)

		await run_board_open_url.open_url(URL_TEXT)

		expect(opened).toHaveBeenCalledWith(URL_TEXT)
	})

	it('does nothing more where no browser starts', async () => {
		opened.mockRejectedValueOnce(new Error('no browser'))

		await expect(run_board_open_url.open_url(URL_TEXT)).resolves.toBeUndefined()
	})
})
