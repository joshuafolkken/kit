import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { theme_launch } from './theme-launch'

// `theme:launch` refuses outside a theme add-on before it reads anything from npm or GitHub.

const create_directory = temporary_directory()

function repository_with(manifest: object | undefined): string {
	const root = create_directory('theme-launch-')

	if (manifest !== undefined) {
		writeFileSync(path.join(root, 'package.json'), JSON.stringify(manifest))
	}

	return root
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('theme_launch.main', () => {
	it('refuses a package that is not a theme add-on', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(vi.fn())

		expect(theme_launch.main(['--dry-run'], repository_with({ name: '@someone/kit' }))).toBe(1)
		expect(error).toHaveBeenCalledWith(expect.stringContaining('@someone/kit is not one'))
	})

	it('refuses a directory without a package.json', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(vi.fn())

		expect(theme_launch.main(['--dry-run'], repository_with(undefined))).toBe(1)
		expect(error).toHaveBeenCalledWith(expect.stringContaining('josh-theme-<name>'))
	})
})
