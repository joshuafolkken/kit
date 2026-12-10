import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { run_board_theme_addon_boundary } from './run-board-theme-addon-boundary'
import { run_board_theme_addon_testing } from './run-board-theme-addon-testing'

// A theme add-on's boundary: source files reach kit through the add-on API and their own directory
// alone, tests through the API and the testing entry too, and each crossing is named.

const { crossings, sources, tests } = run_board_theme_addon_boundary
const PREFIX = 'josh-theme-boundary-'
const per_test = temporary_directory()
const per_suite = temporary_directory('suite')

// A directory `create` makes, holding `files`.
function add_on(
	files: Readonly<Record<string, string>>,
	create: (prefix: string) => string = per_test,
): string {
	const directory = create(PREFIX)

	for (const [name, text] of Object.entries(files)) writeFileSync(path.join(directory, name), text)

	return directory
}

const KEPT = {
	'index.ts':
		"import type { ThemeAddon } from '@joshuafolkken/kit/theme'\nexport * from './parts'\n",
	'parts.ts': "import { run_board_theme_addon_api } from '@joshuafolkken/kit/theme'\n",
	'motion.test.ts':
		"import { run_board_theme_addon_testing } from '@joshuafolkken/kit/theme/testing'\nimport { ADDON } from './index.ts'\nimport { it } from 'vitest'\nimport path from 'node:path'\n",
	'README.md': "from '#scripts/anything'\n",
}

describe('run_board_theme_addon_boundary', () => {
	it('splits the source files from the tests, other files left out', () => {
		const directory = add_on(KEPT)

		expect(new Set(sources(directory))).toStrictEqual(new Set(['index.ts', 'parts.ts']))
		expect(tests(directory)).toStrictEqual(['motion.test.ts'])
	})

	it('finds no crossing where every file keeps the boundary', () => {
		const directory = add_on(KEPT)

		expect(
			[...sources(directory), ...tests(directory)].flatMap((name) => crossings(directory, name)),
		).toStrictEqual([])
	})

	it('names a source file’s import of kit’s inside, the testing entry or a deeper path', () => {
		const directory = add_on({
			'bad.ts':
				"import { x } from '#scripts/run/board/run-board-fit'\nimport type { Y } from '@joshuafolkken/kit/theme/testing'\nimport { z } from './deep/z'\nimport { w } from 'vitest'\n",
		})

		expect(crossings(directory, 'bad.ts')).toStrictEqual([
			'#scripts/run/board/run-board-fit',
			'@joshuafolkken/kit/theme/testing',
			'./deep/z',
			'vitest',
		])
	})

	it('names a test’s import past the API, the testing entry, its runner and Node’s fs and path', () => {
		const directory = add_on({
			'bad.test.ts': "import { x } from '@joshuafolkken/kit/version'\nimport os from 'node:os'\n",
		})

		expect(crossings(directory, 'bad.test.ts')).toStrictEqual([
			'@joshuafolkken/kit/version',
			'node:os',
		])
	})
})

describe('run_board_theme_addon_testing.boundary_suite', () => {
	it('is handed out beside the motion suite', () => {
		expect(run_board_theme_addon_testing.boundary_suite).toBeTypeOf('function')
		expect(run_board_theme_addon_testing.motion_suite).toBeTypeOf('function')
	})
})

// The suite run on kit's own add-on fixture directory's files would cross (they are kit's inside), so
// it is run on a directory that keeps the boundary.
run_board_theme_addon_testing.boundary_suite(add_on(KEPT, per_suite))
