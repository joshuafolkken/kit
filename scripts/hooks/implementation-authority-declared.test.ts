import { afterEach, describe, expect, it, vi } from 'vitest'
import { implementation_authority_fixture } from './implementation-authority-fixture'
import { no_filing_declaration } from './no-filing-declaration'

const { FROZEN_INSTALL, PLAIN, PRODUCER, REFUSED, ROOT, WORKTREE } =
	implementation_authority_fixture
const { declare, shell_at, under, verdict } = implementation_authority_fixture
const { END, is_declared } = no_filing_declaration

// joshuafolkken/kit#9224: the filing instruction and the work came in one prompt.
const FILING = '2, 3 を起票して\n仕上げをこのセッションでやってほしい'
const MERGE = 'git merge wip/theme'

afterEach(() => {
	vi.unstubAllEnvs()
})

function write_verdict(transcript_path: string): string | undefined {
	return verdict(transcript_path, PRODUCER, 'Write')
}

describe('no-filing production authority — a session declaration', () => {
	it('allows the producer under a prompt without the phrase once declared', () => {
		const declared = declare(under(PLAIN))

		expect(write_verdict(declared)).toBeUndefined()
	})

	it('refuses the producer once the declaration is ended', () => {
		const ended = declare(declare(under(PLAIN)), END)

		expect(write_verdict(ended)).toContain(REFUSED)
	})

	it('refuses under the end phrase itself, though it says no filing', () => {
		const ending = declare(under(END))

		expect(write_verdict(ending)).toContain(REFUSED)
	})

	it('does not carry a declaration into another session', () => {
		declare(under(PLAIN))

		expect(write_verdict(under(PLAIN))).toContain(REFUSED)
	})
})

describe('no-filing production authority — a declaration beside a filing instruction', () => {
	it.each(['Edit', 'Write'])('allows the producer’s %s and keeps the declaration', (tool_name) => {
		const declared = declare(under(FILING))

		expect(verdict(declared, PRODUCER, tool_name)).toBeUndefined()
		expect(is_declared(declared)).toBe(true)
	})

	it.each([MERGE, 'git merge --ff-only wip/theme', FROZEN_INSTALL])(
		'allows `%s` in the producer’s worktree',
		(command) => {
			const transcript_path = declare(under(FILING))

			expect(shell_at({ transcript_path, command })).toBeUndefined()
		},
	)

	it.each([
		['a merge naming its tree', { command: `git -C ${WORKTREE} merge wip/theme` }],
		['a merge outside a worktree', { command: MERGE, cwd: ROOT }],
		['a merge from the main line', { command: MERGE, unit: {} }],
		[
			'a merge from another subagent',
			{ command: MERGE, unit: { ...PRODUCER, agent_type: 'investigator' } },
		],
	])('refuses %s', (_name, call) => {
		const transcript_path = declare(under(FILING))

		expect(shell_at({ transcript_path, ...call })).toContain(REFUSED)
	})
})

describe('no-filing production authority — a filing instruction without a declaration', () => {
	it.each(['Edit', 'Write'])('refuses the producer’s %s', (tool_name) => {
		expect(verdict(under(FILING), PRODUCER, tool_name)).toContain(REFUSED)
	})

	it.each([MERGE, FROZEN_INSTALL])('refuses `%s`', (command) => {
		expect(shell_at({ transcript_path: under(FILING), command })).toContain(REFUSED)
	})

	it('refuses the producer after an ended declaration', () => {
		const ended = declare(declare(under(FILING)), END)

		expect(write_verdict(ended)).toContain(REFUSED)
	})
})
