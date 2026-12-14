import path from 'node:path'
import { PACKAGE_DIR } from '#scripts/init/init-paths'
import { npm_acquisition } from '#scripts/registry-migration/npm-acquisition'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { npm_registry } from './npm-registry'
import { build_upgrade_command, LATEST_DIST_TAG } from './upgrade-shell-command'
import { create_version_command_config } from './version-command-config'

const KIT = '@joshuafolkken/kit'
const VERSION = '1.2.3'
const CONFIG = create_version_command_config({ package_name: KIT })
const REGISTRY = '--config.@joshuafolkken:registry=https://registry.npmjs.org/'

afterEach(() => {
	vi.restoreAllMocks()
})

describe('kit npm upgrade acquisition', () => {
	it('overrides a global user scope mapping only for kit', () => {
		const command = build_upgrade_command(VERSION, false, CONFIG)

		expect(command.steps).toEqual([['pnpm', 'add', '-g', REGISTRY, `${KIT}@${VERSION}`]])
		expect(command.text).toBe(command.steps[0]?.join(' '))
	})

	it('uses the explicit project mapping after migration', () => {
		vi.spyOn(npm_acquisition, 'is_project_npm').mockReturnValue(true)
		const command = build_upgrade_command(VERSION, true, CONFIG)

		expect(command.steps[0]).toEqual(['pnpm', 'add', '-D', `${KIT}@${VERSION}`])
		expect(command.steps).toHaveLength(2)
	})

	it('reads the consumer root passed by propagation rather than the supplier cwd', () => {
		const root = '/consumer project'
		const reader = vi.spyOn(npm_acquisition, 'is_project_npm').mockReturnValue(true)
		const command = build_upgrade_command(VERSION, true, CONFIG, { root })

		expect(reader).toHaveBeenCalledWith(root)
		expect(command.steps[0]).toEqual(['pnpm', 'add', '-D', `${KIT}@${VERSION}`])
	})

	it('verifies every existing scoped artifact before upgrading a project before migration', () => {
		vi.spyOn(npm_acquisition, 'is_project_npm').mockReturnValue(false)
		const command = build_upgrade_command(VERSION, true, CONFIG)

		expect(command.steps[0]).toEqual([
			'node',
			path.join(PACKAGE_DIR, 'dist/registry-migrate.mjs'),
			VERSION,
		])
		expect(command.steps[1]).toEqual(['pnpm', 'add', '-D', `${KIT}@${VERSION}`])
		expect(command.text).toBe(command.steps.map((step) => step.join(' ')).join(' && '))
	})
})

// `josh adopt` names the `latest` tag, which the migration entry refuses as not an exact version.
describe('a project before migration upgrading to the latest tag', () => {
	it('verifies and installs the exact release public npm tags latest', () => {
		vi.spyOn(npm_acquisition, 'is_project_npm').mockReturnValue(false)
		const reader = vi.spyOn(npm_registry, 'read_latest').mockReturnValue(VERSION)
		const command = build_upgrade_command(LATEST_DIST_TAG, true, CONFIG)

		expect(reader).toHaveBeenCalledWith(KIT)
		expect(command.steps[0]?.at(-1)).toBe(VERSION)
		expect(command.steps[1]).toEqual(['pnpm', 'add', '-D', `${KIT}@${VERSION}`])
	})

	it('keeps the tag when the registry cannot answer', () => {
		vi.spyOn(npm_acquisition, 'is_project_npm').mockReturnValue(false)
		vi.spyOn(npm_registry, 'read_latest').mockReturnValue(undefined)
		const command = build_upgrade_command(LATEST_DIST_TAG, true, CONFIG)

		expect(command.steps[0]?.at(-1)).toBe(LATEST_DIST_TAG)
		expect(command.steps[1]).toEqual(['pnpm', 'add', '-D', `${KIT}@${LATEST_DIST_TAG}`])
	})

	it('asks the registry nothing for an exact version or a migrated project', () => {
		const reader = vi.spyOn(npm_registry, 'read_latest')

		vi.spyOn(npm_acquisition, 'is_project_npm').mockReturnValue(false)
		build_upgrade_command(VERSION, true, CONFIG)
		vi.spyOn(npm_acquisition, 'is_project_npm').mockReturnValue(true)
		const migrated = build_upgrade_command(LATEST_DIST_TAG, true, CONFIG)

		expect(reader).not.toHaveBeenCalled()
		expect(migrated.steps[0]).toEqual(['pnpm', 'add', '-D', `${KIT}@${LATEST_DIST_TAG}`])
	})
})

// An add-on declares its toolkit under `peerDependencies` at an open `>=` floor; the upgrade raises
// that floor to the version the install actually left, read back by `peer-floor-raise.ts` after it.
describe('an add-on that declares the toolkit as a peer', () => {
	const APP_KIT_NAME = '@joshuafolkken/app-kit'
	const APP_KIT = create_version_command_config({ package_name: APP_KIT_NAME })
	const PEER_STEP = [
		'node_modules/.bin/tsx',
		path.join(PACKAGE_DIR, 'scripts/version/peer-floor-raise-cli.ts'),
		APP_KIT_NAME,
	]

	it.each([VERSION, LATEST_DIST_TAG])(
		'raises the peer floor right after installing %s',
		(target) => {
			const reader = vi.spyOn(npm_registry, 'read_latest')
			const command = build_upgrade_command(target, true, APP_KIT, { is_peer: true })
			const install = ['pnpm', 'add', '-D', `${APP_KIT_NAME}@${target}`]

			expect(reader).not.toHaveBeenCalled()
			expect(command.steps).toEqual([install, PEER_STEP, command.steps.at(-1)])
			expect(command.steps.at(-1)?.at(-1)).toBe(APP_KIT.fix_gh_packages_path)
		},
	)

	it('leaves a consumer without the peer at its plain dev install', () => {
		const command = build_upgrade_command(LATEST_DIST_TAG, true, APP_KIT, { is_peer: false })

		expect(command.text).not.toContain('peer-floor-raise')
		expect(command.steps).toHaveLength(2)
	})
})

describe('other package upgrade compatibility', () => {
	it.each([true, false])('keeps registry routing and repair policy for local=%s', (is_local) => {
		const config = create_version_command_config({ package_name: '@other/tool' })
		const command = build_upgrade_command(VERSION, is_local, config)

		expect(command.steps[0]).toEqual(['pnpm', 'add', is_local ? '-D' : '-g', '@other/tool@1.2.3'])
		expect(command.text).not.toContain(REGISTRY)
		expect(command.text).not.toContain('registry-migrate')
	})
})
