import { tmpdir } from 'node:os'
import path from 'node:path'
import { hook_decision } from '#scripts/josh/hook-decision'
import { hook_tool_payload } from '#scripts/josh/hook-tool-payload'
import { JOSH_SCRATCH_DIRECTORY, JOSH_TMP_DIRECTORY } from '#scripts/lib/josh-temporary-directory'
import { json_value } from '#scripts/lib/json-value'
import { test_declared_logic } from '#scripts/test/test-declared-logic'

// The Code Change Rules Step 0 reminder, delivered at the moment implementation code is about to be
// written rather than on every prompt. As a `UserPromptSubmit` echo it was
// injected into every turn — a question that writes nothing included — and re-read as accumulated
// context on each turn after it. The trigger the rule names is "before writing any implementation
// code", so the hook that delivers it is the one that sees that write: the first `Edit` / `Write` of a
// runtime file in the session.
//
// **A runtime file only.** `test_declared_logic.is_exempt` shares the commit-time classification;
// project scratch records in `.josh/tmp` are also non-runtime. A doc, prompt or scratch record neither
// shows the notice nor spends it. A path outside the working tree is not this project's code.
//
// **Once per session**, on a stamp keyed by the transcript like every other guard record here. A stamp
// that cannot be written stays silent rather than repeating the notice on every edit.
const STAMP_PREFIX = 'josh-step-zero-notice-'
const EDIT_TOOLS: ReadonlySet<string> = new Set(['Edit', 'Write'])
const PARENT_PREFIX = '..'

const NOTICE =
	'Before writing any implementation code: present the two-layer work summary (Now / Change / Check, then every change with its test) once per Issue. Full rule: Code Change Rules Step 0 in CLAUDE.md. Decide the approach against `prompts/performance.md` (start and interaction paths, what accumulates, timing marks, the guard test).'

const STAMP = hook_decision.create_refusal_stamp(STAMP_PREFIX)

// A Codex `apply_patch` arrives translated with its first file as `file_path` and every file in
// `file_paths`, so a patch that leads with a doc and also writes code is still a runtime write.
function edited_paths(tool_input: unknown): Array<string> {
	if (!json_value.is_record(tool_input)) return []

	const { file_path, file_paths } = tool_input
	const listed: ReadonlyArray<unknown> = Array.isArray(file_paths) ? file_paths : []

	return [file_path, ...listed].filter(
		(entry): entry is string => typeof entry === 'string' && entry.length > 0,
	)
}

function is_external(relative: string): boolean {
	return relative.startsWith(PARENT_PREFIX) || path.isAbsolute(relative)
}

function is_scratch_record(file_path: string, scratch_root = tmpdir()): boolean {
	const relative = path.relative(scratch_root, file_path)
	const is_scratch = !is_external(relative)

	return is_scratch && ['.md', '.json', '.txt'].includes(path.extname(file_path))
}

// joshuafolkken/kit#8262: anything goes in the scratch area, because a script placed there runs only
// through `josh scratch:run`, whose permission model confines its writes to the same area.
function is_scratch_file(file_path: string, root: string): boolean {
	const scratch = path.join(root, JOSH_SCRATCH_DIRECTORY)

	return !is_external(path.relative(scratch, path.resolve(root, file_path)))
}

function should_skip_external(
	relative: string,
	file_path: string,
	should_include_external: boolean,
): boolean {
	return is_external(relative) && (!should_include_external || is_scratch_record(file_path))
}

function is_runtime_file(
	file_path: string,
	root: string,
	should_include_external = false,
): boolean {
	const relative = path.relative(root, path.resolve(root, file_path))

	if (
		is_scratch_file(file_path, root) ||
		is_scratch_record(path.resolve(root, file_path), path.join(root, JOSH_TMP_DIRECTORY)) ||
		should_skip_external(relative, path.resolve(root, file_path), should_include_external)
	) {
		return false
	}

	return !test_declared_logic.is_exempt(relative.split(path.sep).join('/'))
}

// Whether the payload edits a runtime file under `root` — the edit Step 0 and the lane plan precede.
function is_runtime_edit(
	raw_payload: string,
	root: string = process.cwd(),
	should_include_external = false,
): boolean {
	const payload = hook_tool_payload.parse(raw_payload)
	if (payload === undefined || !EDIT_TOOLS.has(payload.tool_name)) return false

	return edited_paths(payload.tool_input).some((file_path) =>
		is_runtime_file(file_path, root, should_include_external),
	)
}

function is_candidate(raw_payload: string, root: string): string | undefined {
	const payload = hook_decision.parse_hook_payload(raw_payload)
	if (payload === undefined || !is_runtime_edit(raw_payload, root)) return undefined

	return payload.transcript_path
}

function notice(raw_payload: string, root: string = process.cwd()): string | undefined {
	const transcript = is_candidate(raw_payload, root)

	if (transcript === undefined) return undefined

	const target = STAMP.path(transcript)

	if (STAMP.last_ms(target) !== hook_decision.NEVER_MS || !STAMP.record(target, Date.now())) {
		return undefined
	}

	return NOTICE
}

const step_zero_notice = {
	NOTICE,
	edited_paths,
	is_runtime_edit,
	is_runtime_file,
	is_scratch_file,
	notice,
	stamp_path: STAMP.path,
}

export { step_zero_notice }
