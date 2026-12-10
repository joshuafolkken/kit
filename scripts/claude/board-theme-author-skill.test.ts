import { readdirSync, readFileSync } from 'node:fs'
import { package_path } from '#scripts/init/init-paths'
import { describe, expect, it } from 'vitest'

// The josh-theme plugin's author skill ships to theme repositories, which hold no kit source tree and
// no kit Issues: a reference to either would point a theme author at nothing.
const AUTHOR_DIRECTORY = '.claude-theme/skills/board-theme-author'
const KIT_ONLY_REFERENCES = [/\bscripts\//u, /\bprompts\//u, /#\d+\b/u]

function author_files(): Array<string> {
	return readdirSync(package_path(AUTHOR_DIRECTORY)).filter((name) => name.endsWith('.md'))
}

function read_author_file(name: string): string {
	return readFileSync(package_path(`${AUTHOR_DIRECTORY}/${name}`), 'utf8')
}

describe('board-theme author skill', () => {
	it('carries its own SKILL.md', () => {
		expect(author_files()).toContain('SKILL.md')
	})

	it.each(author_files())('%s names no kit source path and no kit Issue', (name) => {
		const text = read_author_file(name)

		for (const pattern of KIT_ONLY_REFERENCES) expect(text).not.toMatch(pattern)
	})
})
