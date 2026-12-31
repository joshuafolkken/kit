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

describe('linter_choice.memory_mb', () => {
	it('reserves the row of the linter the project runs', () => {
		expect(linter_choice.memory_mb(project_with(OXLINT_CONFIG))).toBe(core_weights.MEMORY_MB.oxlint)
		expect(linter_choice.memory_mb(project_with(ESLINT_CONFIG))).toBe(core_weights.MEMORY_MB.lint)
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
