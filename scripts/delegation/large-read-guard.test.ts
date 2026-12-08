import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { hook_context_fixture } from '#tools/hooks/hook-context-fixture'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { large_read_rewrite, large_reads, SWITCH_ENV_KEY } from './large-read-guard'

// joshuafolkken/kit#9535: a whole-file Read of a large file is given a `limit` that fits the budget,
// with a note saying what is left; any other read goes on as typed.

const make_directory = temporary_directory('suite')
const WORK_DIRECTORY = make_directory('large-read-guard-')
const LINE_BYTES = 100
const LARGE_LINES = 400
const SMALL_BYTES = 1000
const context = hook_context_fixture.of(WORK_DIRECTORY, {})
const SWITCHED_OFF = hook_context_fixture.of(WORK_DIRECTORY, { [SWITCH_ENV_KEY]: 'off' })
const subject_counter = { value: 0 }

function no_tail(): string {
	return ''
}

function subject_file(body: string, extension = '.md'): string {
	subject_counter.value += 1
	const target = path.join(WORK_DIRECTORY, `subject-${String(subject_counter.value)}${extension}`)

	writeFileSync(target, body)

	return target
}

function large_file(): string {
	return subject_file(`${'x'.repeat(LINE_BYTES - 1)}\n`.repeat(LARGE_LINES))
}

function read_of(
	file_path: string,
	slice: Record<string, unknown> = {},
): {
	name: string
	input: Record<string, unknown>
} {
	return { name: 'Read', input: { file_path, ...slice } }
}

describe('large_read_rewrite — a whole read of a large file', () => {
	it('is given the lines that fit in the budget, with a note on the rest', () => {
		const target = large_file()
		const limit = Math.floor(large_reads.LARGE_READ_BYTES / LINE_BYTES)
		const result = large_read_rewrite(read_of(target), no_tail, context)

		expect(result?.input).toStrictEqual({ file_path: target, limit })
		expect(result?.note).toBe(large_reads.note_of({ limit, total: LARGE_LINES }))
		expect(result?.note).toContain(`offset: ${String(limit + 1)}`)
	})
})

describe('large_read_rewrite — calls it leaves alone', () => {
	it('leaves a whole read of a small file', () => {
		const target = subject_file('x'.repeat(SMALL_BYTES))

		expect(large_read_rewrite(read_of(target), no_tail, context)).toBeUndefined()
	})

	it('leaves a whole read of a file exactly at the limit', () => {
		const target = subject_file('x'.repeat(large_reads.LARGE_READ_BYTES))

		expect(large_read_rewrite(read_of(target), no_tail, context)).toBeUndefined()
	})

	it.each(['.png', '.PDF', '.ipynb'])('leaves a whole read of a large %s file', (extension) => {
		const target = subject_file('x'.repeat(large_reads.LARGE_READ_BYTES + 1), extension)

		expect(large_read_rewrite(read_of(target), no_tail, context)).toBeUndefined()
	})

	it.each([{ offset: 100 }, { limit: 50 }])(
		'leaves a sliced read of a large file (%o)',
		(slice) => {
			const call = read_of(large_file(), slice)

			expect(large_read_rewrite(call, no_tail, context)).toBeUndefined()
		},
	)

	it('leaves a read of a file that cannot be stat-ed', () => {
		const call = read_of(path.join(WORK_DIRECTORY, 'none.md'))

		expect(large_read_rewrite(call, no_tail, context)).toBeUndefined()
	})

	it('leaves the read when the switch is off', () => {
		const call = read_of(large_file())

		expect(large_read_rewrite(call, no_tail, SWITCHED_OFF)).toBeUndefined()
	})
})
