import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { project_checks } from '#scripts/gate/project-checks'
import { hook_context } from '#scripts/hooks/hook-context'
import { hook_ledger } from '#scripts/hooks/hook-ledger'
import { hook_ledger_read } from '#scripts/hooks/hook-ledger-read'
import { file_reader } from '#scripts/lib/read-file'
import { guard_rule_rows } from './guard-rule-rows'
import { role_rules, type RoleFile, type RuleTally } from './role-rules'
import { role_rules_files } from './role-rules-files'
import type { StopRule } from './stop-rule-rows'

// `josh role:rules` (joshuafolkken/kit#9871): counts each role's first refusals and same-agent
// repeats since the last run, and says when each role's ranked rule file would change; `--write`
// rewrites those files from the hook ledger.
//
// **The weekly run and an on-demand run share one baseline**, kept in the common state directory, so
// neither counts a refusal the other already counted. The ranking reads whole UTC days only, so a
// rerun on the same day ranks the same.
//
// **Only `--write` touches tracked files**: both triggers run where a tracked change cannot ship (the
// weekly run, a consultation session), so they file the regeneration and its lane writes. The files
// are kit-only, so a consumer's run does nothing.

const MS_PER_DAY = 86_400_000
const FIRST_BASELINE_DAYS = 7
const RANK_DAYS = 14
const STATE_NAME = 'role-rules'
const BASELINE_FILE = 'baseline'
const WRITE_FLAG = '--write'
const NO_STATE = 'role:rules: no hook ledger or state directory in this checkout'
const NOT_KIT = 'role:rules: the role rule files are kit-only — nothing to do in this checkout'
const REPEATED_HINT =
	'repeated rules — file one refusal-text fix per rule with `pnpm josh issue:file` (auto-ok):'
const STALE_HINT =
	'role rule files are stale — file one Issue with `pnpm josh issue:file` (auto-ok) whose lane runs `pnpm josh role:rules --write`'

interface RoleRulesContext {
	now: Date
	is_kit: boolean
	ledger: string | undefined
	state: string | undefined
	output: string
	rows: ReadonlyArray<StopRule>
}

interface Directories {
	ledger: string
	state: string
	output: string
}

function default_context(): RoleRulesContext {
	const context = hook_context.from_process()

	return {
		now: new Date(),
		is_kit: project_checks.is_kit_repository(context.cwd),
		ledger: hook_ledger.ledger_directory(context),
		state: hook_ledger.directory_of(STATE_NAME, context),
		output: path.join(context.cwd, role_rules_files.DIRECTORY),
		rows: guard_rule_rows.rows(),
	}
}

async function read_optional(file: string): Promise<string | undefined> {
	try {
		return await readFile(file, 'utf8')
	} catch (error) {
		if (file_reader.is_absent(error)) return undefined

		throw error
	}
}

// The last run's time; the first run counts the week before it.
async function baseline_of(state: string, now: Date): Promise<Date> {
	const text = await read_optional(path.join(state, BASELINE_FILE))
	const at = Date.parse(text?.trim() ?? '')

	return new Date(Number.isNaN(at) ? now.getTime() - FIRST_BASELINE_DAYS * MS_PER_DAY : at)
}

function utc_midnight(now: Date): Date {
	return new Date(Math.floor(now.getTime() / MS_PER_DAY) * MS_PER_DAY)
}

function path_in(output: string, key: string): string {
	return path.join(output, role_rules_files.file_name(key))
}

async function names_in(output: string): Promise<Array<string>> {
	try {
		return await readdir(output)
	} catch (error) {
		if (file_reader.is_absent(error)) return []

		throw error
	}
}

async function written_keys(output: string): Promise<Array<string>> {
	const names = await names_in(output)

	return names.map((name) => role_rules_files.key_of(name)).filter((key) => key !== undefined)
}

// The rules each role's current file lists, read before it is rewritten.
async function listed_in(output: string): Promise<Map<string, Array<string>>> {
	const keys = await written_keys(output)
	const texts = await Promise.all(
		keys.map(async (key) => await readFile(path_in(output, key), 'utf8')),
	)

	return new Map(keys.map((key, index) => [key, role_rules_files.listed_of(texts[index] ?? '')]))
}

// Writes each role's file and removes the file of a role that no longer ranks a rule.
async function write_files(output: string, files: ReadonlyArray<RoleFile>): Promise<void> {
	const stale = await written_keys(output)
	const kept = new Set(files.map((file) => file.key))

	await mkdir(output, { recursive: true })
	await Promise.all(
		files.map(async (file) => {
			await writeFile(path_in(output, file.key), file.text)
		}),
	)
	await Promise.all(
		stale
			.filter((key) => !kept.has(key))
			.map(async (key) => {
				await rm(path_in(output, key))
			}),
	)
}

function role_lines(tallies: ReadonlyArray<RuleTally>): Array<string> {
	const keys = [...new Set(tallies.map((item) => item.key))].toSorted((left, right) =>
		left.localeCompare(right),
	)

	return keys.map((key) => {
		const own = tallies.filter((item) => item.key === key)
		const first = own.reduce((sum, item) => sum + item.first, 0)
		const repeat = own.reduce((sum, item) => sum + item.repeat, 0)

		return `${key}: first ${String(first)} · repeats ${String(repeat)}`
	})
}

function report(
	tallies: ReadonlyArray<RuleTally>,
	listed: ReadonlyMap<string, ReadonlyArray<string>>,
	rows: ReadonlyArray<StopRule>,
): void {
	const goals = role_rules.goals_of(tallies, listed, rows)
	const repeated = role_rules.repeated_of(tallies)

	const listed_first = String(goals.listed_first)

	console.info(
		`goals (#9866): listed first refusals ${listed_first} · same-agent repeats ${String(goals.repeat)}`,
	)
	for (const line of role_lines(tallies)) console.info(line)
	if (repeated.length === 0) return
	console.info(REPEATED_HINT)
	for (const [rule, count] of repeated) console.info(`  ${rule}: ${String(count)}`)
}

// The refusals since the last run, the period each run counts.
async function counted_since(
	directories: Directories,
	context: RoleRulesContext,
): Promise<Array<RuleTally>> {
	const { now, rows } = context
	const baseline = await baseline_of(directories.state, now)
	const period = (now.getTime() - baseline.getTime()) / MS_PER_DAY

	return role_rules.tally(await hook_ledger_read.read_lines(directories.ledger, period, now), rows)
}

async function write_baseline(state: string, now: Date): Promise<void> {
	await mkdir(state, { recursive: true })
	await writeFile(path.join(state, BASELINE_FILE), `${now.toISOString()}\n`)
}

async function ranked_files(ledger: string, context: RoleRulesContext): Promise<Array<RoleFile>> {
	const ranked = await hook_ledger_read.read_lines(ledger, RANK_DAYS, utc_midnight(context.now))

	return role_rules.files_of(role_rules.tally(ranked, context.rows), context.rows)
}

// Whether writing would change the directory: the same keys, each with the same text.
async function differs(output: string, files: ReadonlyArray<RoleFile>): Promise<boolean> {
	const keys = await written_keys(output)
	const texts = await Promise.all(
		files.map(async (file) => await read_optional(path_in(output, file.key))),
	)

	return keys.length !== files.length || texts.some((text, index) => text !== files[index]?.text)
}

async function measure(directories: Directories, context: RoleRulesContext): Promise<number> {
	const counted = await counted_since(directories, context)
	const files = await ranked_files(directories.ledger, context)

	report(counted, await listed_in(directories.output), context.rows)
	if (await differs(directories.output, files)) console.info(STALE_HINT)
	await write_baseline(directories.state, context.now)

	return 0
}

async function regenerate(directories: Directories, context: RoleRulesContext): Promise<number> {
	await write_files(directories.output, await ranked_files(directories.ledger, context))

	return 0
}

function directories_of(context: RoleRulesContext): Directories | undefined {
	const { ledger, state, output } = context

	return ledger === undefined || state === undefined ? undefined : { ledger, state, output }
}

function refused(message: string, code: number): number {
	console.error(message)

	return code
}

async function run(
	argv: ReadonlyArray<string>,
	context: RoleRulesContext = default_context(),
): Promise<number> {
	const directories = directories_of(context)

	if (!context.is_kit) return refused(NOT_KIT, 0)
	if (directories === undefined) return refused(NO_STATE, 1)

	return argv.includes(WRITE_FLAG)
		? await regenerate(directories, context)
		: await measure(directories, context)
}

const role_rules_cli = { run }

export { role_rules_cli }
export type { RoleRulesContext }
