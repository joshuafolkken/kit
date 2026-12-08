import { existsSync } from 'node:fs'
import { package_file } from '#scripts/claude/skill-fixture'
import { describe, expect, it } from 'vitest'

// joshuafolkken/kit#3070 folded `docs/scripts-ai.md` into the notification how-to and the
// environment-variable reference.
describe('notification setup documents', () => {
	it('no longer ships the former scripts-ai.md page', () => {
		expect(existsSync(package_file('docs/scripts-ai.md'))).toBe(false)
	})
})
