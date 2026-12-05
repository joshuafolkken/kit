import { readFileSync } from 'node:fs'
import path from 'node:path'
import { agent_model_alias } from '#scripts/agent/agent-model-alias'
import { agent_role_profile } from '#scripts/agent/agent-role-profile'
import { egress_guard } from '#scripts/rules/egress-guard'
import { describe, expect, it } from 'vitest'

// The no-filing producer's definition (joshuafolkken/kit#9207). Without a `model` it inherited the
// main line's, so a Fable main line billed the implementation unit at Fable. The definition pins the
// worker profile's default model and effort; the profile is the one source, the alias follows it.
const AGENT_PATH = '.claude/agents/producer.md'
const FRONTMATTER = /^---\n(?<body>[\s\S]*?)\n---\n/u

function frontmatter(): string {
	const text = readFileSync(path.join(process.cwd(), AGENT_PATH), 'utf8')

	return FRONTMATTER.exec(text)?.groups?.['body'] ?? ''
}

function worker_profile(): { model: string; effort: string } {
	return agent_role_profile.DEFAULT_PROFILES[agent_role_profile.WORKER]
}

describe('producer agent definition', () => {
	it('is named producer', () => {
		expect(frontmatter()).toMatch(/^name: producer$/mu)
	})

	it('runs on the alias of the worker profile default model', () => {
		const alias = agent_model_alias.alias_of(worker_profile().model)

		expect(alias).toBeDefined()
		expect(frontmatter()).toMatch(new RegExp(`^model: ${alias ?? ''}$`, 'mu'))
	})

	it('runs at the worker profile default effort', () => {
		expect(frontmatter()).toMatch(new RegExp(`^effort: ${worker_profile().effort}$`, 'mu'))
	})

	// joshuafolkken/kit#9425: a producer had no route to check a page it served itself.
	it('names the one route that checks a served page on this machine', () => {
		const text = readFileSync(path.join(process.cwd(), AGENT_PATH), 'utf8')

		expect(text).toContain(`\`${egress_guard.LOCAL_HTTP_ROUTE} <url>\``)
	})
})
