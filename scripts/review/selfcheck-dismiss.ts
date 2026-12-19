import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { review_record_store } from './review-record-store'

// `josh review:selfcheck --dismiss <path>:<line>=<reason>` (joshuafolkken/kit#9993): a q2 stale line the
// author judged a false positive leaves the verdict, with its reason. **A dismissal is never silent**: it
// is recorded on the issue's review record (`- qd:`) beside a digest of the file it names, and
// `review:brief` lists it for the reviewer while that file is unchanged. A dismissal with no reason, or
// one no stale line matches, is refused, and a stale line left standing still exits 1.

interface Dismissal {
	target: string
	reason: string
}

interface Stale {
	text: string
	exit_code: number
}

interface Applied {
	stale: Stale
	dismissed: Array<Dismissal>
	unmatched: Array<Dismissal>
}

const FLAG = '--dismiss'
const SEPARATOR = '='
const TARGET = /^(?<file>[^\s:]+):\d+$/u
const RECORD_PREFIX = '- qd:'
const RECORD_LINE = /^- qd: (?<digest>[\da-f]+) (?<target>\S+) (?<reason>.+)$/u
const STALE_OK = 'ok'
const FOUND_EXIT = 1
const FAILED_EXIT = 2
const DIGEST_LENGTH = 12

// `<path>:<line>=<reason>`; undefined when the target is not `path:line` or the reason is blank.
function parse(value: string): Dismissal | undefined {
	const target = value.split(SEPARATOR, 1)[0] ?? ''
	const reason = value.slice(target.length + SEPARATOR.length).trim()

	return reason !== '' && TARGET.test(target) ? { target, reason } : undefined
}

// A stale line is `<path>:<line> <kind> <label>`; its first token is what a dismissal names.
function stale_target(line: string): string {
	return line.split(' ', 1)[0] ?? ''
}

function remaining(stale: Stale, kept: ReadonlyArray<string>): Stale {
	if (stale.exit_code === FAILED_EXIT) return { text: stale.text, exit_code: FAILED_EXIT }

	return kept.length > 0
		? { text: kept.join('\n'), exit_code: FOUND_EXIT }
		: { text: STALE_OK, exit_code: 0 }
}

function apply(stale: Stale, dismissals: ReadonlyArray<Dismissal>): Applied {
	const lines = stale.text === STALE_OK ? [] : stale.text.split('\n')
	const listed = new Set(lines.map((line) => stale_target(line)))
	const named = new Set(dismissals.map((dismissal) => dismissal.target))
	const kept = lines.filter((line) => !named.has(stale_target(line)))

	return {
		stale: remaining(stale, kept),
		dismissed: dismissals.filter((dismissal) => listed.has(dismissal.target)),
		unmatched: dismissals.filter((dismissal) => !listed.has(dismissal.target)),
	}
}

// A file that cannot be read reads as empty: its dismissal then lapses once the file exists.
async function read_or_empty(file: string): Promise<string> {
	try {
		return await readFile(file, 'utf8')
	} catch {
		return ''
	}
}

async function digest_of(root: string, target: string): Promise<string> {
	const file = TARGET.exec(target)?.groups?.['file'] ?? ''
	const text = await read_or_empty(path.join(root, file))

	return createHash('sha256').update(text).digest('hex').slice(0, DIGEST_LENGTH)
}

async function record_lines(
	root: string,
	dismissed: ReadonlyArray<Dismissal>,
): Promise<Array<string>> {
	return await Promise.all(
		dismissed.map(
			async ({ target, reason }) =>
				`${RECORD_PREFIX} ${await digest_of(root, target)} ${target} ${reason}`,
		),
	)
}

async function current_line(root: string, line: string): Promise<string | undefined> {
	const groups = RECORD_LINE.exec(line)?.groups

	if (groups === undefined) return undefined

	const { digest, target, reason } = groups
	const is_current = (await digest_of(root, String(target))) === digest

	return is_current ? `${String(target)} — ${String(reason)}` : undefined
}

// The issue's dismissals whose file still reads as it did when dismissed, each once.
async function current(root: string, record: string): Promise<Array<string>> {
	const lines = await Promise.all(
		record.split('\n').map(async (line) => await current_line(root, line)),
	)

	return [...new Set(lines.filter((line): line is string => line !== undefined))]
}

async function recorded(root: string, issue: number): Promise<Array<string>> {
	return await current(root, await read_or_empty(review_record_store.file_path(issue)))
}

const selfcheck_dismiss = { apply, current, FLAG, parse, record_lines, recorded }

export type { Dismissal }
export { selfcheck_dismiss }
