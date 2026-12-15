import { describe, expect, it } from 'vitest'
import { command_block } from './command-block'
import { stop_rules } from './stop-rules'
import { stop_rules_fixture } from './stop-rules-fixture'

const { prose_context: context } = stop_rules_fixture

const FENCE = '```'
const TABLE_REPLY = '| step | command |\n| --- | --- |\n| 1 | `pnpm josh run:board --theme dark` |'

describe('command_block.has_inline_command', () => {
	it('flags a command in a table cell', () => {
		expect(command_block.has_inline_command(TABLE_REPLY)).toBe(true)
	})

	it('flags a command in a bullet item', () => {
		expect(command_block.has_inline_command('- run `gh pr view 12 --web` to look')).toBe(true)
	})

	it('flags a chained span in a numbered item', () => {
		expect(command_block.has_inline_command('1. `cd /tmp/x && make`')).toBe(true)
	})

	it('ignores a command inside a fenced block', () => {
		const message = `${FENCE}sh\n- \`pnpm josh run:board --theme dark\`\n${FENCE}`

		expect(command_block.has_inline_command(message)).toBe(false)
	})

	it('does not flag a bare command name in a bullet', () => {
		expect(command_block.has_inline_command('- `pnpm josh gate` passed')).toBe(false)
	})

	it('does not flag a command in a prose line', () => {
		const message = 'Run `pnpm josh run:board --theme dark` when ready.'

		expect(command_block.has_inline_command(message)).toBe(false)
	})
})

describe('command_block.has_inline_command — a command handed over, not cited', () => {
	it.each([
		['a code expression with `&&`', '- `ready && !done` is inverted'],
		['a bare code expression with `&&`', '- `ready && !done`'],
		['a command cited as evidence', '- `pnpm josh test:related x` — green'],
		[
			'a command cell followed by its result',
			'| 1 | `git log main..wip/x --oneline` | 3 checkpoints |',
		],
		['an explained command', '1. `pnpm josh git:checkpoint <name> "<what>"` merges the branch'],
	])('does not flag %s', (_case, message) => {
		expect(command_block.has_inline_command(message)).toBe(false)
	})

	it('flags a list item whose run word leads the command', () => {
		expect(command_block.has_inline_command('- 実行 `pnpm josh run:board --theme dark`')).toBe(true)
	})
})

describe('stop_rules.stop_outcome — command block', () => {
	it('sends back a reply with a command in a table cell, naming the section', () => {
		const { reason } = stop_rules.stop_outcome(context({ message: TABLE_REPLY }))

		expect(reason).toContain(command_block.REASON)
	})

	it('stands down in a headless session, whose reply has no reader', () => {
		const headless = context({ message: TABLE_REPLY, headless_agent: true })

		expect(stop_rules.stop_outcome(headless).reason).toBeUndefined()
	})
})
