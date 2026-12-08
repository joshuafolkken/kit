import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// joshuafolkken/kit#9539: a reviewer and a lane learned how to write a record file and run a throwaway
// script only from a refusal. The reviewer and lane guidance names both before the shell call.
const GUIDES = [
	'prompts/review.md',
	'.claude/agents/reviewer.md',
	'.claude/agents/reviewer-verification.md',
	'prompts/collaboration-workflow/output-bounds.md',
]

// How far after `Write` the guidance names `Edit`, so the two read as one instruction.
const WRITE_TO_EDIT = 40

function text_of(file: string): string {
	return readFileSync(path.join(process.cwd(), file), 'utf8')
}

describe('record file and throwaway script guidance', () => {
	it.each(GUIDES)('%s names Write then Edit for a record file', (file) => {
		const text = text_of(file)
		const after_write = text.split('Write').slice(1)

		expect(text).toContain('review-N-')
		expect(after_write.some((tail) => tail.slice(0, WRITE_TO_EDIT).includes('Edit'))).toBe(true)
	})

	it.each(GUIDES)('%s names scratch:run for a throwaway script', (file) => {
		expect(text_of(file)).toContain('pnpm josh scratch:run <path>')
	})
})
