import { describe, expect, it } from 'vitest'
import type { WorkflowHandoff } from './run-handoff-args'
import { run_handoff_launch } from './run-handoff-launch'
import { run_handoff_opening } from './run-handoff-opening'

const HANDOFF: WorkflowHandoff = {
	kind: 'workflow',
	keyword: 'fullrun',
	line: 'fullrun #17',
	brief_file: undefined,
}

// joshuafolkken/kit#9230: a live child is found by these words directly after its keyword line.
describe('run_handoff_opening.OPENING', () => {
	it('opens the prompt right after the keyword line', () => {
		const prompt = run_handoff_launch.prompt_of(HANDOFF, 'the brief', '.josh/tmp/x')

		expect(prompt.startsWith(`${HANDOFF.line}\n\n${run_handoff_opening.OPENING} `)).toBe(true)
	})
})
