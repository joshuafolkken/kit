import { core_weights } from '#scripts/gate/core-weights'
import { LINT_RULE_WORKERS } from '#scripts/josh/josh-command-types'
import { LINT_COMMANDS } from '#scripts/josh/josh-commands-lint'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { lint_rule_arguments } from './lint-rule-arguments'
import { linter_choice } from './linter-choice'

// joshuafolkken/kit#9854: a `--paths` run claims the workers it runs, not the whole-tree run's.

const RULE = 'kit/no-measurement-comment'

describe('lint_rule_arguments.argument_workers — the workers a lint:rule run takes', () => {
	it.each([
		['the whole tree', [RULE], LINT_RULE_WORKERS],
		['one path', [RULE, '--paths', 'a.ts'], 1],
		['many paths', [RULE, '--paths', 'a.ts', 'b.ts', 'c.ts'], LINT_RULE_WORKERS],
		['invalid arguments', ['--paths', 'a.ts'], LINT_RULE_WORKERS],
	])('takes the right count for %s', (_label, command_arguments, expected) => {
		expect(lint_rule_arguments.argument_workers(command_arguments)).toBe(expected)
	})
})

describe('LINT_COMMANDS lint:rule — the claim follows the workers', () => {
	const { memory_mb, core_weight } = LINT_COMMANDS['lint:rule'] ?? {}

	afterEach(() => {
		vi.restoreAllMocks()
	})

	it.each([[[RULE]], [[RULE, '--paths', 'a.ts']]])(
		'claims the cores and memory of one Oxlint run for %j',
		(command_arguments) => {
			vi.spyOn(linter_choice, 'uses_oxlint').mockReturnValue(true)

			expect(typeof memory_mb === 'function' && memory_mb(command_arguments)).toBe(
				core_weights.MEMORY_MB.oxlint,
			)
			expect(typeof core_weight === 'function' && core_weight(command_arguments)).toBe(
				core_weights.CORE_WEIGHTS.oxlint,
			)
		},
	)

	it.each([
		[[RULE], LINT_RULE_WORKERS],
		[[RULE, '--paths', 'a.ts'], 1],
	])('claims %j at %i eslint workers', (command_arguments, count) => {
		vi.spyOn(linter_choice, 'uses_oxlint').mockReturnValue(false)

		expect(typeof memory_mb === 'function' && memory_mb(command_arguments)).toBe(
			count * core_weights.MEMORY_MB.eslint_scan,
		)
		expect(typeof core_weight === 'function' && core_weight(command_arguments)).toBe(
			count * core_weights.CORE_WEIGHTS.eslint_scan,
		)
	})
})

describe('lint_rule_arguments.parse_arguments — the rule and its options', () => {
	it('reads the rule, its config, output and every path', () => {
		const parsed = lint_rule_arguments.parse_arguments([
			RULE,
			'--config',
			'c.js',
			'--output',
			'o.txt',
			'--paths',
			'a.ts',
			'b.ts',
		])

		expect(parsed).toEqual({ rule: RULE, config: 'c.js', output: 'o.txt', paths: ['a.ts', 'b.ts'] })
	})

	it.each([[[]], [['--paths']], [[RULE, '--paths']], [[RULE, '--config', 'a', 'b']]])(
		'refuses %j',
		(command_arguments) => {
			expect(lint_rule_arguments.parse_arguments(command_arguments)).toBeUndefined()
		},
	)
})
