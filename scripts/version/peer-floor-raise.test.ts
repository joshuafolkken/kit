import { propagate_targets } from '#scripts/propagate/propagate-targets'
import { execaSync } from 'execa'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { peer_floor_raise } from './peer-floor-raise'

vi.mock('execa', () => ({ execaSync: vi.fn() }))

const mocked_execa_sync = vi.mocked(execaSync)
const APP_KIT = '@joshuafolkken/app-kit'
const INSTALLED = '0.42.1'
const ROOT = '/add-on'
const FLOOR_ARGV = ['pkg', 'set', `peerDependencies["${APP_KIT}"]=>=${INSTALLED}`]

afterEach(() => {
	vi.restoreAllMocks()
	mocked_execa_sync.mockReset()
})

describe('peer_floor_raise.floor_argv', () => {
	it('writes an open >= floor on the named peer, never a caret range', () => {
		expect(peer_floor_raise.floor_argv(APP_KIT, INSTALLED)).toStrictEqual(FLOOR_ARGV)
	})
})

describe('peer_floor_raise.raise', () => {
	it('raises the floor to the version the install left, in the add-on root', () => {
		const reader = vi.spyOn(propagate_targets, 'installed_version').mockReturnValue(INSTALLED)

		expect(peer_floor_raise.raise(ROOT, APP_KIT)).toBe(INSTALLED)
		expect(reader).toHaveBeenCalledWith(ROOT, APP_KIT)
		expect(mocked_execa_sync).toHaveBeenCalledWith('pnpm', FLOOR_ARGV, {
			cwd: ROOT,
			stdio: 'inherit',
		})
	})

	it('refuses without writing when the install left no readable version', () => {
		vi.spyOn(propagate_targets, 'installed_version').mockReturnValue(undefined)

		expect(() => peer_floor_raise.raise(ROOT, APP_KIT)).toThrow(/not installed/u)
		expect(mocked_execa_sync).not.toHaveBeenCalled()
	})
})

describe('peer_floor_raise.main', () => {
	it('raises the named peer in the working directory and reports the floor', () => {
		vi.spyOn(propagate_targets, 'installed_version').mockReturnValue(INSTALLED)
		const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)

		peer_floor_raise.main([APP_KIT])

		expect(mocked_execa_sync).toHaveBeenCalledWith('pnpm', FLOOR_ARGV, {
			cwd: process.cwd(),
			stdio: 'inherit',
		})
		expect(info).toHaveBeenCalledWith(`peer floor: ${APP_KIT} >=${INSTALLED}`)
	})

	it('refuses without a package name', () => {
		expect(() => {
			peer_floor_raise.main([])
		}).toThrow(/Usage/u)
		expect(mocked_execa_sync).not.toHaveBeenCalled()
	})
})
