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
// that floor with the version it installs rather than leaving it behind. The floor is its own
// `pnpm pkg set` step, because `pnpm add --save-peer` saves `^<resolved>` whatever range it is given.
describe('an add-on that declares the toolkit as a peer', () => {
	const APP_KIT_NAME = '@joshuafolkken/app-kit'
	const APP_KIT = create_version_command_config({ package_name: APP_KIT_NAME })
	const INSTALL = ['pnpm', 'add', '-D', `${APP_KIT_NAME}@${VERSION}`]
	const PEER_STEP = ['pnpm', 'pkg', 'set', `peerDependencies["${APP_KIT_NAME}"]=>=${VERSION}`]

	it('raises the peer floor to the exact version it installs, right after the install', () => {
		const command = build_upgrade_command(VERSION, true, APP_KIT, { is_peer: true })

		expect(command.steps.slice(0, 2)).toEqual([INSTALL, PEER_STEP])
		expect(command.text).toContain(`'${PEER_STEP.at(-1) ?? ''}'`)
	})

	it('names the release npm tags latest as the floor, and installs by the tag as before', () => {
		const reader = vi.spyOn(npm_registry, 'read_latest').mockReturnValue(VERSION)
		const command = build_upgrade_command(LATEST_DIST_TAG, true, APP_KIT, { is_peer: true })
		const install_by_tag = ['pnpm', 'add', '-D', `${APP_KIT_NAME}@${LATEST_DIST_TAG}`]

		expect(reader).toHaveBeenCalledWith(APP_KIT_NAME)
		expect(command.steps.slice(0, 2)).toEqual([install_by_tag, PEER_STEP])
	})

	it('leaves the peer as it was when the registry cannot answer', () => {
		vi.spyOn(npm_registry, 'read_latest').mockReturnValue(undefined)
		const command = build_upgrade_command(LATEST_DIST_TAG, true, APP_KIT, { is_peer: true })

		expect(command.steps[0]).toEqual(['pnpm', 'add', '-D', `${APP_KIT_NAME}@${LATEST_DIST_TAG}`])
		expect(command.text).not.toContain('peerDependencies')
	})

	it('leaves a consumer without the peer at its plain dev install', () => {
		const reader = vi.spyOn(npm_registry, 'read_latest')
		const command = build_upgrade_command(LATEST_DIST_TAG, true, APP_KIT, { is_peer: false })

		expect(reader).not.toHaveBeenCalled()
		expect(command.text).not.toContain('peerDependencies')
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
