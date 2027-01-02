import { buffered_process } from '#scripts/lib/buffered-process'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lint_rule_oxlint } from './lint-rule-oxlint'

// `josh lint:rule` on Oxlint: the rule's name is checked before a count is believed, because Oxlint
// reports 0 findings for a rule it does not run.

const ROOT = '/project'
const RULE = 'kit/no-measurement-comment'
const OTHER_RULE = 'no-debugger'
const FILE = 'scripts/a.ts'
const SPAN = { line: 3, column: 5 }
const VIOLATION = { file: FILE, ...SPAN, message: 'found' }
const PRINT_CONFIG = '--print-config'
const JSON_FORMAT = '--format=json'
const UNREADABLE = 'No files found to lint'

const run = vi.spyOn(buffered_process, 'run_buffered_direct')

function prints(...outputs: ReadonlyArray<string>): void {
	for (const output of outputs) {
		run.mockResolvedValueOnce({ output, exit_code: 1, elapsed_ms: 0 })
	}
}

function config_of(...rules: ReadonlyArray<string>): string {
	return JSON.stringify({ rules: Object.fromEntries(rules.map((rule) => [rule, 'deny'])) })
}

function report_of(...codes: ReadonlyArray<string | undefined>): string {
	const diagnostics = codes.map((code) => ({
		code,
		filename: FILE,
		message: VIOLATION.message,
		labels: [{ span: SPAN }],
	}))

	return JSON.stringify({ diagnostics })
}

beforeEach(() => {
	run.mockReset()
})

describe('lint_rule_oxlint.answer — a rule Oxlint runs', () => {
	it("keeps only the rule's findings", async () => {
		const report = report_of('kit(no-measurement-comment)', `eslint(${OTHER_RULE})`, undefined)

		prints(config_of(RULE, OTHER_RULE), report)

		await expect(lint_rule_oxlint.answer({ rule: RULE }, ROOT)).resolves.toStrictEqual({
			violations: [VIOLATION],
		})
	})

	it.each([
		[OTHER_RULE, OTHER_RULE, `eslint(${OTHER_RULE})`],
		['@typescript-eslint/no-shadow', 'typescript/no-shadow', 'typescript(no-shadow)'],
		['import-x/no-cycle', 'import/no-cycle', 'import(no-cycle)'],
		['jsx-a11y/alt-text', 'jsx_a11y/alt-text', 'jsx-a11y(alt-text)'],
	])('reads %s under the names Oxlint gives it', async (rule, configured, code) => {
		prints(config_of(configured), report_of(code))

		await expect(lint_rule_oxlint.answer({ rule }, ROOT)).resolves.toStrictEqual({
			violations: [VIOLATION],
		})
	})
})

describe('lint_rule_oxlint.answer — what Oxlint is asked', () => {
	it('lints the given paths under the given configuration, the whole tree by default', async () => {
		const config = 'tmp.config.ts'
		const denied = ['--deny', RULE]
		const configured = [...denied, '--config', config]

		prints(config_of(RULE), report_of(), config_of(RULE), report_of())
		await lint_rule_oxlint.answer({ rule: RULE, config, paths: [FILE] }, ROOT)
		await lint_rule_oxlint.answer({ rule: RULE }, ROOT)

		expect(run.mock.calls.map(([command]) => command.slice(2))).toStrictEqual([
			[PRINT_CONFIG, ...configured],
			[FILE, ...configured, JSON_FORMAT],
			[PRINT_CONFIG, ...denied],
			['.', ...denied, JSON_FORMAT],
		])
	})
})

describe('lint_rule_oxlint.answer — no answer', () => {
	it('names a rule Oxlint does not run, without linting', async () => {
		prints(config_of(OTHER_RULE))

		await expect(lint_rule_oxlint.answer({ rule: RULE }, ROOT)).resolves.toStrictEqual({
			failure: expect.stringContaining(`Oxlint does not run the rule "${RULE}"`),
		})
		expect(run).toHaveBeenCalledOnce()
	})

	it.each([
		['configuration', [UNREADABLE]],
		['report', [config_of(RULE), UNREADABLE]],
	])('fails with what oxlint printed when the %s is unreadable', async (_case, outputs) => {
		prints(...outputs)

		await expect(lint_rule_oxlint.answer({ rule: RULE }, ROOT)).resolves.toStrictEqual({
			failure: expect.stringContaining(UNREADABLE),
		})
	})
})
