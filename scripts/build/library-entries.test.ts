import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { library_paths, PUBLIC_LIBRARIES } from './library-entries'

// Each public library's source and build: `scripts/<name>/index.ts` unless an existing module is its
// source, bundled to `dist/<name>/index.{js,d.ts}`.

const THEME = 'theme'
const TESTING = 'theme/testing'

describe('library_paths', () => {
	it('reads a library with no entry of its own from its directory’s index', () => {
		const paths = library_paths('version')

		expect(paths.entry_point.endsWith(path.join('scripts', 'version', 'index.ts'))).toBe(true)
		expect(paths.outfile.endsWith(path.join('dist', 'version', 'index.js'))).toBe(true)
		expect(paths.dts_file.endsWith(path.join('dist', 'version', 'index.d.ts'))).toBe(true)
	})

	it('reads the theme entries from the add-on modules', () => {
		expect(library_paths(THEME).entry_point).toMatch(/run-board-theme-addon-api\.ts$/u)
		expect(library_paths(TESTING).entry_point).toMatch(/run-board-theme-addon-testing\.ts$/u)
	})

	it('lists the theme entries among the public libraries', () => {
		expect(PUBLIC_LIBRARIES).toEqual(expect.arrayContaining([THEME, TESTING]))
	})
})
