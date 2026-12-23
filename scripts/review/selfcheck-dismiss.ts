import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { review_record_store, type RecordKey } from './review-record-store'

// `josh review:selfcheck --dismiss <path>:<line>[:<word>]=<reason>` (joshuafolkken/kit#9993): a q2 stale
// line the author judged a false positive leaves the verdict, with its reason. **A dismissal is never
// silent**: it is recorded on the issue's review record (`- qd:`) beside a digest of the file it names,
// `review:brief` lists it for the reviewer, and a later bare `review:selfcheck` applies it again, while
// that file is unchanged. A dismissal with no reason, or one no stale line matches, is refused, and a
// stale line left standing still exits 1.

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
const TARGET = /^(?<file>[^\s:]+):\d+(?::[^\s:]+)?$/u
const RECORD_PREFIX = '- qd:'
const RECORD_LINE = /^- qd: (?<digest>[\da-f]+) (?<target>\S+) (?<reason>.+)$/u
const STALE_OK = 'ok'
const FOUND_EXIT = 1
const FAILED_EXIT = 2
const DIGEST_LENGTH = 12
// A stale line's place, kind and word.
const WORD_FIELDS = 3

// `<path>:<line>[:<word>]=<reason>`; undefined when the target is not `path:line[:word]` or the reason
// is blank.
function parse(value: string): Dismissal | undefined {
	const target = value.split(SEPARATOR, 1)[0] ?? ''
	const reason = value.slice(target.length + SEPARATOR.length).trim()

	return reason !== '' && TARGET.test(target) ? { target, reason } : undefined
}

// A stale line is `<path>:<line> <kind> <word> …`.
function stale_place(line: string): string {
	return line.split(' ', 1)[0] ?? ''
}

function word_target(line: string): string {
	const [place = '', , word = ''] = line.split(' ', WORD_FIELDS)

	return `${place}:${word}`
}

function place_counts(lines: ReadonlyArray<string>): Map<string, number> {
	const counts = new Map<string, number>()

	for (const line of lines) {
		const place = stale_place(line)

		counts.set(place, (counts.get(place) ?? 0) + 1)
	}

	return counts
}

// `<path>:<line>:<word>` names one stale term; a bare `<path>:<line>` only a line holding one, so a
// real stale term sharing the line is never dismissed with a false positive.
function is_named(line: string, target: string, counts: ReadonlyMap<string, number>): boolean {
	const place = stale_place(line)

	return target === word_target(line) || (target === place && counts.get(place) === 1)
}

function remaining(stale: Stale, kept: ReadonlyArray<string>): Stale {
	if (stale.exit_code === FAILED_EXIT) return { text: stale.text, exit_code: FAILED_EXIT }

	return kept.length > 0
		? { text: kept.join('\n'), exit_code: FOUND_EXIT }
		: { text: STALE_OK, exit_code: 0 }
}

function apply(stale: Stale, dismissals: ReadonlyArray<Dismissal>): Applied {
	const lines = stale.text === STALE_OK ? [] : stale.text.split('\n')
	const counts = place_counts(lines)

	function matches(dismissal: Dismissal, line: string): boolean {
		return is_named(line, dismissal.target, counts)
	}

	function is_matched(dismissal: Dismissal): boolean {
		return lines.some((line) => matches(dismissal, line))
	}

	return {
		stale: remaining(
			stale,
			lines.filter((line) => dismissals.every((dismissal) => !matches(dismissal, line))),
		),
		dismissed: dismissals.filter((dismissal) => is_matched(dismissal)),
		unmatched: dismissals.filter((dismissal) => !is_matched(dismissal)),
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

function described({ target, reason }: Dismissal): string {
	return `${target} — ${reason}`
}

async function current_dismissal(root: string, line: string): Promise<Dismissal | undefined> {
	const groups = RECORD_LINE.exec(line)?.groups

	if (groups === undefined) return undefined

	const target = String(groups['target'])
	const is_current = (await digest_of(root, target)) === groups['digest']

	return is_current ? { target, reason: String(groups['reason']) } : undefined
}

// The issue's dismissals whose file still reads as it did when dismissed, each once.
async function current(root: string, record: string): Promise<Array<Dismissal>> {
	const read = await Promise.all(
		record.split('\n').map(async (line) => await current_dismissal(root, line)),
	)
	const unique = new Map<string, Dismissal>()

	for (const dismissal of read) {
		if (dismissal !== undefined) unique.set(described(dismissal), dismissal)
	}

	return [...unique.values()]
}

async function recorded(root: string, issue: RecordKey | undefined): Promise<Array<Dismissal>> {
	if (issue === undefined) return []

	return await current(root, await read_or_empty(review_record_store.file_path(issue)))
}

const selfcheck_dismiss = { apply, current, described, FLAG, parse, record_lines, recorded }

export type { Dismissal }
export { selfcheck_dismiss }
