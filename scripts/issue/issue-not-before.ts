import { session_language } from '#scripts/josh/session-language'
import { issue_body_keys } from './issue-body-keys'
import { issue_observation_gate } from './issue-observation-gate'
import { issue_release_gate } from './issue-release-gate'
import { issue_sample_gate } from './issue-sample-gate'
import { markdown_section } from './markdown-section'
import { measure_declaration } from './measure-declaration'

// joshuafolkken/kit#4007: a follow-up measurement filed with `auto-ok` ("measure three days after #N
// merges") was offered by `backlog:next` the day it was filed, and its lane could only hand the hold
// back. The body now names the earliest time the work can start, and the pickup holds the issue until
// then. One UTC spelling only — a date a reader has to guess the zone of is not a deadline.
// A body may instead wait on samples recorded after a pull request merged (`issue-sample-gate.ts`);
// this module answers for both, so every reader holds an issue back the same way — and for the
// observation and release waits (`issue-observation-gate.ts`, `issue-release-gate.ts`) too.

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/u
// What `toISOString` writes after the minutes the declaration spells.
const ISO_TAIL = ':00.000Z'
// joshuafolkken/kit#6007: a measurement follow-up waits on samples; a calendar wait on one is capped
// at a week from filing, and declaring both makes a wait no reader can tell the end of.
const MAX_WAIT_DAYS = 7
const DAY_MS = 86_400_000
const MAX_WAIT_MS = MAX_WAIT_DAYS * DAY_MS
// `YYYY-MM-DDTHH:MM` — the part of `toISOString` the declaration spells.
const MINUTES_LENGTH = 16
const MINUTE_MS = 60_000
const HEADING_MARKS = /^#{1,6}\s+/u
// A prose wait line under the background heading ("wait: blocked by #1") is never read either; the
// lint cannot see `blocked-by`, which lives on GitHub, so the line is refused outright.
const PROSE_WAIT = /^(?:[-*]\s*)?待ち[:：]/u
const BLOCKED_BY_COMMAND = 'pnpm josh backlog:triage --apply <N> --blocked-by <M>'

// joshuafolkken/kit#9800: the heading, the declaration and every message built from them are read at
// use, not import — the stop hook loads `.env` after its imports, and the hook daemon swaps the
// session language per call, so a module const would match a body in the other language.
function background_heading(): string {
	return issue_body_keys.heading('background')
}

function not_before_prefix(): string {
	return issue_body_keys.prefix('not_before')
}

// The refusal ends in a line ready to paste (joshuafolkken/kit#5225); a far-future date, so the
// example never reads as already due.
function malformed(): string {
	const prefix = not_before_prefix()

	return `\`${prefix}\` must be a UTC time written YYYY-MM-DDTHH:MMZ\n${prefix} 2099-01-01T09:00Z`
}

function too_late(): string {
	return `\`${not_before_prefix()}\` of a measurement follow-up must be at most ${String(MAX_WAIT_DAYS)} days after filing — wait on samples with \`${issue_sample_gate.declaration()}\` instead`
}

function both(): string {
	return `a measurement follow-up declares one of \`${not_before_prefix()}\` and \`${issue_body_keys.prefix('sample_gate')}\`, not both — keep the condition`
}

// joshuafolkken/kit#4438: a start condition written as its own heading is never read — every reader
// sees only the declaration line under the background heading — so the issue is offered at once.
function stray_headings(): ReadonlyArray<{ name: string; declaration: string }> {
	return [
		{ name: '実施可能日', declaration: `${not_before_prefix()} YYYY-MM-DDTHH:MMZ` },
		{ name: '実施可能条件', declaration: issue_sample_gate.declaration() },
		{ name: '実施可能リリース', declaration: issue_release_gate.declaration() },
	]
}

function prose_wait_problem(): string {
	return [
		`a prose \`待ち:\` line under \`${background_heading()}\` is not read — declare the wait with one of:`,
		...stray_headings().map(({ declaration }) => declaration),
		BLOCKED_BY_COMMAND,
	].join('\n')
}

// The value after the declaration under the background heading, or `undefined` when the body declares none.
function declared_value(body: string): string | undefined {
	const background = markdown_section.section_lines(body, background_heading()).join('\n')
	const prefix = not_before_prefix()
	const line = markdown_section
		.unfenced_lines(background)
		.map((text) => text.trim())
		.find((text) => text.startsWith(prefix))

	return line?.slice(prefix.length).trim()
}

// The round trip refuses a calendar-impossible value (`2026-02-30T09:30Z`, `T24:00Z`) that
// `Date.parse` silently rolls over into a different time.
function is_valid(value: string): boolean {
	if (!DATE_PATTERN.test(value)) return false

	const time = Date.parse(value)

	return !Number.isNaN(time) && new Date(time).toISOString() === `${value.slice(0, -1)}${ISO_TAIL}`
}

// The declared time, or `undefined` when there is none or it does not parse. A malformed date reads as
// absent: `issue:file` refuses it, and holding a hand-edited one forever would lose the issue silently.
function date_of(body = ''): string | undefined {
	const value = declared_value(body)

	return value !== undefined && is_valid(value) ? value : undefined
}

function is_date_due(body: string | undefined, now: number): boolean {
	const date = date_of(body)

	return date === undefined || Date.parse(date) <= now
}

// Whether the issue may start: its declared time has arrived and its declared samples are recorded.
function is_due(body: string | undefined, now: number = Date.now()): boolean {
	return (
		is_date_due(body, now) &&
		issue_sample_gate.wait_of(body) === undefined &&
		issue_observation_gate.wait_of(body) === undefined &&
		issue_release_gate.wait_of(body) === undefined
	)
}

// The declared time as epoch milliseconds while it is still ahead, or `undefined` when it has arrived —
// for a reader that spells the time its own way (`run:board` in the local zone).
function waiting_ms(body: string | undefined, now: number = Date.now()): number | undefined {
	if (is_date_due(body, now)) return undefined

	return Date.parse(String(date_of(body)))
}

// The declared time as written while it is still ahead, or `undefined` when it has arrived.
function waiting_date(body: string | undefined, now: number = Date.now()): string | undefined {
	return is_date_due(body, now) ? undefined : date_of(body)
}

// The observation or release wait's reason, or `undefined` when neither holds the issue.
function gate_reason(body: string | undefined): string | undefined {
	const release = issue_release_gate.wait_of(body)

	return release === undefined
		? issue_observation_gate.wait_of(body)?.reason
		: issue_release_gate.reason_of(release)
}

// The dated wait's sentence per session language; the date stays as the declaration spells it.
const NOT_BEFORE_WORDS = {
	en: (date: string): string => `not before ${date}`,
	ja: (date: string): string => `${date} 以降`,
}

function not_before_text(date: string, lang: string): string {
	return session_language.is_japanese(lang) ? NOT_BEFORE_WORDS.ja(date) : NOT_BEFORE_WORDS.en(date)
}

// Why `backlog:next` holds an issue back, or `undefined` when it is due. The caller cites the issue.
// `lang` words the dated wait only (a Telegram body follows the session language); every other reader
// keeps the English default.
function waiting_reason(
	body: string | undefined,
	now: number = Date.now(),
	lang = 'en',
): string | undefined {
	const date = waiting_date(body, now)

	if (date !== undefined) return not_before_text(date, lang)

	const wait = issue_sample_gate.wait_of(body)

	return wait === undefined ? gate_reason(body) : issue_sample_gate.reason_of(wait)
}

function stray_heading_problems(body: string): ReadonlyArray<string> {
	const headings = markdown_section
		.unfenced_lines(body)
		.map((line) => line.trim())
		.filter((line) => HEADING_MARKS.test(line))
		.map((line) => line.replace(HEADING_MARKS, ''))

	return stray_headings()
		.filter(({ name }) => headings.some((text) => text.startsWith(name)))
		.map(
			({ name, declaration }) =>
				`heading \`${name}\` is not read — declare it under \`${background_heading()}\` as \`${declaration}\``,
		)
}

function prose_wait_problems(body: string): ReadonlyArray<string> {
	const background = markdown_section.section_lines(body, background_heading()).join('\n')
	const has_prose_wait = markdown_section
		.unfenced_lines(background)
		.some((line) => PROSE_WAIT.test(line.trim()))

	return has_prose_wait ? [prose_wait_problem()] : []
}

// `ms` as the declaration spells it, rounded to the minute by `round`.
function minute_text(ms: number, round: (minutes: number) => number): string {
	const minute = round(ms / MINUTE_MS) * MINUTE_MS

	return `${new Date(minute).toISOString().slice(0, MINUTES_LENGTH)}Z`
}

// Rounded down, so the suggested date stays inside the week.
function latest_date(now: number): string {
	return minute_text(now + MAX_WAIT_MS, Math.floor)
}

function is_background(line: string): boolean {
	return line.trim() === background_heading()
}

function without_declaration(section: string): string {
	const prefix = not_before_prefix()

	return section
		.split(/(?<=\n)/u)
		.filter((line) => !line.trim().startsWith(prefix))
		.join('')
}

// joshuafolkken/kit#8128: `run:observe` moves the wait to its next sample time, or drops it with
// `undefined`. The declaration leads the background section, which is added when the body has none.
function with_date(body: string, at_ms: number | undefined): string {
	// Rounded up, so the wait never ends before the sample time.
	const declaration =
		at_ms === undefined ? '' : `${not_before_prefix()} ${minute_text(at_ms, Math.ceil)}\n`
	const heading = background_heading()

	if (!markdown_section.has_unfenced_line(body, heading)) {
		return declaration === '' ? body : `${body.trimEnd()}\n\n${heading}\n\n${declaration}`
	}

	return markdown_section.map_section(
		body,
		is_background,
		(section) => `\n${declaration}${without_declaration(section).replace(/^\r?\n/u, '')}`,
	)
}

// The calendar-wait refusals of a body with a measure declaration; `now` stands for the filing time.
function measurement_wait_problems(body: string, now: number): ReadonlyArray<string> {
	const date = date_of(body)

	if (date === undefined || !measure_declaration.is_stated(body)) return []
	if (issue_sample_gate.cited_number(body) !== undefined) return [both()]

	return Date.parse(date) > now + MAX_WAIT_MS
		? [`${too_late()}\n${not_before_prefix()} ${latest_date(now)}`]
		: []
}

function problems(body: string, now: number = Date.now()): ReadonlyArray<string> {
	const value = declared_value(body)
	const date_problems = value === undefined || is_valid(value) ? [] : [malformed()]

	return [
		...stray_heading_problems(body),
		...prose_wait_problems(body),
		...date_problems,
		...measurement_wait_problems(body, now),
		...issue_sample_gate.problems(body),
		...issue_release_gate.problems(body),
	]
}

const issue_not_before = { is_due, problems, waiting_date, waiting_ms, waiting_reason, with_date }

export { issue_not_before }
