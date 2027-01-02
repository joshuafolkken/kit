import { buffered_process } from '#scripts/lib/buffered-process'
import { SUITE_TIMEOUT_MS } from '#scripts/lib/timeouts'
import { eslint_heap } from '#scripts/lint/eslint-heap'
import { linter_choice } from '#scripts/lint/linter-choice'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { refactor_lint } from './refactor-lint'

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }))

vi.mock('execa', () => ({ execa: execute }))

const ROOT = '/repo'
const FILES = ['scripts/a.ts']
const STDERR = 'ESLint configuration failed'
const SPAWN_ERROR = 'spawn eslint ENOENT'
const FUNCTION_LINES = 'max-lines-per-function'

beforeEach(() => {
	vi.resetAllMocks()
})

afterEach(() => {
	vi.unstubAllEnvs()
	vi.restoreAllMocks()
})

describe('refactor lint heap', () => {
	it.each([undefined, '--trace-warnings', '--max-old-space-size=4096'])(
		'passes the shared heap to ESLint with options %s (ac-c8c6f65c)',
		async (options) => {
			vi.stubEnv('NODE_OPTIONS', options)
			const environment = { NODE_OPTIONS: eslint_heap.with_heap(options) }

			vi.spyOn(eslint_heap, 'environment').mockReturnValue(environment)
			execute.mockResolvedValue({ stdout: '[]', stderr: '', failed: false, exitCode: 0 })

			await refactor_lint.scan_categories(FILES, ROOT)
			expect(execute).toHaveBeenCalledWith(
				expect.any(String),
				expect.any(Array),
				expect.objectContaining({ env: environment, extendEnv: false }),
			)
		},
	)
})

describe('refactor lint execution', () => {
	it('does not spawn ESLint for an empty scope', async () => {
		expect(await refactor_lint.scan_categories([], ROOT)).toHaveLength(
			refactor_lint.CATEGORIES.length,
		)
		expect(execute).not.toHaveBeenCalled()
	})

	it('accepts lint findings with exit code one and preserves their locations', async () => {
		const stdout = JSON.stringify([
			{ filePath: '/repo/scripts/a.ts', messages: [{ ruleId: FUNCTION_LINES, line: 1 }] },
		])

		execute.mockResolvedValue({ stdout, stderr: '', failed: true, exitCode: 1 })
		const categories = await refactor_lint.scan_categories(FILES, ROOT)

		expect(categories[0]?.candidates).toStrictEqual([
			{ location: 'scripts/a.ts:1', rule: FUNCTION_LINES },
		])
		expect(execute).toHaveBeenCalledWith(
			expect.any(String),
			['exec', 'eslint', '--format', 'json', ...FILES],
			expect.objectContaining({ cwd: ROOT, timeout: SUITE_TIMEOUT_MS, stderr: 'pipe' }),
		)
	})
})

describe('refactor lint execution failures', () => {
	it('preserves startup failures', async () => {
		execute.mockRejectedValue(new Error(SPAWN_ERROR))

		await expect(refactor_lint.scan_categories(FILES, ROOT)).rejects.toThrow('ENOENT')
	})

	it('preserves timeout evidence even if stdout contains valid JSON', async () => {
		execute.mockResolvedValue({
			stdout: '[]',
			stderr: '',
			failed: true,
			timedOut: true,
			exitCode: 1,
			message: 'Command timed out after 180000 milliseconds: eslint',
		})

		await expect(refactor_lint.scan_categories(FILES, ROOT)).rejects.toThrow('timed out')
	})

	it('preserves ESLint execution failures and stderr', async () => {
		execute.mockResolvedValue({ failed: true, exitCode: 2, stderr: STDERR })

		await expect(refactor_lint.scan_categories(FILES, ROOT)).rejects.toThrow(STDERR)
	})

	it('preserves the operating system error of a failed non-rejecting spawn', async () => {
		execute.mockResolvedValue({
			failed: true,
			code: 'ENOENT',
			originalMessage: SPAWN_ERROR,
		})

		await expect(refactor_lint.scan_categories(FILES, ROOT)).rejects.toThrow(SPAWN_ERROR)
	})

	it.each(['not json', '{}'])('diagnoses invalid output %s with stderr', async (stdout) => {
		execute.mockResolvedValue({ stdout, stderr: STDERR, failed: false, exitCode: 0 })

		await expect(refactor_lint.scan_categories(FILES, ROOT)).rejects.toThrow(
			`Invalid ESLint JSON output: ${stdout}\n${STDERR}`,
		)
	})
})

function oxlint_reports(output: string): MockInstance {
	const result = { exit_code: 1, elapsed_ms: 0, output }

	vi.spyOn(linter_choice, 'uses_oxlint').mockReturnValue(true)

	return vi.spyOn(buffered_process, 'run_buffered_direct').mockResolvedValue(result)
}

describe('refactor lint execution through Oxlint', () => {
	it.each(
		refactor_lint.CATEGORIES.flatMap(({ key, oxlint_codes }) =>
			oxlint_codes.map((code) => ({ key, code })),
		),
	)('files $code under $key', async ({ key, code }) => {
		const labels = [{ span: { line: 7, column: 1 } }]
		const diagnostic = { code, filename: FILES[0], message: 'found', labels }

		oxlint_reports(JSON.stringify({ diagnostics: [diagnostic] }))
		const categories = await refactor_lint.scan_categories(FILES, ROOT)
		const found = categories.filter(({ candidates }) => candidates.length > 0)

		expect(found.map((category) => [category.key, category.candidates])).toStrictEqual([
			[key, [{ location: 'scripts/a.ts:7', rule: code }]],
		])
		expect(execute).not.toHaveBeenCalled()
	})

	it('names an Oxlint code for every rule of every category', () => {
		for (const { rules, oxlint_codes } of refactor_lint.CATEGORIES) {
			expect(oxlint_codes).toHaveLength(rules.length)
		}
	})

	it('refuses a report it cannot read rather than answering clean', async () => {
		oxlint_reports('Failed to parse oxlint configuration file.')

		await expect(refactor_lint.scan_categories(FILES, ROOT)).rejects.toThrow(
			'Invalid Oxlint JSON output: Failed to parse',
		)
	})

	it('runs no linter for an empty scope', async () => {
		const run = oxlint_reports('')

		await refactor_lint.scan_categories([], ROOT)
		expect(run).not.toHaveBeenCalled()
	})
})

describe('refactor lint interrupted execution', () => {
	it.each([{ isCanceled: true }, { isMaxBuffer: true }, { isTerminated: true }])(
		'rejects interrupted execution with exit one: %j',
		async (failure) => {
			execute.mockResolvedValue({ stdout: '[]', stderr: '', failed: true, exitCode: 1, ...failure })

			await expect(refactor_lint.scan_categories(FILES, ROOT)).rejects.toThrow(
				'ESLint execution failed',
			)
		},
	)
})
