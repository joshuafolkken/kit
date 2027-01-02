import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { core_weights } from '#scripts/gate/core-weights'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { linter_choice } from './linter-choice'

const make_directory = temporary_directory()
const ESLINT_CONFIG = 'eslint.config.js'
const OXLINT_CONFIG = 'oxlint.config.ts'

function project_with(...configs: ReadonlyArray<string>): string {
	const root = make_directory('josh-linter-choice-')

	for (const config of configs) writeFileSync(path.join(root, config), 'export default {}\n')

	return root
}

describe('linter_choice.linter_of', () => {
	it.each([
		{ configs: [], linter: 'eslint' },
		{ configs: [ESLINT_CONFIG], linter: 'eslint' },
		{ configs: [OXLINT_CONFIG], linter: 'oxlint' },
		{ configs: [ESLINT_CONFIG, OXLINT_CONFIG], linter: 'oxlint' },
	])('answers $linter for a project holding $configs', ({ configs, linter }) => {
		const root = project_with(...configs)

		expect(linter_choice.linter_of(root)).toBe(linter)
		expect(linter_choice.uses_oxlint(root)).toBe(linter === 'oxlint')
	})
})

describe('linter_choice — what a run of the linter reserves', () => {
	const { CORE_WEIGHTS, MEMORY_MB } = core_weights

	it.each([
		{ config: OXLINT_CONFIG, row: 'oxlint', related: 'oxlint_related' },
		{ config: ESLINT_CONFIG, row: 'lint', related: 'lint_related' },
	] as const)('reads the $row rows for a project holding $config', ({ config, row, related }) => {
		const root = project_with(config)

		expect(linter_choice.core_weight(root)).toBe(CORE_WEIGHTS[row])
		expect(linter_choice.memory_mb(root)).toBe(MEMORY_MB[row])
		expect(linter_choice.related_memory_mb(root)).toBe(MEMORY_MB[related])
	})
})

describe('linter_choice.oxlint_arguments', () => {
	it('runs oxlint over the targets in the format that is silent when clean', () => {
		expect(linter_choice.oxlint_arguments(['a.ts', 'b.ts'])).toEqual([
			'exec',
			'oxlint',
			'a.ts',
			'b.ts',
			'--format=unix',
			'--no-error-on-unmatched-pattern',
		])
	})
})
