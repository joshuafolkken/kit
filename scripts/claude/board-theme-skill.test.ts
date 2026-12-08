import { readFileSync } from 'node:fs'
import { epic_chain_kind } from '#scripts/epic/epic-chain-kind'
import { package_path } from '#scripts/init/init-paths'
import { describe, expect, it } from 'vitest'

const SKILL_DIRECTORY = '.claude/skills/board-theme'

function read_skill_file(name: string): string {
	return readFileSync(package_path(`${SKILL_DIRECTORY}/${name}`), 'utf8')
}

const SPLIT_FILE = 'theme-split.md'
const ORDER_REASON = /--order-reason "#<seam> -> #<effect>: (?<reason>[^"]+)"/u
const SEAM_CHAIN = [1, 2]

function section_of(markdown: string, heading: string): string {
	return markdown.split(heading)[1]?.split('\n## ', 1)[0] ?? ''
}

describe('board-theme skill theme split', () => {
	const skill = read_skill_file('SKILL.md')
	const split = read_skill_file(SPLIT_FILE)

	it('links step 5 to the split file', () => {
		const step = section_of(skill, '## 5. File the Issue once the user decides')

		expect(step).toContain(`(${SPLIT_FILE})`)
	})

	it('gives an order reason the epic accepts for each seam-to-effect chain', () => {
		const reason = ORDER_REASON.exec(split)?.groups?.['reason'] ?? ''

		expect(reason).not.toBe('')
		expect(epic_chain_kind.find_refusal([{ chain: SEAM_CHAIN, reason }])).toBeUndefined()
	})
})

const COST_FILE = 'render-cost.md'

describe('board-theme skill render cost', () => {
	const skill = read_skill_file('SKILL.md')

	it.each([
		['5. File the Issue once the user decides', '"When filing"'],
		['6. After the first merge', '"After every effect child has merged"'],
	])('points step %s at the render-cost section %s', (step, heading) => {
		expect(section_of(skill, `## ${step}`)).toContain(`(${COST_FILE}) → ${heading}`)
	})
})
