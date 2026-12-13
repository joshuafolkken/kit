import { run_board_theme_aliases } from '#scripts/run/board/theme/run-board-theme-aliases'
import { describe, expect, it } from 'vitest'
import { PROGRESS_COMMANDS } from './josh-commands-progress'

describe('PROGRESS_COMMANDS', () => {
	it('carries the usage of `run:board` on its entry', () => {
		expect(PROGRESS_COMMANDS['run:board']?.usage.examples.length).toBeGreaterThan(0)
	})

	// joshuafolkken/kit#8917: the `--theme` values and aliases are read off the theme table.
	it('names every `--theme` value and alias as the theme table holds them', () => {
		const options = JSON.stringify(PROGRESS_COMMANDS['run:board']?.usage)

		expect(options).toContain(run_board_theme_aliases.value_text())
		expect(options).toContain(run_board_theme_aliases.alias_text())
	})

	// `theme:launch` pushes, creates the GitHub repository and publishes to npm, so a scratch tree
	// (`review:selfcheck` q10) never runs it as a files-only command.
	it('declares the git, network and release side effects of `theme:launch`', () => {
		expect(PROGRESS_COMMANDS['theme:launch']?.reference).toStrictEqual([
			'[--dry-run]',
			'automation',
			['files', 'git', 'network', 'release'],
		])
	})
})
