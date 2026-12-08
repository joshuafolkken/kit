import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { prompt_hooks } from '#tools/hooks/prompt-hooks'
import { describe, expect, it } from 'vitest'
import { step_zero_notice } from './step-zero-notice'

// The `UserPromptSubmit` hooks are injected into the conversation on **every user turn**, and what
// is injected is then re-read as accumulated context on every turn after it. joshuafolkken/kit#967
// cut them by applying the same rule a resident document follows since
// kit#964: state the trigger and point at the body, which is in `CLAUDE.md` and is already loaded.
// joshuafolkken/kit#2889 cut them again, to a trigger and a pointer.
//
// joshuafolkken/kit#2994 took the last echo off the prompt altogether: the Step 0 reminder fires on
// the first runtime `Edit` / `Write` of a session (`step-zero-notice.ts`), the moment its trigger —
// "before writing any implementation code" — names, so a question that writes nothing carries none
// of it. This suite pins that no echo comes back, that the moved reminder kept the trigger and the
// pointer, and that the Step 0 it points at still exists.

// What the reminder must keep: the trigger, the shape the reader is asked for, and the pointer.
const REMINDER_DIRECTIVES: ReadonlyArray<string> = [
	'before writing any implementation code',
	'Now / Change / Check',
	'every change with its test',
	'Code Change Rules Step 0 in CLAUDE.md',
]

const SETTINGS_PATH = fileURLToPath(new URL('../../.claude/settings.json', import.meta.url))
const CLAUDE_MD_PATH = fileURLToPath(new URL('../../CLAUDE.md', import.meta.url))
const STEP_ZERO_START = '0. **Work summary + test declaration**'
const STEP_ONE_START = '1. **Refactor first**'
const ECHO_COMMAND_PREFIX = 'echo '

function step_zero(): string {
	const text = readFileSync(CLAUDE_MD_PATH, 'utf8')

	return text.slice(text.indexOf(STEP_ZERO_START), text.indexOf(STEP_ONE_START))
}

// Read through the same parser `josh cost` prices these with (joshuafolkken/kit#1151), so the suite
// and the report agree about what "the injected text" is.
function prompt_hook_commands(): ReadonlyArray<string> {
	return prompt_hooks.user_prompt_hook_commands(readFileSync(SETTINGS_PATH, 'utf8'))
}

describe('the per-turn hooks inject no reminder text', () => {
	it('still runs a prompt hook (the session-language line)', () => {
		expect(prompt_hook_commands().length).toBeGreaterThan(0)
	})

	it('echoes nothing into a prompt that writes no code', () => {
		expect(
			prompt_hook_commands().filter((command) => command.startsWith(ECHO_COMMAND_PREFIX)),
		).toEqual([])
	})
})

describe('the Edit-time reminder kept the trigger and the pointer', () => {
	it.each(REMINDER_DIRECTIVES)('the reminder still states %j', (directive) => {
		expect(step_zero_notice.NOTICE.toLowerCase()).toContain(directive.toLowerCase())
	})
})

describe('the Step 0 the reminder points at kept every directive', () => {
	it('finds Step 0 in CLAUDE.md', () => {
		expect(step_zero()).toContain(STEP_ZERO_START)
	})
})
