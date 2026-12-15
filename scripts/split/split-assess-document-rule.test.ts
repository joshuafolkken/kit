import { readdirSync } from 'node:fs'
import { package_file } from '#scripts/claude/skill-fixture'
import { read_repo_file } from '#scripts/document/ai-document-fixture'
import { decision_oracle } from '#scripts/rules/decision-oracle'
import { describe, expect, it } from 'vitest'
import { split_assess } from './split-assess'

// joshuafolkken/kit#2218: the headings the code names stay in split-assessment.md, and the oracle
// entry stays registered.

const WORKFLOW_COMMANDS = '.claude/skills/workflow-commands'
const SPLIT_ASSESSMENT = `${WORKFLOW_COMMANDS}/split-assessment.md`
const ISSUE_TEMPLATE = 'prompts/collaboration-workflow/issue-template.md'
const COMMAND = 'split:assess'

// joshuafolkken/kit#4302: the steps a run takes on the pre-gate notice live in one section, and the
// notice points at exactly that heading.
describe('split-assessment.md carries the pre-gate notice steps', () => {
	it('has the notice section', () => {
		expect(read_repo_file(SPLIT_ASSESSMENT)).toContain(`## ${split_assess.NOTICE_SECTION}`)
	})

	it('leaves no mid-implementation split or spill guidance in the other workflow documents', () => {
		const guided = readdirSync(package_file(WORKFLOW_COMMANDS)).filter((name) =>
			/split notice|issue:spill/u.test(read_repo_file(`${WORKFLOW_COMMANDS}/${name}`)),
		)

		expect(guided).toEqual([])
	})
})

// joshuafolkken/kit#4675: a filing over the guide is refused with a pointer at the question's heading.
describe('split-assessment.md carries the heading a filing refusal names', () => {
	it('has the question section', () => {
		expect(read_repo_file(SPLIT_ASSESSMENT)).toContain(`## ${split_assess.QUESTION_SECTION}`)
	})
})

// joshuafolkken/kit#5533: the question states `lane:plan`'s growth bar as the factor the code holds.
describe('split:assess holds the lane:plan growth bar', () => {
	it('holds the declared growth factor', () => {
		expect(split_assess.DECLARED_GROWTH_FACTOR).toBe(2)
	})
})

describe('split:assess is a registered decision oracle', () => {
	it('is on the oracle list with the split | single vocabulary', () => {
		const oracle = decision_oracle.find_oracle(COMMAND)

		expect(oracle?.vocabulary).toEqual(['split', 'single'])
	})
})

describe('the issue template uses the shared split guide', () => {
	it('points at the question section the code names', () => {
		expect(read_repo_file(ISSUE_TEMPLATE)).toContain(
			`split-assessment.md\` → "${split_assess.QUESTION_SECTION}"`,
		)
	})
})
