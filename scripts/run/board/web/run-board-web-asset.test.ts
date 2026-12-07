import { run_board_serve_bundle } from '#scripts/run/board/serve/run-board-serve-bundle'
import { describe, expect, it } from 'vitest'
import { run_board_web_asset } from './run-board-web-asset'

// joshuafolkken/kit#9182: the browser bundle's one name, the build's file and the server's path alike.

describe('run_board_web_asset', () => {
	it('names the bundle file after the bundle', () => {
		expect(run_board_web_asset.BUNDLE_FILE).toBe(`${run_board_web_asset.BUNDLE_NAME}.js`)
	})

	it('is the name the server answers a missing bundle under', () => {
		expect(run_board_serve_bundle.NO_BUNDLE).toBe(`/${run_board_web_asset.BUNDLE_NAME}.missing.js`)
	})
})
