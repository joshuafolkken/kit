import { read_repo_file } from '#scripts/document/ai-document-fixture'
import { COMMAND_MAP } from '#scripts/josh/josh-command-map'
import { describe, expect, it } from 'vitest'

// joshuafolkken/kit#2188. The two commands that lay the foundation epic #2166 trims the entry read on
// — `run:next` (the next step, computed from run state) and `doc:read` (a Bash-cap-safe whole-document
// read) — guarded off the command registration and each command's own reference (`run:next` in
// `docs/josh-commands-run.md`, `doc:read` in `docs/josh-commands-session.md`).

const RUN_DOCS = 'docs/josh-commands-run.md'
const SESSION_DOCS = 'docs/josh-commands-session.md'

const NEXT_COMMAND = 'run:next'
const NEXT_SCRIPT = 'scripts/run/next/run-next-cli.ts'
const READ_COMMAND = 'doc:read'
const READ_SCRIPT = 'scripts/document/document-read-cli.ts'

const DOC_MARKERS: ReadonlyArray<[string, string]> = [
	[RUN_DOCS, '### `josh run:next`'],
	[SESSION_DOCS, '### `josh doc:read`'],
]

describe.each([
	[NEXT_COMMAND, NEXT_SCRIPT],
	[READ_COMMAND, READ_SCRIPT],
])('%s is registered', (command, script) => {
	it('runs the script it is documented as running', () => {
		expect(COMMAND_MAP[command]?.script).toBe(script)
	})
})

describe('the command references document both commands', () => {
	it.each(DOC_MARKERS)('%s mentions: %j', (document, marker) => {
		expect(read_repo_file(document)).toContain(marker)
	})
})
