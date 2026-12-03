import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it } from 'vitest'
import { step_zero_notice } from './step-zero-notice'

const ROOT = '/repo'
const RUNTIME_FILE = '/repo/scripts/hooks/example.ts'
const DOC_FILE = '/repo/docs/guide.md'
const PROMPT_FILE = '/repo/prompts/review.txt'
const EXTERNAL_FILE = '/elsewhere/memory/note.ts'
// Below `prompt-hook-brevity.test.ts`'s per-turn ceiling: the notice is still injected text.
const NOTICE_CEILING_BYTES = 256

const make_directory = temporary_directory()
const created: Array<string> = []

afterEach(() => {
	for (const transcript of created.splice(0)) {
		rmSync(step_zero_notice.stamp_path(transcript), { force: true })
	}
})

// A fresh transcript per case, so the once-per-session stamp never dedupes one case against another.
function fresh_transcript(): string {
	const directory = make_directory('step-zero-')
	const transcript = path.join(directory, 'transcript.jsonl')

	created.push(transcript)

	return transcript
}

function payload(tool_name: string, tool_input: unknown, transcript_path: string): string {
	return JSON.stringify({ tool_name, tool_input, transcript_path })
}

function edit_of(file_path: string, transcript: string, tool_name = 'Edit'): string {
	return payload(tool_name, { file_path }, transcript)
}

describe('step_zero_notice — when it speaks', () => {
	it.each(['Edit', 'Write'])('reminds on the first %s of a runtime file', (tool_name) => {
		const notice = step_zero_notice.notice(
			edit_of(RUNTIME_FILE, fresh_transcript(), tool_name),
			ROOT,
		)

		expect(notice).toBe(step_zero_notice.NOTICE)
	})

	it('speaks once per session, not on every edit', () => {
		const transcript = fresh_transcript()

		expect(step_zero_notice.notice(edit_of(RUNTIME_FILE, transcript), ROOT)).toBeDefined()
		expect(step_zero_notice.notice(edit_of(RUNTIME_FILE, transcript), ROOT)).toBeUndefined()
	})

	it('stays silent on a prompt that writes nothing (a read or a shell call)', () => {
		const transcript = fresh_transcript()

		expect(
			step_zero_notice.notice(payload('Read', { file_path: RUNTIME_FILE }, transcript), ROOT),
		).toBeUndefined()
		expect(
			step_zero_notice.notice(payload('Bash', { command: 'ls' }, transcript), ROOT),
		).toBeUndefined()
	})

	it.each([DOC_FILE, PROMPT_FILE, EXTERNAL_FILE])(
		'stays silent, without spending its stamp, on a non-runtime path %s',
		(file_path) => {
			const transcript = fresh_transcript()

			expect(step_zero_notice.notice(edit_of(file_path, transcript), ROOT)).toBeUndefined()
			expect(step_zero_notice.notice(edit_of(RUNTIME_FILE, transcript), ROOT)).toBeDefined()
		},
	)

	it('stays silent on a payload it cannot read', () => {
		expect(step_zero_notice.notice('{}', ROOT)).toBeUndefined()
	})
})

describe('step_zero_notice — a translated Codex patch', () => {
	it.each(['Edit', 'Write'])('classifies %s without recording a history notice', (tool_name) => {
		const raw_payload = JSON.stringify({ tool_name, tool_input: { file_path: RUNTIME_FILE } })
		const documentation_payload = JSON.stringify({ tool_name, tool_input: { file_path: DOC_FILE } })

		expect(step_zero_notice.is_runtime_edit(raw_payload, ROOT)).toBe(true)
		expect(step_zero_notice.is_runtime_edit(documentation_payload, ROOT)).toBe(false)
		expect(step_zero_notice.notice(raw_payload, ROOT)).toBeUndefined()
	})

	it('reminds when the runtime file is not the first one the patch lists', () => {
		const tool_input = { file_path: DOC_FILE, file_paths: [DOC_FILE, RUNTIME_FILE] }
		const raw_payload = payload('Edit', tool_input, fresh_transcript())

		expect(step_zero_notice.notice(raw_payload, ROOT)).toBe(step_zero_notice.NOTICE)
	})
})

describe('step_zero_notice — default root', () => {
	it.each(['.json', '.md', '.txt'])(
		'excludes a project scratch record with extension %s',
		(extension) => {
			const raw = edit_of(`/repo/.josh/tmp/approval${extension}`, fresh_transcript())

			expect(step_zero_notice.is_runtime_edit(raw, ROOT)).toBe(false)
		},
	)

	it.each(['.josh/tmp/code.ts', '.josh/tmp/../code.json', '.josh/tmp-other/approval.json'])(
		'keeps the runtime plan requirement for %s',
		(file_path) => {
			const raw = edit_of(file_path, fresh_transcript())

			expect(step_zero_notice.is_runtime_edit(raw, ROOT)).toBe(true)
		},
	)

	it('uses the current directory when no root is provided', () => {
		const file_path = path.join(process.cwd(), 'scripts/hooks/example.ts')
		const raw = JSON.stringify({ tool_name: 'Edit', tool_input: { file_path } })

		expect(step_zero_notice.is_runtime_edit(raw)).toBe(true)
	})
})

describe('step_zero_notice — the scratch area', () => {
	it.each(['.josh/tmp/scratch/x/gen.mjs', '/repo/.josh/tmp/scratch/chart.svg'])(
		'excludes any file in the scratch area: %s',
		(file_path) => {
			expect(step_zero_notice.is_runtime_file(file_path, ROOT, true)).toBe(false)
		},
	)

	it.each(['.josh/tmp/gen.mjs', '.josh/tmp/scratch/../gen.mjs', '.josh/tmp/scratch-other/gen.mjs'])(
		'keeps a script outside the scratch area runtime: %s',
		(file_path) => {
			expect(step_zero_notice.is_runtime_file(file_path, ROOT, true)).toBe(true)
		},
	)

	it('keeps a script under the system temporary directory runtime', () => {
		// A name of this suite's own, so no concurrent suite shares it.
		const file_path = path.join(tmpdir(), `${path.basename(make_directory('scratch-'))}-gen.mjs`)

		expect(step_zero_notice.is_runtime_file(file_path, ROOT, true)).toBe(true)
	})
})

describe('step_zero_notice — edits without history', () => {
	it.each(['null', '""', undefined])(
		'classifies edits with unavailable history %j',
		(transcript) => {
			for (const tool_name of ['Edit', 'Write']) {
				const history = transcript === undefined ? '' : `,"transcript_path":${transcript}`
				const raw = `{"tool_name":"${tool_name}","tool_input":{"file_path":"${RUNTIME_FILE}"}${history}}`

				expect(step_zero_notice.is_runtime_edit(raw, ROOT)).toBe(true)
				expect(step_zero_notice.notice(raw, ROOT)).toBeUndefined()
			}
		},
	)

	it.each([DOC_FILE, PROMPT_FILE, EXTERNAL_FILE])(
		'excludes a non-runtime edit of %s without history',
		(file_path) => {
			const raw = JSON.stringify({ tool_name: 'Edit', tool_input: { file_path } })

			expect(step_zero_notice.is_runtime_edit(raw, ROOT)).toBe(false)
		},
	)

	it('classifies every translated patch path without history', () => {
		const tool_input = { file_path: DOC_FILE, file_paths: [DOC_FILE, RUNTIME_FILE] }
		const raw = JSON.stringify({ tool_name: 'Edit', tool_input })

		expect(step_zero_notice.is_runtime_edit(raw, ROOT)).toBe(true)
	})

	it.each(['{}', 'invalid', '{"tool_name":"Read","tool_input":{"file_path":"app.ts"}}'])(
		'excludes an invalid or non-edit call %s',
		(raw) => {
			expect(step_zero_notice.is_runtime_edit(raw, ROOT)).toBe(false)
		},
	)
})

describe('step_zero_notice — what it says', () => {
	it.each([
		'before writing any implementation code',
		'Now / Change / Check',
		'every change with its test',
		'Code Change Rules Step 0 in CLAUDE.md',
		'against `prompts/performance.md`',
	])('states %j', (directive) => {
		expect(step_zero_notice.NOTICE.toLowerCase()).toContain(directive.toLowerCase())
	})

	it('stays under the injected-text ceiling', () => {
		expect(Buffer.byteLength(step_zero_notice.NOTICE, 'utf8')).toBeLessThan(NOTICE_CEILING_BYTES)
	})
})
