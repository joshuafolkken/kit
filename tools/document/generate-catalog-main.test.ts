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

const { ROOT_ENV } = run_board_theme_addon_find
const SIBLING_VALUE = 'probe'
const CATALOG_TIMEOUT = 60_000

const PARENT = path.join(os.tmpdir(), `generate-catalog-main-${String(process.pid)}`)
const PROJECT = path.join(PARENT, 'project')

async function write_manifest(directory: string, name: string): Promise<void> {
	await mkdir(directory, { recursive: true })
	await writeFile(path.join(directory, 'package.json'), JSON.stringify({ name }))
}

// The catalog one `main:merge` regeneration writes, from fresh modules.
async function written_catalog(): Promise<unknown> {
	vi.mocked(writeFileSync).mockClear()
	vi.resetModules()
	const { generate_catalog_main } = await import('./generate-catalog-main')

	await generate_catalog_main.main()

	return vi.mocked(writeFileSync).mock.calls.map(([page, text]) => [page, text])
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

describe('generate-catalog-main beside a theme add-on', () => {
	it(
		'writes the same catalog as without the sibling add-on',
		async () => {
			const alone = await written_catalog()

			vi.stubEnv(ROOT_ENV, PROJECT)

			expect(await written_catalog()).toStrictEqual(alone)
		},
		CATALOG_TIMEOUT,
	)
})
