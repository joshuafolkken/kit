import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { run_board_theme_environment } from './run-board-theme-environment'

const { save_theme } = run_board_theme_environment

const temporary = temporary_directory()

function environment_file(content: string | undefined): string {
	const file = path.join(temporary('theme-env-'), '.env')

	if (content !== undefined) writeFileSync(file, content)

	return file
}

describe('run_board_theme_environment.save_theme', () => {
	it('replaces the theme line, touching no other line', () => {
		const file = environment_file('A=1\nJOSH_BOARD_THEME=wargames\n# note\nB=2\n')

		save_theme('skynet', file)

		expect(readFileSync(file, 'utf8')).toBe('A=1\nJOSH_BOARD_THEME=skynet\n# note\nB=2\n')
	})

	it('adds the theme line where the file has none, or no file is there', () => {
		const file = environment_file('A=1\n')

		save_theme('codec', file)

		expect(readFileSync(file, 'utf8')).toBe('A=1\nJOSH_BOARD_THEME=codec\n')

		const fresh = environment_file(undefined)

		save_theme('', fresh)

		expect(readFileSync(fresh, 'utf8')).toBe('JOSH_BOARD_THEME=\n')
	})
})
