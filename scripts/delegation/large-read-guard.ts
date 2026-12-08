import { statSync } from 'node:fs'
import path from 'node:path'
import type { HookContext } from '#scripts/hooks/hook-context'
import { hook_decision } from '#scripts/josh/hook-decision'
import { json_value } from '#scripts/lib/json-value'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { investigation_reads } from './investigation-reads'
import { read_window, type ReadWindow } from './read-window'

// A whole-file `Read` of a large file is given a `limit` (joshuafolkken/kit#7047,
// joshuafolkken/kit#9535). The result stays in context and is cache-read on every later call, so one
// large read is paid again on each turn after it; a `Grep` for the part needed and an `offset` /
// `limit` read of it carry a fraction of that. A refusal only made the run reissue the call, so the
// hook narrows it instead and says how to read on. A rewrite ends no turn, so a lane child gets it too.
const SWITCH_ENV_KEY = 'JOSH_LARGE_READ_GUARD'
const READ_TOOL = 'Read'
const BYTES_PER_KB = 1024
const LARGE_READ_KB = 32
const LARGE_READ_BYTES = LARGE_READ_KB * BYTES_PER_KB
const LIMIT_TEXT = `${String(LARGE_READ_KB)} KB`
// Files `Read` returns as an image, pages or cells rather than numbered lines, so a line `limit` and
// an `offset` to read on name nothing in them.
const NON_LINE_EXTENSIONS: ReadonlySet<string> = new Set([
	'.bmp',
	'.gif',
	'.ipynb',
	'.jpeg',
	'.jpg',
	'.pdf',
	'.png',
	'.webp',
])

interface LargeReadRewrite {
	input: Record<string, unknown>
	note: string
}

// A `Read` with no `offset` and no `limit`, the only call that returns the whole file.
function is_whole_read(
	call: GuardedCall,
): call is GuardedCall & { input: Record<string, unknown> } {
	if (call.name !== READ_TOOL || !json_value.is_record(call.input)) return false

	return call.input['offset'] === undefined && call.input['limit'] === undefined
}

// **A stat that fails allows the call** — a missing file or a glob names nothing to measure.
function file_bytes(target: string): number {
	try {
		return statSync(target).size
	} catch {
		return 0
	}
}

function is_line_file(file_path: unknown): file_path is string {
	if (typeof file_path !== 'string' || file_path === '') return false

	return !NON_LINE_EXTENSIONS.has(path.extname(file_path).toLowerCase())
}

// The absolute path of a whole-file `Read` of a line file, or `undefined` for any other call.
function whole_read_target(call: GuardedCall, root: string): string | undefined {
	if (!is_whole_read(call)) return undefined

	const { file_path } = call.input

	if (!is_line_file(file_path)) return undefined

	return investigation_reads.resolved(file_path, root)
}

function is_enabled(context: HookContext): boolean {
	return hook_decision.is_switch_enabled(SWITCH_ENV_KEY, context.env)
}

// The whole read's target when the file is over the budget, or `undefined`.
function large_target(call: GuardedCall, context: HookContext): string | undefined {
	const target = whole_read_target(call, context.cwd)

	return target !== undefined && file_bytes(target) > LARGE_READ_BYTES ? target : undefined
}

function note_of(window: ReadWindow): string {
	return `ℹ large read: this file is over ${LIMIT_TEXT}, so the Read was given a \`limit\` — ${read_window.rest_text(window)}. Grep for the part you need and Read it with offset/limit. Set \`JOSH_LARGE_READ_GUARD=off\` to disable this rewrite.`
}

// The rewriter `rule-rewrite.ts` folds after the delivered rows.
function large_read_rewrite(
	call: GuardedCall,
	_tail: () => string,
	context: HookContext,
): LargeReadRewrite | undefined {
	const target = is_enabled(context) ? large_target(call, context) : undefined
	const window = target === undefined ? undefined : read_window.window_of(target, LARGE_READ_BYTES)

	if (window === undefined || !json_value.is_record(call.input)) return undefined

	return { input: read_window.limited_input(call.input, window), note: note_of(window) }
}

const large_reads = { LARGE_READ_BYTES, note_of }

export type { LargeReadRewrite }
export { large_read_rewrite, large_reads, SWITCH_ENV_KEY }
