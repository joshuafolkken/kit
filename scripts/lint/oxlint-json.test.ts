import { buffered_process } from '#scripts/lib/buffered-process'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { oxlint_json } from './oxlint-json'

const ROOT = '/project'
const CONFIG_ERROR = 'Failed to parse oxlint configuration file.'
const DIAGNOSTIC = {
	code: 'eslint(complexity)',
	filename: 'scripts/a.ts',
	message: 'found',
	labels: [{ span: { line: 3, column: 5 } }],
}

const run = vi.spyOn(buffered_process, 'run_buffered_direct')

function prints(output: string): void {
	run.mockResolvedValueOnce({ output, exit_code: 1, elapsed_ms: 0 })
}

beforeEach(() => {
	run.mockReset()
})

describe('oxlint_json', () => {
	it('asks for the findings as JSON and hands them back', async () => {
		prints(JSON.stringify({ diagnostics: [DIAGNOSTIC] }))
		const { value } = await oxlint_json.diagnostics(['scripts'], ROOT)

		expect(value).toStrictEqual([DIAGNOSTIC])
		expect(run).toHaveBeenCalledWith(['exec', 'oxlint', 'scripts', '--format=json'], { cwd: ROOT })
	})

	it('keeps the text Oxlint printed when it is not the JSON asked for', async () => {
		prints(CONFIG_ERROR)

		await expect(oxlint_json.diagnostics([], ROOT)).resolves.toStrictEqual({
			output: CONFIG_ERROR,
			value: undefined,
		})
	})

	it('reads another shape by the schema it is given', async () => {
		prints(JSON.stringify({ rules: { complexity: 'deny' } }))
		const schema = z.object({ rules: z.record(z.string(), z.string()) })
		const { value } = await oxlint_json.read(['--print-config'], ROOT, schema)

		expect(value).toStrictEqual({ rules: { complexity: 'deny' } })
	})
})
