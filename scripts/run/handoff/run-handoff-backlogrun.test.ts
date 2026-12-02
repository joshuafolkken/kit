import { execa } from 'execa'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_handoff_backlogrun } from './run-handoff-backlogrun'

vi.mock('execa', () => ({ execa: vi.fn() }))

afterEach(() => {
	vi.mocked(execa).mockReset()
})

function exits_with(exit_code: number | undefined): void {
	// eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- execa's result type is not constructible here
	vi.mocked(execa).mockResolvedValue({ exitCode: exit_code } as never)
}

describe('run_handoff_backlogrun.josh_backlogrun', () => {
	it('runs josh backlogrun with the arguments and returns its exit code', async () => {
		exits_with(0)

		expect(await run_handoff_backlogrun.josh_backlogrun(['--once'])).toBe(0)
		expect(execa).toHaveBeenCalledWith('pnpm', ['josh', 'backlogrun', '--once'], {
			stdio: 'inherit',
			reject: false,
		})
	})

	it('reports a failure when the command names no exit code', async () => {
		exits_with(undefined)

		expect(await run_handoff_backlogrun.josh_backlogrun([])).toBe(1)
	})
})
