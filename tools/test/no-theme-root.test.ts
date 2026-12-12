import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { no_theme_root } from './no-theme-root'

describe('no_theme_root', () => {
	it('points theme discovery at a project whose parent does not exist', () => {
		expect(no_theme_root.ENVIRONMENT).toStrictEqual({
			JOSH_BOARD_THEME_ROOT: no_theme_root.NO_THEME_ROOT,
		})
		expect(existsSync(path.dirname(no_theme_root.NO_THEME_ROOT))).toBe(false)
	})
})
