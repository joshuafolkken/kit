import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// The skill directories that ship as the `kit` Claude Code plugin instead of being copied
// (joshuafolkken/kit#1879). These guards keep the two manifests and their package-`files` coverage in
// place, since a consumer receives the skills only through them. Content is matched as text rather
// than parsed to stay within the no-`any` rule the JSON parse would otherwise trip. `diag` is absent:
// it is kit's own run-measurement skill, dropped from the package and plugin (joshuafolkken/kit#1997).
const ROOT = process.cwd()
const SKILLS = ['workflow-commands', 'epic-commands', 'dependency-update', 'verify-ui']
const NAME_KIT = '"name": "kit"'
const SKILL_FILE = 'SKILL.md'
const THEME_ROOT = '.claude-theme'

function read(relative: string): string {
	return readFileSync(path.join(ROOT, relative), 'utf8')
}

describe('kit plugin manifest', () => {
	it('declares a plugin named kit at the .claude root', () => {
		expect(read('.claude/.claude-plugin/plugin.json')).toContain(NAME_KIT)
	})

	it.each(SKILLS)('ships the %s skill for the plugin to discover', (skill) => {
		expect(existsSync(path.join(ROOT, '.claude', 'skills', skill, SKILL_FILE))).toBe(true)
	})
})

describe('kit plugin marketplace', () => {
	const marketplace = read('.claude-plugin/marketplace.json')

	it('names the marketplace kit', () => {
		expect(marketplace).toContain(NAME_KIT)
	})

	it('sources the plugin at the .claude plugin root', () => {
		expect(marketplace).toContain('"source": "./.claude"')
	})

	it('sources the josh-theme plugin at the .claude-theme root', () => {
		expect(marketplace).toContain('"source": "./.claude-theme"')
	})
})

describe('josh-theme plugin manifest', () => {
	it('declares a plugin named josh-theme at the .claude-theme root', () => {
		expect(read('.claude-theme/.claude-plugin/plugin.json')).toContain('"name": "josh-theme"')
	})

	it('ships the board-theme-author skill for the plugin to discover', () => {
		expect(
			existsSync(path.join(ROOT, THEME_ROOT, 'skills', 'board-theme-author', SKILL_FILE)),
		).toBe(true)
	})
})

describe('package ships the plugin manifests', () => {
	const package_json = read('package.json')

	it.each(['.claude/.claude-plugin', '.claude-plugin', THEME_ROOT])(
		'lists %s in files',
		(entry) => {
			expect(package_json).toContain(`"${entry}"`)
		},
	)
})
