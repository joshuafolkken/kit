import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it } from 'vitest'
import { selfcheck_dismiss, type Dismissal } from './selfcheck-dismiss'

const README_TARGET = 'README.md:17'
const LABEL = 'name repos (renamed to targets)'
const README_HIT = `${README_TARGET} ${LABEL}`
const DOC_HIT = `docs/a.md:3 ${LABEL}`
const STALE = { text: [README_HIT, DOC_HIT].join('\n'), exit_code: 1 }
const README: Dismissal = { target: README_TARGET, reason: 'names the local-repos check' }
const create_directory = temporary_directory()
const DOC: Dismissal = { target: 'docs/a.md:3', reason: 'a repo, not a target' }

describe('selfcheck_dismiss.parse', () => {
	it('reads <path>:<line>=<reason>, keeping an = inside the reason', () => {
		expect(selfcheck_dismiss.parse(`${README_TARGET}=a = b`)).toEqual({
			target: README_TARGET,
			reason: 'a = b',
		})
	})

	it.each([
		['a blank reason', `${README_TARGET}=  `],
		['no reason', README_TARGET],
		['no line number', 'README.md=why'],
		['a blank word', `${README_TARGET}:=why`],
	])('refuses %s', (_name, value) => {
		expect(selfcheck_dismiss.parse(value)).toBeUndefined()
	})
})

describe('selfcheck_dismiss.apply', () => {
	it('passes once every stale line is dismissed', () => {
		expect(selfcheck_dismiss.apply(STALE, [README, DOC])).toEqual({
			stale: { text: 'ok', exit_code: 0 },
			dismissed: [README, DOC],
			unmatched: [],
		})
	})

	it('still exits 1 while a stale line is left standing', () => {
		expect(selfcheck_dismiss.apply(STALE, [README]).stale).toEqual({ text: DOC_HIT, exit_code: 1 })
	})

	it('names a dismissal no stale line matches', () => {
		const stray: Dismissal = { target: 'docs/b.md:9', reason: 'gone' }

		expect(selfcheck_dismiss.apply(STALE, [stray]).unmatched).toEqual([stray])
	})

	// The review of kit#9993: a real stale term sharing the dismissed false positive's line stays.
	it('leaves a line holding two stale terms to a <path>:<line>:<word> dismissal', () => {
		const shared = { text: [README_HIT, `${README_TARGET} name hooks`].join('\n'), exit_code: 1 }
		const by_word: Dismissal = { target: `${README_TARGET}:repos`, reason: README.reason }

		expect(selfcheck_dismiss.apply(shared, [README]).unmatched).toEqual([README])
		expect(selfcheck_dismiss.apply(shared, [by_word])).toEqual({
			stale: { text: `${README_TARGET} name hooks`, exit_code: 1 },
			dismissed: [by_word],
			unmatched: [],
		})
	})

	it('never turns a failed search into a pass', () => {
		const failed = { text: 'search failed: name repos', exit_code: 2 }

		expect(selfcheck_dismiss.apply(failed, []).stale).toEqual(failed)
	})
})

describe('selfcheck_dismiss.record_lines and current', () => {
	let root = ''

	beforeEach(() => {
		root = create_directory('selfcheck-dismiss-')
		writeFileSync(path.join(root, 'README.md'), 'the `local-repos` check\n')
	})

	it('lists a recorded dismissal once while its file is unchanged', async () => {
		const lines = await selfcheck_dismiss.record_lines(root, [README])
		const record = ['- rf: other', ...lines, ...lines].join('\n')

		expect(lines[0]).toMatch(/^- qd: [\da-f]+ README\.md:17 names the local-repos check$/u)
		expect(await selfcheck_dismiss.current(root, record)).toEqual([README])
		expect(selfcheck_dismiss.described(README)).toBe('README.md:17 — names the local-repos check')
	})

	it('drops a dismissal once its file changed', async () => {
		const lines = await selfcheck_dismiss.record_lines(root, [README])

		writeFileSync(path.join(root, 'README.md'), 'edited\n')

		expect(await selfcheck_dismiss.current(root, lines.join('\n'))).toEqual([])
	})
})
