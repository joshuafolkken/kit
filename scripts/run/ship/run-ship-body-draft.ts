import { access, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { git_command } from '#scripts/git/git-command'
import { run_scratch_path } from '#scripts/lib/run-scratch-path'
import { acceptance_map } from '#scripts/review/acceptance-map'
import { live_evidence } from '#scripts/review/live-evidence'
import { removed_tests } from '#scripts/review/removed-tests'
import type { ShipArguments } from './run-ship-steps'

// **The pull-request body a run fills in before `josh ship`, written where ship reads it.** The
// acceptance-map and live-evidence refusals stopped about one ship per merge: their rows were printed
// at `run:prep`, long before the ship, and the lane child's ship carried no `--body-file` at all
// (joshuafolkken/kit#4168). The rows now land in a file in the work tree's own git directory — outside
// the tree, so no check sees it as a change — and `josh ship` reads it when `--body-file` is omitted,
// handing it to the preflight, `git -y` and a detached supervisor alike (`with_draft`).
// Nothing is satisfied for the run: each row still carries its pending ending and the evidence section is empty, so
// the same refusals stand until the run writes them.

// The PR body carrying the live-execution evidence `followup` gates the merge
// on, forwarded to `git -y` as a path because it holds commands and their output.
const BODY_FILE_OPTION = 'body-file' as const
const { DRAFT_PREFIX, DRAFT_SUFFIX } = run_scratch_path
const PENDING_PREFIX = 'josh-ship-note-'
const EXISTS_CODE = 'EEXIST'
const NO_GIT_DIRECTORY = 'no git directory to hold the ship body draft'

async function in_git_directory(name: string): Promise<string> {
	const [git_directory] = await git_command.git_directories()

	if (git_directory === undefined) throw new Error(NO_GIT_DIRECTORY)

	return path.join(git_directory, name)
}

async function path_of(issue_number: string): Promise<string> {
	return await in_git_directory(`${DRAFT_PREFIX}${issue_number}${DRAFT_SUFFIX}`)
}

// A note made before the draft exists (the entry carry runs long before the preflight's `prepare`).
async function pending_of(issue_number: string): Promise<string> {
	return await in_git_directory(`${PENDING_PREFIX}${issue_number}${DRAFT_SUFFIX}`)
}

async function read_if_present(file: string): Promise<string | undefined> {
	try {
		return await readFile(file, 'utf8')
	} catch {
		return undefined
	}
}

function is_exists_error(error: unknown): boolean {
	return error instanceof Error && 'code' in error && error.code === EXISTS_CODE
}

// The formats the preflight refuses on, as comments a rendered body hides: lanes that wrote the rows and
// the evidence in shapes of their own met them only at the refusal (joshuafolkken/kit#4478). They sit
// above the evidence heading, so their backticks are never read as that section's command.
const FORMAT_HINTS: ReadonlyArray<string> = [
	acceptance_map.ROW_FORMAT,
	live_evidence.EVIDENCE_FORMAT,
	`when the change removes or renames a test, ${removed_tests.ROW_FORMAT}`,
]

function hint_line(format: string): string {
	return `<!-- ${format} -->`
}

function draft_text(acceptance_rows: string): string {
	const hints = FORMAT_HINTS.map((format) => hint_line(format)).join('\n')

	return `${acceptance_rows}\n\n${hints}\n\n${live_evidence.EVIDENCE_HEADING}\n`
}

const NOTE_HEADING = '## wip verdict'

const ANY_HEADING = '#{1,2} .*'
const CODE_BLOCK = /^```[\s\S]*?^```/gmu

// joshuafolkken/kit#9446: a heading is a whole line. Text inside a line, in backticks or in a code block
// (blanked to spaces of the same length, so offsets hold) is never one. `-1` when there is none.
function heading_at(text: string, heading: string, from: number): number {
	const blanked = text.replaceAll(CODE_BLOCK, (block) => ' '.repeat(block.length))
	const pattern = new RegExp(`^${heading}$`, 'gmu')

	pattern.lastIndex = from

	return pattern.exec(blanked)?.index ?? -1
}

function without_note(text: string): string {
	const start = heading_at(text, NOTE_HEADING, 0)

	if (start === -1) return text

	const end = heading_at(text, ANY_HEADING, start + NOTE_HEADING.length)

	return text.slice(0, start) + (end === -1 ? '' : text.slice(end))
}

function noted(text: string, line: string): string {
	const rest = without_note(text)
	const at = heading_at(rest, live_evidence.EVIDENCE_HEADING, 0)
	const section = `${NOTE_HEADING}\n\n${line}\n\n`

	return at === -1 ? `${rest}\n${section}` : rest.slice(0, at) + section + rest.slice(at)
}

async function write_note(target: string, line: string): Promise<void> {
	await writeFile(target, noted(await readFile(target, 'utf8'), line))
}

async function take_pending(issue_number: string, target: string): Promise<void> {
	const pending = await pending_of(issue_number)
	const line = await read_if_present(pending)

	if (line === undefined) return

	await write_note(target, line)
	await rm(pending, { force: true })
}

// Written once: a draft the run has already filled in is never replaced by pending rows. A note that
// waited for the draft goes into it.
async function prepare(issue_number: string, acceptance_rows: string): Promise<string> {
	const target = await path_of(issue_number)

	try {
		await writeFile(target, draft_text(acceptance_rows), { flag: 'wx' })
	} catch (error) {
		if (!is_exists_error(error)) throw error
	}

	await take_pending(issue_number, target)

	return target
}

async function existing(issue_number: string): Promise<string | undefined> {
	const target = await path_of(issue_number)

	try {
		await access(target)

		return target
	} catch {
		return undefined
	}
}

// joshuafolkken/kit#9302: what a lane did not check again, kept in the pull request. The section sits
// above the evidence heading, never under it, so its line is not read as evidence; a second call
// replaces it. `false` when no draft exists yet: the line waits for `prepare`.
async function note(issue_number: string, line: string): Promise<boolean> {
	const target = await existing(issue_number)

	if (target === undefined) {
		await writeFile(await pending_of(issue_number), line)

		return false
	}

	await write_note(target, line)

	return true
}

// Removed once the pull request merged: keyed by issue number alone, a draft left in a git directory
// no lane close prunes (the main checkout's `.git`) would hand a reopened issue's ship the old body.
async function remove(issue_number: string): Promise<void> {
	await rm(await path_of(issue_number), { force: true })
	await rm(await pending_of(issue_number), { force: true })
}

function body_arguments(body_path: string | undefined): ReadonlyArray<string> {
	return body_path === undefined ? [] : [`--${BODY_FILE_OPTION}`, body_path]
}

// The ship's `--body-file`, or the draft when it was omitted and one exists.
async function with_draft(args: ShipArguments): Promise<ShipArguments> {
	if (args.body_path !== undefined) return args
	const draft = await existing(args.number)

	return draft === undefined ? args : { ...args, body: body_arguments(draft), body_path: draft }
}

const run_ship_body_draft = {
	BODY_FILE_OPTION,
	body_arguments,
	existing,
	note,
	path_of,
	prepare,
	remove,
	with_draft,
}

export { run_ship_body_draft }
