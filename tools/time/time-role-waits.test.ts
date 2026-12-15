import { writeFileSync } from 'node:fs'
import path from 'node:path'
import type { SessionFile } from '#scripts/cost-runtime/cost-transcript'
import type { RunNode, RunRole } from '#tools/cost/cost-run-nodes'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { time_role_waits } from './time-role-waits'
import { time_transcript_fixture } from './time-transcript-fixture'

const { prompt_line, call_line, result_line, ms } = time_transcript_fixture

const BRANCH = 'main'
const MINUTE_MS = 60_000
const PARENT = 'p'
const UNIT = 'p/agent-x'
const PREFIX = 'time-role-waits-'
const make_directory = temporary_directory()

// One prompt, a call a minute later, its result two minutes after that, and a second prompt seven
// minutes on: model 1, tool 2, human 7.
const LINES = [
	prompt_line(0, BRANCH),
	call_line(1, BRANCH),
	result_line(3, BRANCH),
	prompt_line(10, BRANCH),
]

function write(directory: string, name: string, meta: string | undefined): SessionFile {
	const file_path = path.join(directory, `${name.replaceAll('/', '-')}.jsonl`)

	writeFileSync(file_path, LINES.join('\n'))
	if (meta !== undefined) writeFileSync(file_path.replace(/\.jsonl$/u, '.meta.json'), meta)

	return { session_id: name, path: file_path, modified_ms: ms(10), is_delegated: false, depth: 0 }
}

function node(session_id: string, role: RunRole): RunNode {
	return {
		session_id,
		role,
		modified_ms: 0,
		records: [],
		baseline_tokens: 0,
		is_readable: true,
		took_cut: false,
		is_ship: false,
		issue: undefined,
		parent_id: undefined,
		depth: 0,
	}
}

describe('time_role_waits.build', () => {
	it('splits each session into model, tool and human time by role', () => {
		const directory = make_directory(PREFIX)
		const files = [
			write(directory, PARENT, undefined),
			write(directory, UNIT, '{"agentType":"producer"}'),
		]
		const rows = time_role_waits.build({
			files,
			nodes: [node(PARENT, 'parent'), node(UNIT, 'subagent')],
		})

		expect(rows.map((row) => row.role)).toEqual(['parent', 'subagent:producer'])
		expect(rows[0]).toMatchObject({
			session_count: 1,
			model_ms: MINUTE_MS,
			tool_ms: 2 * MINUTE_MS,
			human_ms: 7 * MINUTE_MS,
		})
	})

	it('keeps a unit without an agent type under the plain subagent role', () => {
		const rows = time_role_waits.build({
			files: [write(make_directory(PREFIX), UNIT, undefined)],
			nodes: [node(UNIT, 'subagent')],
		})

		expect(rows.map((row) => row.role)).toEqual(['subagent'])
	})

	it('sums the sessions of one role into one row', () => {
		const directory = make_directory(PREFIX)
		const rows = time_role_waits.build({
			files: [write(directory, 'a/agent-1', undefined), write(directory, 'a/agent-2', undefined)],
			nodes: [node('a/agent-1', 'subagent'), node('a/agent-2', 'subagent')],
		})

		expect(rows[0]).toMatchObject({ session_count: 2, human_ms: 14 * MINUTE_MS })
	})
})

describe('time_role_waits.format_lines', () => {
	it('prints one line per role under the block heading', () => {
		const lines = time_role_waits.format_lines([
			{ role: 'parent', session_count: 1, model_ms: MINUTE_MS, tool_ms: 0, human_ms: 0 },
		])

		expect(lines).toContain('By role and wait (each role its own clock):')
		expect(lines.at(-1)).toContain('model 1.0 min · tool 0.0 min · human 0.0 min')
	})
})
