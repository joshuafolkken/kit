import { propagate_targets } from '#scripts/propagate/propagate-targets'
import { execaSync } from 'execa'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { peer_floor_raise_cli } from './peer-floor-raise-cli'

vi.mock('execa', () => ({ execaSync: vi.fn() }))

const mocked_execa_sync = vi.mocked(execaSync)
const APP_KIT = '@joshuafolkken/app-kit'
const INSTALLED = '0.42.1'
const FLOOR_ARGV = ['pkg', 'set', `peerDependencies["${APP_KIT}"]=>=${INSTALLED}`]

afterEach(() => {
	vi.restoreAllMocks()
	mocked_execa_sync.mockReset()
})

describe('peer_floor_raise_cli.main', () => {
	it('raises the named peer in the working directory and reports the floor', () => {
		vi.spyOn(propagate_targets, 'installed_version').mockReturnValue(INSTALLED)
		const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)

		peer_floor_raise_cli.main([APP_KIT])

		expect(mocked_execa_sync).toHaveBeenCalledWith('pnpm', FLOOR_ARGV, {
			cwd: process.cwd(),
			stdio: 'inherit',
		})
		expect(info).toHaveBeenCalledWith(`peer floor: ${APP_KIT} >=${INSTALLED}`)
	})

	it('refuses without a package name', () => {
		expect(() => {
			peer_floor_raise_cli.main([])
		}).toThrow(/Usage/u)
		expect(mocked_execa_sync).not.toHaveBeenCalled()
	})
})
