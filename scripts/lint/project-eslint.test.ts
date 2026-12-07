import path from 'node:path'
import { PROJECT_ROOT } from '#scripts/init/init-paths'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { project_eslint } from './project-eslint'

// joshuafolkken/kit#9492: the project's own eslint, loaded from the project root.

const make_directory = temporary_directory()

describe('project_eslint.resolver_for', () => {
	it('loads the eslint the project root resolves', async () => {
		const resolver = await project_eslint.resolver_for(PROJECT_ROOT)
		const config = await resolver?.calculateConfigForFile(path.join(PROJECT_ROOT, 'scripts/a.ts'))

		expect(config).toBeDefined()
	})

	it('answers undefined for a root with no eslint installed', async () => {
		await expect(
			project_eslint.resolver_for(make_directory('project-eslint-')),
		).resolves.toBeUndefined()
	})
})
