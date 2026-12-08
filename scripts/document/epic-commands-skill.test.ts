import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const SKILL_DIRECTORY = '.claude/skills/epic-commands'
const SKILL = readFileSync(`${SKILL_DIRECTORY}/SKILL.md`, 'utf8')
const REFERENCES = ['execution-waves.md', 'epic-bundle.md']

describe('the epic-commands skill body', () => {
	it.each(REFERENCES)('routes to %s rather than carrying it', (reference) => {
		expect(SKILL).toContain(`\`${reference}\``)
		expect(readFileSync(`${SKILL_DIRECTORY}/${reference}`, 'utf8')).toMatch(/^# /u)
	})
})
