import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { error_text } from '#scripts/lib/error-message'
import { json_value } from '#scripts/lib/json-value'
import { file_reader } from '#scripts/lib/read-file'
import { observation_ledger_home } from '#scripts/observations/observation-ledger-home'
import { z } from 'zod'
import { hook_ledger } from './hook-ledger'

// The refusals `hook-ledger.ts` wrote over a trailing period, grouped by hook and rule — the counts
// `josh hook:ledger` prints (joshuafolkken/kit#6664).
//
// **One day file is read per day of the period, and the period's start then cuts the oldest.** The
// files are named by UTC day, so a 1-day period may span two of them.

const LEDGER_EXTENSION = '.jsonl'
const HOURS_PER_DAY = 24
const MS_PER_HOUR = 3_600_000
const MS_PER_DAY = HOURS_PER_DAY * MS_PER_HOUR
const KEY_SEPARATOR = '\t'

// The fields a count reads off a `HookLedgerEntry` line; the issue is not counted. A line written
// before a field was recorded reads it as `undefined` (`agent_type`, joshuafolkken/kit#9871) or `''`.
const line_schema = z.object({
	at: z.string(),
	hook: z.string(),
	rule: z.string(),
	tool: z.string(),
	session: z.string(),
	command: z.string(),
	role: z.string().catch(''),
	agent_type: z.string().optional().catch(undefined),
	agent_id: z.string().catch(''),
	// A line written before notices were marked reads as a refusal; no old line is rewritten.
	is_notice: z.boolean().catch(false),
})

type LedgerLine = z.infer<typeof line_schema>

// `lines` holds the group's refusals only; a demoted rule's notices ran, so they are only counted.
interface LedgerGroup {
	hook: string
	rule: string
	lines: ReadonlyArray<LedgerLine>
	notices: number
}

function period_start(period_days: number, now: Date): number {
	return now.getTime() - period_days * MS_PER_DAY
}

// The day files the period touches, oldest first: one more than its whole days, for the partial day.
function day_files(directory: string, period_days: number, now: Date): Array<string> {
	const count = Math.ceil(period_days) + 1
	const days = Array.from({ length: count }, (_, index) =>
		observation_ledger_home.ledger_date(new Date(now.getTime() - (count - 1 - index) * MS_PER_DAY)),
	)

	return days.map((day) => path.join(directory, `${day}${LEDGER_EXTENSION}`))
}

// A day nothing was refused on has no file; it reads as no lines.
async function read_text(file: string): Promise<string> {
	try {
		return await readFile(file, 'utf8')
	} catch (error) {
		if (!file_reader.is_absent(error)) {
			error_text.trace_swallowed('hook_ledger_read.read_text', error)
		}

		return ''
	}
}

// A line the ledger wrote before it skipped empty payloads (#9536): a `Stop` with no session and no
// call is no agent's refusal, so it is not counted.
function is_counted(line: LedgerLine | undefined): line is LedgerLine {
	if (line === undefined) return false

	return !(line.tool === hook_ledger.STOP_TOOL && line.session === '' && line.command === '')
}

// Each line's rule is named again, so a line an older ledger wrote counts under today's name.
function lines_of(text: string): Array<LedgerLine> {
	return text
		.split('\n')
		.map((line) => json_value.parse_with(line, line_schema))
		.filter((line) => is_counted(line))
		.map((line) => ({ ...line, rule: hook_ledger.rule_of(line.rule) }))
}

function is_within(line: LedgerLine, start: number, end: number): boolean {
	const at = Date.parse(line.at)

	return at >= start && at < end
}

// Every readable ledger line written in the period before `now`; a line that is not an entry is skipped.
async function read_lines(
	directory: string,
	period_days: number,
	now: Date,
): Promise<Array<LedgerLine>> {
	const files = day_files(directory, period_days, now)
	const texts = await Promise.all(files.map(async (file) => await read_text(file)))
	const start = period_start(period_days, now)
	const end = now.getTime()

	return texts.flatMap((text) => lines_of(text)).filter((line) => is_within(line, start, end))
}

function with_line(found: LedgerGroup, line: LedgerLine): LedgerGroup {
	return line.is_notice
		? { ...found, notices: found.notices + 1 }
		: { ...found, lines: [...found.lines, line] }
}

// The most refusals first, then the most notices.
function by_count(left: LedgerGroup, right: LedgerGroup): number {
	return right.lines.length - left.lines.length || right.notices - left.notices
}

// The lines grouped by hook and rule.
function group(lines: ReadonlyArray<LedgerLine>): Array<LedgerGroup> {
	const groups = new Map<string, LedgerGroup>()

	for (const line of lines) {
		const key = `${line.hook}${KEY_SEPARATOR}${line.rule}`
		const found = groups.get(key) ?? { hook: line.hook, rule: line.rule, lines: [], notices: 0 }

		groups.set(key, with_line(found, line))
	}

	return [...groups.values()].toSorted((left, right) => by_count(left, right))
}

const hook_ledger_read = { group, period_start, read_lines }

export { hook_ledger_read }
export type { LedgerGroup, LedgerLine }
