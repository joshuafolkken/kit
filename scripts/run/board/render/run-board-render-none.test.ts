import { run_board_labels } from '#scripts/run/board/run-board-labels'
import type { AgentSession } from '#scripts/run/board/run-board-sessions'
import { describe, expect, it } from 'vitest'
import { run_board_render_fixture } from './run-board-render-fixture'
import { run_board_render_none } from './run-board-render-none'

const { WORDS } = run_board_labels
const { NOW } = run_board_render_fixture
const { render_no_run } = run_board_render_none
const FOOTER = ['footer']
const HEADING = '🤖 agents'

describe('run_board_render_none.render_no_run', () => {
	it('says no run on its one line when the reads did not fail', () => {
		const [line = ''] = render_no_run(NOW)

		expect(line.startsWith('■ josh-board')).toBe(true)
		expect(line).toContain(WORDS.no_run)
	})

	// joshuafolkken/kit#8604: the line names the board as the themed header does.
	it.each([
		['wopr', 'josh-wopr'],
		['trace', 'josh-trace'],
	] as const)('names the board %s draws %s', (theme, name) => {
		const [line = ''] = render_no_run(NOW, { theme })

		expect(line.startsWith(`■ ${name}  `)).toBe(true)
	})

	it('says why the read failed in place of no run', () => {
		const [line = ''] = render_no_run(NOW, { failure: { read_failed_ms: NOW, read_error: 'gone' } })

		expect(line).not.toContain(WORDS.no_run)
		expect(line).toContain('gone')
	})

	it('ends on the footer it is given', () => {
		expect(render_no_run(NOW, { bounds: { footer: FOOTER } }).at(-1)).toBe('footer')
	})
})

describe('run_board_render_none.render_no_run agents', () => {
	const sessions: ReadonlyArray<AgentSession> = [
		{ id: 's1', name: 'kit-main', status: 'busy', status_ms: NOW, agents: [] },
	]

	it('draws the sessions at work between the no-run line and the footer', () => {
		const lines = render_no_run(NOW, { sessions, bounds: { footer: FOOTER } })
		const at = lines.findIndex((line) => line.includes('kit-main'))

		expect(lines[0]).toContain(WORDS.no_run)
		expect(lines.join('\n')).toContain(HEADING)
		expect(at).toBeGreaterThan(0)
		expect(at).toBeLessThan(lines.indexOf('footer'))
	})

	it('leads a busy session with the spinner it is given, 🔄 without one', () => {
		const turning = render_no_run(NOW, { sessions, spinner: '⠋' }).join('\n')
		const still = render_no_run(NOW, { sessions }).join('\n')

		expect(turning).toMatch(/⠋ +0″ {2}kit-main/u)
		expect(still).toMatch(/🔄 +0″ {2}kit-main/u)
	})

	it('draws no heading with no session at work', () => {
		expect(render_no_run(NOW, { sessions: [] }).join('\n')).not.toContain(HEADING)
	})
})
