import { readFileSync } from 'node:fs'
import path from 'node:path'
import { agent_consultation_model } from '#scripts/agent/agent-consultation-model'
import { describe, expect, it } from 'vitest'

// joshuafolkken/kit#6901: the consultation main line runs on Opus and hands a design consultation to
// this unit on Fable. Matched as text, as `investigator-agent.test.ts` does.
const ROOT = process.cwd()
const AGENT_PATH = '.claude/agents/design-consultant.md'
const FRONTMATTER = /^---\n(?<body>[\s\S]*?)\n---\n/u

function read(relative: string): string {
	return readFileSync(path.join(ROOT, relative), 'utf8')
}

function frontmatter(): string {
	return FRONTMATTER.exec(read(AGENT_PATH))?.groups?.['body'] ?? ''
}

describe('design-consultant agent definition', () => {
	it('is named design-consultant', () => {
		expect(frontmatter()).toMatch(/^name: design-consultant$/mu)
	})

	it('runs on the Fable alias of the consultation model', () => {
		const alias = agent_consultation_model.CONSULTATION_ALIAS

		expect(alias).toBe('fable')
		expect(frontmatter()).toMatch(new RegExp(`^model: ${alias}$`, 'mu'))
	})

	it('is given no editing tool', () => {
		expect(frontmatter()).not.toMatch(/^tools:.*\b(?:Edit|Write|NotebookEdit)\b/mu)
	})

	it('reads the cited places first, may read more, and keeps to the reply line limit', () => {
		const text = read(AGENT_PATH)

		expect(text).toContain('places the brief cites first')
		expect(text).toContain('reading is not\n  forbidden')
		expect(text).toContain('line limit the brief states')
	})
})

describe('design-consultant brief rule in delegation.md', () => {
	it('requires file:line evidence, a reply limit and the measurement', () => {
		const text = read('.claude/skills/workflow-commands/delegation.md')

		expect(text).toContain('A design-consultant brief names its evidence and a reply limit')
		expect(text).toContain('a reply line limit')
		expect(text).toContain('goes to `investigator` (Sonnet) first')
		expect(text).toContain('10.24')
		expect(text).toContain('$0.196')
	})
})
