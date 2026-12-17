import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { hook_context } from '#scripts/hooks/hook-context'
import { hook_ledger } from '#scripts/hooks/hook-ledger'
import { hook_ledger_read } from '#scripts/hooks/hook-ledger-read'
import { file_reader } from '#scripts/lib/read-file'
import { guard_rule_rows } from './guard-rule-rows'
import { role_rules, type RoleFile, type RuleTally } from './role-rules'
import { role_rules_files } from './role-rules-files'
import type { StopRule } from './stop-rule-rows'

// `josh role:rules` (joshuafolkken/kit#9871): counts each role's first refusals and same-agent
// repeats since the last run, and rewrites each role's ranked rule file from the hook ledger.
//
// **The weekly run and an on-demand run share one baseline**, kept in the common state directory, so
// neither counts a refusal the other already counted. The ranking reads whole UTC days only, so a
// rerun on the same day writes the same files.

const MS_PER_DAY = 86_400_000
const FIRST_BASELINE_DAYS = 7
const RANK_DAYS = 14
const STATE_NAME = 'role-rules'
const BASELINE_FILE = 'baseline'
const NO_STATE = 'role:rules: no hook ledger or state directory in this checkout'
const REPEATED_HINT =
	'repeated rules — file one refusal-text fix per rule with `pnpm josh issue:file` (auto-ok):'

interface RoleRulesContext {
	now: Date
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
): void {
	const goals = role_rules.goals_of(tallies, listed)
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
async function counted_since(directories: Directories, now: Date): Promise<Array<RuleTally>> {
	const baseline = await baseline_of(directories.state, now)
	const period = (now.getTime() - baseline.getTime()) / MS_PER_DAY

	return role_rules.tally(await hook_ledger_read.read_lines(directories.ledger, period, now))
}

async function write_baseline(state: string, now: Date): Promise<void> {
	await mkdir(state, { recursive: true })
	await writeFile(path.join(state, BASELINE_FILE), `${now.toISOString()}\n`)
}

async function regenerate(directories: Directories, context: RoleRulesContext): Promise<number> {
	const { ledger, output, state } = directories
	const counted = await counted_since(directories, context.now)
	const ranked = await hook_ledger_read.read_lines(ledger, RANK_DAYS, utc_midnight(context.now))
	const listed = await listed_in(output)

	await write_files(output, role_rules.files_of(role_rules.tally(ranked), context.rows))
	report(counted, listed)
	await write_baseline(state, context.now)

	return 0
}

async function run(
	_argv: ReadonlyArray<string>,
	context: RoleRulesContext = default_context(),
): Promise<number> {
	const { ledger, state, output } = context

	if (ledger !== undefined && state !== undefined) {
		return await regenerate({ ledger, state, output }, context)
	}

	console.error(NO_STATE)

	return 1
}

const role_rules_cli = { run }

export { role_rules_cli }
export type { RoleRulesContext }
