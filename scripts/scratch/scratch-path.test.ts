import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { scratch_path } from './scratch-path'

const HANDOFF_BRIEF = 'scripts/run/handoff/run-handoff-brief.ts'
const MAKE_DIRECTORY_CALL = 'mkdtempSync('
const PREFIX = 'session-'
const NAME = 'comment.md'
const CHECKOUT_PREFIX = 'scratch-path-'
const create_directory = temporary_directory()

describe('scratch_path.fresh', () => {
	it('gives two sessions of one checkout two different paths for the same name', () => {
		const cwd = create_directory(CHECKOUT_PREFIX)
		const first = scratch_path.fresh(cwd, PREFIX, NAME)
		const second = scratch_path.fresh(cwd, PREFIX, NAME)

		expect(first).not.toBe(second)
		expect(path.basename(first)).toBe(NAME)
		expect(first.startsWith(path.join('.josh', 'tmp', PREFIX))).toBe(true)
	})

	it('makes the directory the path sits in', () => {
		const cwd = create_directory(CHECKOUT_PREFIX)
		const directory = path.join(cwd, path.dirname(scratch_path.fresh(cwd, PREFIX, NAME)))

		expect(readdirSync(directory)).toStrictEqual([])
	})

	it('is the one fresh-path maker: the hand-off brief makes no directory of its own', () => {
		const source = readFileSync(HANDOFF_BRIEF, 'utf8')

		expect(source).not.toContain(MAKE_DIRECTORY_CALL)
		expect(source).toContain('scratch_path.fresh(')
	})
})

describe('scratch_path.is_file_name', () => {
	it.each([NAME, 'issue-9168_body.md', 'a'])('accepts %s', (name) => {
		expect(scratch_path.is_file_name(name)).toBe(true)
	})

	it.each(['', '.', '..', '../x.md', 'a/b.md', 'a b.md'])('refuses "%s"', (name) => {
		expect(scratch_path.is_file_name(name)).toBe(false)
	})
})
