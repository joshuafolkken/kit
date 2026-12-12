import { writeFileSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { run_board_theme_addon_find } from '#scripts/run/board/theme/run-board-theme-addon-find'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('node:fs', async (import_original) => {
	const original = await import_original<{ writeFileSync: typeof writeFileSync }>()

	return { ...original, writeFileSync: vi.fn() }
})

vi.mock('execa', () => ({
	execa: vi.fn(() => {
		throw new Error('command derivation must not start a snapshot test runner')
	}),
}))

const { ROOT_ENV } = run_board_theme_addon_find
const SIBLING_VALUE = 'probe'
const DERIVE_TIMEOUT = 60_000

const PARENT = path.join(os.tmpdir(), `command-derive-main-${String(process.pid)}`)
const PROJECT = path.join(PARENT, 'project')

async function write_manifest(directory: string, name: string): Promise<void> {
	await mkdir(directory, { recursive: true })
	await writeFile(path.join(directory, 'package.json'), JSON.stringify({ name }))
}

// The pages one `command:derive` run writes, by path, from fresh modules.
async function derived_writes(): Promise<Map<unknown, unknown>> {
	vi.mocked(writeFileSync).mockClear()
	vi.resetModules()
	const { command_derive_main } = await import('./command-derive-main')

	expect(await command_derive_main.main([])).toBe(0)

	return new Map(vi.mocked(writeFileSync).mock.calls.map(([page, text]) => [page, text]))
}

beforeAll(async () => {
	await write_manifest(PROJECT, 'project')
	await write_manifest(
		path.join(PARENT, `josh-theme-${SIBLING_VALUE}`),
		`josh-theme-${SIBLING_VALUE}`,
	)
})

afterEach(() => {
	vi.unstubAllEnvs()
})

afterAll(async () => {
	await rm(PARENT, { recursive: true, force: true })
})

describe('command:derive beside a theme add-on', () => {
	it('finds the sibling add-on when discovery is not pinned', async () => {
		vi.stubEnv(ROOT_ENV, PROJECT)
		vi.resetModules()
		const { run_board_theme_names } = await import('#scripts/run/board/theme/run-board-theme-names')

		expect(run_board_theme_names.THEMES).toContain(SIBLING_VALUE)
	})

	it(
		'writes the same pages as without the sibling add-on',
		async () => {
			const alone = await derived_writes()

			vi.stubEnv(ROOT_ENV, PROJECT)

			expect(await derived_writes()).toStrictEqual(alone)
		},
		DERIVE_TIMEOUT,
	)
})
