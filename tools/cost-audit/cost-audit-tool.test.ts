import { describe, expect, it } from 'vitest'
import { cost_audit_tool, type ToolCategory } from './cost-audit-tool'

const CODE_SEARCH: ToolCategory = 'code search'
const FILE_READ: ToolCategory = 'file read'
const ORCHESTRATION: ToolCategory = 'orchestration'
const SUBAGENT_HANDBACK: ToolCategory = 'subagent handback'
const ISSUE_OPS: ToolCategory = 'issue ops'
const GIT: ToolCategory = 'git'
const VERIFICATION: ToolCategory = 'verification'

describe('cost_audit_tool.category_of — a tool call is filed by the work it did', () => {
	it.each([
		['Grep', CODE_SEARCH],
		['Read', FILE_READ],
		['Edit', 'edit'],
		['Agent', ORCHESTRATION],
		['SubagentHandback', SUBAGENT_HANDBACK],
		['UnknownTool', cost_audit_tool.OTHER],
	])('files the %s tool as %s', (name, category) => {
		expect(cost_audit_tool.category_of(name, {})).toBe(category)
	})

	it.each([
		['pnpm josh lint:related a.ts', VERIFICATION],
		['pnpm josh gate', VERIFICATION],
		['pnpm josh ga', VERIFICATION],
		['pnpm josh issue:read 1', ISSUE_OPS],
		['pnpm josh doc:section a.md "b"', FILE_READ],
		['pnpm josh run:step 1', ORCHESTRATION],
		['grep -n x a.ts', CODE_SEARCH],
		['sed -n 1,5p a.ts', FILE_READ],
		['cat a.ts', FILE_READ],
		['gh api repos/a/b', ISSUE_OPS],
		['git diff main', GIT],
		['git show HEAD', GIT],
		['git log --oneline -5', GIT],
		['make', cost_audit_tool.OTHER],
	])('files the Bash command %j by what it ran, as %s', (command, category) => {
		expect(cost_audit_tool.category_of('Bash', { command })).toBe(category)
	})
})
