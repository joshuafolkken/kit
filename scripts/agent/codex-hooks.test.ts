import { hook_launch } from '#scripts/init/hook-launch'
import { describe, expect, it } from 'vitest'
import { codex_hooks, type HookConfig } from './codex-hooks'

const PRETOOL_GUARD = hook_launch.hook_launch_command('pretool-guard')
const FORMAT_EDITED = hook_launch.hook_launch_command('format-edited')
const PROMPT_ECHO = "echo 'rule'"
const TOOL_MATCHER = 'Bash|Edit'
const PROMPT_TIMEOUT = 10
const COMMAND_TYPE = 'command'
const STOP_GUARD = 'pnpm josh stop:guard'
const STOP_GUARD_HOOK = 'stop-guard'

function claude_settings(): HookConfig {
	return {
		hooks: {
			UserPromptSubmit: [
				{
					matcher: '',
					hooks: [{ type: COMMAND_TYPE, command: PROMPT_ECHO, timeout: PROMPT_TIMEOUT }],
				},
			],
			PreToolUse: [
				{ matcher: TOOL_MATCHER, hooks: [{ type: COMMAND_TYPE, command: PRETOOL_GUARD }] },
			],
			PostToolUse: [{ matcher: 'Edit', hooks: [{ type: COMMAND_TYPE, command: FORMAT_EDITED }] }],
			Stop: [{ matcher: '', hooks: [{ type: COMMAND_TYPE, command: STOP_GUARD }] }],
		},
	}
}

function derived_group(event: string): HookConfig['hooks'][string][number] {
	const group = codex_hooks.codex_hook_config(claude_settings()).hooks[event]?.[0]
	if (group === undefined) throw new Error(`Missing ${event} group`)

	return group
}

function derived_command(event: string): string | undefined {
	return derived_group(event).hooks[0]?.command
}

describe('codex_hook_config', () => {
	it('routes the pretool and posttool guards through the Codex adapter', () => {
		expect(derived_command('PreToolUse')).toBe(codex_hooks.adapter_command('pretool'))
		expect(derived_command('PostToolUse')).toBe(codex_hooks.adapter_command('posttool'))
	})

	it('adds apply_patch and the shell tools to the tool-event matchers only', () => {
		expect(derived_group('PreToolUse').matcher).toBe(
			`${TOOL_MATCHER}|apply_patch|functions.apply_patch|exec_command|functions.exec_command|exec|functions.exec`,
		)
		expect(derived_group('PostToolUse').matcher).toBe(
			'Edit|apply_patch|functions.apply_patch|exec_command|functions.exec_command|exec|functions.exec',
		)
		expect(derived_group('Stop').matcher).toBe('')
	})

	it('drops the matcher Codex ignores on UserPromptSubmit and keeps every other field', () => {
		expect(derived_group('UserPromptSubmit')).toStrictEqual({
			hooks: [{ type: COMMAND_TYPE, command: PROMPT_ECHO, timeout: PROMPT_TIMEOUT }],
		})
	})

	it('passes a command the adapter does not replace through unchanged', () => {
		expect(derived_command('Stop')).toBe(STOP_GUARD)
	})

	it('keeps the Claude event order', () => {
		const settings = claude_settings()
		const events = Object.keys(codex_hooks.codex_hook_config(settings).hooks)

		expect(events).toStrictEqual(Object.keys(settings.hooks))
	})
})

describe('codex_hook_config Claude-only hooks', () => {
	it('leaves out the subagent model notice, which reads a result no Codex tool returns', () => {
		const command = hook_launch.hook_launch_command('subagent-model-notice')
		const settings = claude_settings()
		const notice = { matcher: 'Agent|Task', hooks: [{ type: COMMAND_TYPE, command }] }

		settings.hooks['PostToolUse']?.push(notice)

		expect(codex_hooks.codex_hook_config(settings)).toStrictEqual(
			codex_hooks.codex_hook_config(claude_settings()),
		)
	})
})

// Codex names no project root, so every launcher it runs is named under the root git resolves.
describe('codex_hook_config launcher root', () => {
	it('names the root git resolves for a launcher the adapter does not replace', () => {
		const launched = hook_launch.hook_launch_command(STOP_GUARD_HOOK)
		const settings = {
			hooks: { Stop: [{ matcher: '', hooks: [{ type: COMMAND_TYPE, command: launched }] }] },
		}
		const { hooks } = codex_hooks.codex_hook_config(settings)

		expect(hooks['Stop']?.[0]?.hooks[0]?.command).toBe(
			hook_launch.hook_launch_command(STOP_GUARD_HOOK, hook_launch.CODEX_ROOT),
		)
	})

	it('names the root git resolves for the adapter', () => {
		expect(codex_hooks.adapter_command('pretool')).toContain(`"${hook_launch.CODEX_ROOT}/`)
	})
})

describe('codex_hooks_text', () => {
	it('prints tab-indented JSON with a trailing newline', () => {
		const text = codex_hooks.codex_hooks_text(JSON.stringify(claude_settings()))

		expect(text.endsWith('}\n')).toBe(true)
		expect(text).toContain('\n\t"hooks": {')
		expect(JSON.parse(text)).toStrictEqual(codex_hooks.codex_hook_config(claude_settings()))
	})
})
