import { stripVTControlCharacters } from 'node:util'
import { MS_PER_MINUTE, MS_PER_SECOND } from '#scripts/lib/timeouts'
import { run_board_fit, type DetailPart } from '#scripts/run/board/run-board-fit'
import { run_board_label_pair } from '#scripts/run/board/run-board-label-pair'
import type { AgentSession, SessionAgent } from '#scripts/run/board/run-board-sessions'
import { run_board_theme } from '#scripts/run/board/theme/run-board-theme'
import { run_board_theme_defs } from '#scripts/run/board/theme/run-board-theme-defs'
import { describe, expect, it } from 'vitest'
import { run_board_render_agents } from './run-board-render-agents'
import { run_board_render_fixture } from './run-board-render-fixture'

// The 🤖 agents section: each session at work with its agents under it, every column lined up in
// terminal columns whatever the names, in every theme.

const { NOW, header, lines_of } = run_board_render_fixture
const { agents_part } = run_board_render_agents
const { width_of } = run_board_fit
const HOUR = 60 * MS_PER_MINUTE
const NARROW = 50
const INDENT = run_board_fit.ROW_INDENT
// The indent, the icon's two columns and a blank, the time's eight, then the gap.
const NAME_START = INDENT.length + 2 + 1 + 8 + 2
const JAPANESE = '起票しない相談の続き'
const ASKED = 'Build the section'
const LONG_NAME = 'a name far longer than a pane of fifty columns has room for'
const HOUR_SPAN = '1°12′00″'
const LONG_SPAN = '12°34′'

function agent(extra: Partial<SessionAgent> = {}): SessionAgent {
	return {
		id: 'a1',
		type: 'producer',
		description: ASKED,
		started_ms: NOW - 72 * MS_PER_MINUTE,
		wrote_ms: NOW - 16 * MS_PER_SECOND,
		...extra,
	}
}

const REVIEWER = agent({
	id: 'a2',
	type: 'reviewer',
	description: '差分を読む',
	started_ms: NOW - 32 * MS_PER_MINUTE,
	wrote_ms: NOW - 14 * MS_PER_MINUTE,
})
const LONG = agent({ type: 'Explore', started_ms: NOW - 12 * HOUR - 34 * MS_PER_MINUTE })

function session(name: string, agents: ReadonlyArray<SessionAgent> = []): AgentSession {
	return { id: name, name, status: 'busy', status_ms: NOW - 2 * HOUR, agents }
}

const SESSIONS: ReadonlyArray<AgentSession> = [
	session(JAPANESE, [agent(), REVIEWER]),
	{ ...session('kit-main', [LONG]), status: 'shell' },
	session(LONG_NAME),
]

// The line of one session with `status` since `ago_ms`, drawn with `spinner`.
function line_of(status: string, ago_ms: number, spinner?: string): string | undefined {
	const sessions = [{ ...session('kit-main'), status, status_ms: NOW - ago_ms }]

	return agents_part({ sessions, now_ms: NOW, spinner })?.lines[0]?.text
}

function part_of(columns?: number, sessions = SESSIONS): DetailPart {
	const part = agents_part({ sessions, now_ms: NOW, columns })
	if (part === undefined) throw new Error('no agents part')

	return part
}

function texts(is_detail: boolean, columns?: number): Array<string> {
	return part_of(columns)
		.lines.filter((line) => line.is_detail === is_detail)
		.map((line) => line.text)
}

// Where `mark` starts on a line, in terminal columns; -1 where the line does not hold it.
function column_of(line: string | undefined, mark: string): number {
	const [before = '', after] = (line ?? '').split(mark)

	return after === undefined ? -1 : width_of(before)
}

// Where each mark ends on the agent line of its place.
function agent_ends(marks: ReadonlyArray<string>): Array<number> {
	const lines = texts(true)

	return marks.map((mark, index) => column_of(lines[index], mark) + width_of(mark))
}

function widths(lines: ReadonlyArray<string>): Array<number> {
	return lines.map((line) => width_of(line))
}

describe('run_board_render_agents.agents_part', () => {
	it('draws nothing with no session at work', () => {
		expect(agents_part({ now_ms: NOW })).toBeUndefined()
		expect(agents_part({ sessions: [], now_ms: NOW })).toBeUndefined()
	})

	it('counts the sessions on its heading and on its folded line', () => {
		const part = part_of()

		expect(run_board_label_pair.bare(part.head.at(-1) ?? '')).toContain('── 🤖 agents 3 ─')
		expect(part.summary).toBe('3')
	})

	it('draws each session with its own agents under it, the agents details', () => {
		const leads = part_of().lines.map(({ text, is_detail }) => [
			text.trim().split(' ', 1)[0],
			is_detail,
		])

		expect(leads).toStrictEqual([
			['🔄', false],
			['🔨', true],
			['👀', true],
			['❔', false],
			['🔍', true],
			['🔄', false],
		])
	})

	it('counts a session’s agents once their lines are cut, and none where it has none', () => {
		const sessions = part_of().lines.filter((line) => !line.is_detail)

		expect(sessions.map((line) => line.cut?.slice(line.text.length))).toStrictEqual([
			'  ×2',
			'  ×1',
			'',
		])
		expect(texts(false).join('')).not.toContain('×')
	})
})

describe('run_board_render_agents.agents_part icons', () => {
	it.each([
		['producer', '🔨'],
		['kit:producer', '🔨'],
		['reviewer', '👀'],
		['reviewer-verification', '👀'],
		['investigator', '🔍'],
		['design-consultant', '🔍'],
		['Explore', '🔍'],
		['Plan', '📝'],
		['general-purpose', '🤖'],
	])('marks a %s agent with %s', (type, icon) => {
		const { lines } = part_of(undefined, [session('s', [agent({ type })])])

		expect(lines[1]?.text.trim().startsWith(`${icon} `)).toBe(true)
	})
})

describe('run_board_render_agents.agents_part session line', () => {
	it.each([
		['busy', undefined, '🔄 2°00′05″  kit-main'],
		['busy', '⠋', '⠋  2°00′05″  kit-main'],
		['idle', '⠋', '⏳ 2°00′05″  kit-main'],
		['shell', '⠋', '❔ 2°00′05″  shell  kit-main'],
	])('draws a %s session with the spinner %s', (status, spinner, line) => {
		const since = 2 * HOUR + 5 * MS_PER_SECOND

		expect(line_of(status, since, spinner)).toBe(`${INDENT}${line}`)
	})

	it.each([
		[22 * MS_PER_SECOND, '     22″'],
		[12 * MS_PER_MINUTE + 34 * MS_PER_SECOND, '  12′34″'],
		[17 * HOUR + 3 * MS_PER_MINUTE + 4 * MS_PER_SECOND, '  17°03′'],
	])('draws the time since its status began, %i ms, right-aligned', (since, time) => {
		expect(line_of('busy', since)).toBe(`${INDENT}🔄 ${time}  kit-main`)
	})
})

describe('run_board_render_agents.agents_part columns', () => {
	it('starts every name, or the status word before it, in one column', () => {
		const [first, second, third] = texts(false)

		expect([
			column_of(first, JAPANESE),
			column_of(second, 'shell  kit-main'),
			column_of(third, LONG_NAME),
		]).toStrictEqual([NAME_START, NAME_START, NAME_START])
	})

	it('ends every elapsed time in one column, `1°12′00″`, `32′00″` and `12°34′`', () => {
		const ends = agent_ends([HOUR_SPAN, '32′00″', LONG_SPAN])

		expect(ends[0]).toBeGreaterThan(0)
		expect(new Set(ends).size).toBe(1)
	})

	it('ends every quiet time in one column, seconds and minutes', () => {
		expect(new Set(agent_ends(['16″', '14′00″', '16″'])).size).toBe(1)
	})

	it('starts what each agent was asked in one column, its type short or long', () => {
		const starts = texts(true).map((line) => column_of(line, line.includes(ASKED) ? ASKED : '差分'))

		expect(starts[0]).toBeGreaterThan(0)
		expect(new Set(starts).size).toBe(1)
	})
})

describe('run_board_render_agents.agents_part on a pane of 50 columns', () => {
	it('keeps every line, its count included, within the pane', () => {
		const drawn = part_of(NARROW).lines.flatMap((line) => [line.text, line.cut ?? ''])

		expect(Math.max(...widths(drawn))).toBeLessThanOrEqual(NARROW)
	})

	it('keeps each icon and whole time, cutting only the name too long for the pane', () => {
		const [first, second, third] = texts(false, NARROW)

		expect(first?.endsWith(`🔄 2°00′00″  ${JAPANESE}`)).toBe(true)
		expect(second?.endsWith('❔ 2°00′00″  shell  kit-main')).toBe(true)
		expect(third).toMatch(/🔄 2°00′00″ {2}a name far .*…$/u)
	})

	it('keeps the count two blanks after a name cut to make room for it', () => {
		const { lines } = part_of(NARROW, [session(LONG_NAME, [agent(), REVIEWER])])

		expect(lines[0]?.cut).toMatch(/🔄 2°00′00″ {2}a name far .*… {2}×2$/u)
		expect(width_of(lines[0]?.cut ?? '')).toBeLessThanOrEqual(NARROW)
	})
})

describe('run_board_render_agents.agents_part in every theme', () => {
	it.each(run_board_theme_defs.THEMES)('keeps every line its width in %s', (theme) => {
		const idle = { ...session('idle one', [agent()]), status: 'idle' }
		const lines = part_of(undefined, [...SESSIONS, idle]).lines.map((line) => line.text)
		const drawn = lines.map((line) =>
			stripVTControlCharacters(run_board_theme.restyle(theme, line)),
		)

		expect(widths(drawn)).toStrictEqual(widths(lines))
		expect(drawn.join('')).not.toContain('🔨')
	})
})

describe('run_board_render.render agents', () => {
	it.each(['screen', 'chat'] as const)('draws the section on a %s frame', (form) => {
		const frame = lines_of(header({ form, sessions: SESSIONS })).join('\n')

		expect(frame).toContain('🤖 agents 3')
		expect(frame).toContain(JAPANESE)
		expect(frame).toContain(ASKED)
	})

	it('draws no heading where no session is at work', () => {
		expect(lines_of(header({ sessions: [] })).join('\n')).not.toContain('🤖 agents')
	})
})
