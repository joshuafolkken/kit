import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { latest_notices } from './latest-notices'

const make_directory = temporary_directory()

// A project whose manifest is `manifest`: kit's own name makes it kit, a kit dependency a consumer.
function project(manifest: Record<string, unknown>): string {
	const directory = make_directory('latest-notices-')

	writeFileSync(path.join(directory, 'package.json'), JSON.stringify(manifest))

	return directory
}

const KIT = { name: '@joshuafolkken/kit' }
const CONSUMER = { name: 'consumer', devDependencies: { '@joshuafolkken/kit': '^1.0.0' } }

afterEach(() => {
	vi.restoreAllMocks()
})

describe('latest_notices.refresh', () => {
	it('regenerates the notices in kit itself', () => {
		const run = vi.fn().mockReturnValue(0)

		expect(latest_notices.refresh(run, project(KIT))).toBe(0)
		expect(run).toHaveBeenCalledWith(['pnpm', 'josh', 'notices'])
	})

	it('runs nothing and prints nothing in a consumer', () => {
		const run = vi.fn().mockReturnValue(0)
		const error = vi.spyOn(console, 'error')

		expect(latest_notices.refresh(run, project(CONSUMER))).toBe(0)
		expect(run).not.toHaveBeenCalled()
		expect(error).not.toHaveBeenCalled()
	})

	it('names the command to finish by hand when the regeneration fails', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)

		expect(latest_notices.refresh(() => 2, project(KIT))).toBe(2)
		expect(error).toHaveBeenCalledWith(expect.stringContaining('run `pnpm josh notices`'))
	})
})
