import { describe, expect, it } from 'vitest'
import { run_board_build_main } from './run-board-build-main'
import { run_board_theme_addon_fixture } from './theme/addon/run-board-theme-addon-fixture'

// The line `run:board:build` ends with: the add-on packages bundled, and where the bundle was written.

const { built_text } = run_board_build_main
const { ADDON } = run_board_theme_addon_fixture
const DIRECTORY = '/project/.josh/tmp/board-web'

describe('run_board_build_main.built_text', () => {
	it('names each bundled package and the directory', () => {
		const loaded = [
			{ package_name: 'josh-theme-alpha', file: '/a.js', addon: ADDON },
			{ package_name: '@acme/josh-theme-beta', file: '/b.js', addon: ADDON },
		]

		expect(built_text(loaded, DIRECTORY)).toBe(
			`run:board:build: web board built with josh-theme-alpha, @acme/josh-theme-beta in ${DIRECTORY}`,
		)
	})

	it('says no add-on was bundled where the project installs none', () => {
		expect(built_text([], DIRECTORY)).toBe(
			`run:board:build: web board built with no installed theme add-ons in ${DIRECTORY}`,
		)
	})
})
