import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { delivered_rules } from '#scripts/rules/delivered-rules'
import { hook_context_fixture } from '#tools/hooks/hook-context-fixture'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hook_ledger } from './hook-ledger'

// joshuafolkken/kit#9535: the hook gives a whole read of a large file its `limit` after the guards'
// verdict, so the duplicate-read guard judges the read as typed and the emitted call carries the limit.

vi.mock('#scripts/delegation/duplicate-read-guard', () => ({ duplicate_read_outcome: vi.fn() }))

const { duplicate_read_outcome } = await import('#scripts/delegation/duplicate-read-guard')
const { pretool_guard } = await import('./pretool-guard')

const WORK_DIRECTORY = temporary_directory('suite')('pretool-guard-large-read-')
const TRANSCRIPT = path.join(WORK_DIRECTORY, 'session.jsonl')
const TARGET = path.join(WORK_DIRECTORY, 'large.md')
const LINE_BYTES = 100
const LARGE_LINES = 400
const CLEAR = { reason: undefined, notice: undefined, fault: undefined }
const context = hook_context_fixture.of(WORK_DIRECTORY, {})

writeFileSync(TRANSCRIPT, '')
writeFileSync(TARGET, `${'x'.repeat(LINE_BYTES - 1)}\n`.repeat(LARGE_LINES))

beforeEach(() => {
	vi.mocked(duplicate_read_outcome).mockReturnValue(CLEAR)
	vi.spyOn(delivered_rules, 'delivery').mockReturnValue(undefined)
	vi.spyOn(hook_ledger, 'record_reason').mockResolvedValue(undefined)
})

afterEach(() => {
	vi.restoreAllMocks()
})

function whole_read(): string {
	return JSON.stringify({
		tool_name: 'Read',
		tool_input: { file_path: TARGET },
		transcript_path: TRANSCRIPT,
	})
}

async function emitted_input(): Promise<unknown> {
	const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

	await pretool_guard.respond(whole_read(), context)

	const output: unknown = JSON.parse(String(write.mock.calls.at(0)?.[0] ?? '{}'))

	return output
}

describe('pretool_guard.respond — a whole read of a large file', () => {
	it('emits the read with a limit', async () => {
		expect(await emitted_input()).toMatchObject({
			hookSpecificOutput: { updatedInput: { file_path: TARGET, limit: expect.any(Number) } },
		})
	})

	it('has the duplicate-read guard judge the read as typed', async () => {
		await emitted_input()

		expect(duplicate_read_outcome).toHaveBeenCalledWith(whole_read(), { context })
	})
})
