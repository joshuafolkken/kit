import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { eslint_daemon } from '#scripts/lint/eslint-daemon'
import { eslint_trim } from '#scripts/lint/eslint-trim'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
	format_edited_file,
	plan_commands,
	resolve_invocations,
	type CommandRunner,
} from './format-edited-file'
import {
	ESLINT,
	make_directory_helpers,
	payload_for,
	PRETTIER,
	RAN_CLEANLY,
	recording_runner,
} from './format-edited-file-fixtures'

const OXLINT = 'oxlint'
const make_directory = temporary_directory('suite')
const OXLINT_PROJECT = make_directory('format-edited-oxlint-')
const ESLINT_PROJECT = make_directory('format-edited-eslint-only-')
const { write_fixture, plan_commands_in } = make_directory_helpers(OXLINT_PROJECT)

writeFileSync(path.join(OXLINT_PROJECT, 'oxlint.config.ts'), 'export default {}\n')
writeFileSync(path.join(ESLINT_PROJECT, 'eslint.config.js'), 'export default []\n')

afterEach(() => {
	vi.restoreAllMocks()
})

async function runs_of(name: string): Promise<ReadonlyArray<string>> {
	const runs: Array<string> = []

	await format_edited_file(payload_for(write_fixture(name)), recording_runner(runs), OXLINT_PROJECT)

	return runs
}

function oxlint_reporting_runner(stdout: string): CommandRunner {
	return async (command) => {
		await Promise.resolve()

		return command.bin === OXLINT ? { exit_code: 1, stdout } : RAN_CLEANLY
	}
}

describe('plan_commands — a project with an Oxlint configuration', () => {
	it('fixes the edited file with Oxlint, then formats it', () => {
		const file_path = write_fixture('app.ts')
		const [lint, format] = plan_commands_in(file_path)

		expect(lint?.bin).toBe(OXLINT)
		expect(lint?.command_arguments).toEqual([
			file_path,
			'--format=unix',
			'--no-error-on-unmatched-pattern',
			'--fix',
		])
		expect(format?.bin).toBe(PRETTIER)
	})

	it('only formats a file no linter reads', () => {
		const bins = plan_commands_in(write_fixture('notes.md')).map((command) => command.bin)

		expect(bins).toEqual([PRETTIER])
	})

	it('reaches Oxlint through one route, with no daemon before it', () => {
		const [lint] = plan_commands_in(write_fixture('routed.ts'))

		expect(resolve_invocations(lint ?? { bin: '', command_arguments: [] }, OXLINT_PROJECT)).toEqual(
			[expect.objectContaining({ command_arguments: expect.arrayContaining(['--fix']) })],
		)
	})
})

describe('plan_commands — a project with only an ESLint configuration', () => {
	it('keeps the ESLint route', () => {
		const file_path = path.join(ESLINT_PROJECT, 'app.ts')

		writeFileSync(file_path, '\n')

		expect(plan_commands(file_path, ESLINT_PROJECT).map((command) => command.bin)).toEqual([
			ESLINT,
			PRETTIER,
		])
	})
})

describe('format_edited_file — a project with an Oxlint configuration', () => {
	it('returns the problems Oxlint could not fix', async () => {
		const problem = 'app.ts:1:1: Unexpected `any`. [Error/typescript(no-explicit-any)]'
		const payload = payload_for(write_fixture('unfixed.ts'))

		await expect(
			format_edited_file(payload, oxlint_reporting_runner(problem), OXLINT_PROJECT),
		).resolves.toContain(problem)
	})

	it.each([
		['a source file', 'edited.ts', [OXLINT, PRETTIER]],
		['a linter configuration input', 'tsconfig.json', [PRETTIER]],
	])('leaves the ESLint daemon alone after an edit to %s', async (_label, name, bins) => {
		const daemon_calls = [
			vi.spyOn(eslint_daemon, 'read_record'),
			vi.spyOn(eslint_daemon, 'remember_after_edit').mockReturnValue(),
			vi.spyOn(eslint_daemon, 'record_call').mockReturnValue(),
			vi.spyOn(eslint_trim, 'trim').mockResolvedValue(false),
		]

		await expect(runs_of(name)).resolves.toEqual(bins)

		for (const call of daemon_calls) expect(call).not.toHaveBeenCalled()
	})
})
