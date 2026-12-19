#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { delivered_rules } from './delivered-rules'
import { guard_remedy } from './guard-remedy'
import { guard_rule_rows } from './guard-rule-rows'
import type { StopRule } from './stop-rule-rows'

// `josh rule:list` — the list of trigger-delivered rules, rendered from the guard rows themselves.
// One item per `MEASURED_RULES` row in delivery order, then the `Stop`
// hook's rows; each carries its single source, the call it fires on and the turn it stays silent on.
// The prose is each row's own `about`, so a row added there is listed without a document edit.

const HEADER =
	'# Trigger-delivered rules — rendered by `pnpm josh rule:list` from `scripts/rules/delivered-rules.ts`'
const MISSING_WHY = '(no `why` in `scripts/rules/guard-remedy.ts`)'

function item({ id, about }: StopRule): string {
	return [
		`- **${about.title}** (\`${id}\`, ${about.topic})`,
		`  - instead: ${about.brief}`,
		`  - fires: \`${about.entry ?? delivered_rules.PRETOOL_GUARD}\` — ${about.fires}`,
		`  - silent: ${about.quiet}`,
		`  - not automated: ${guard_remedy.why_of(id) ?? MISSING_WHY}`,
	].join('\n')
}

// Every row, or with `ids` only theirs — the detail `session-start-rules.ts` points a session at.
function render(ids: ReadonlyArray<string> = []): string {
	const rows = guard_rule_rows.rows().filter((rule) => ids.length === 0 || ids.includes(rule.id))

	return [HEADER, '', ...rows.map((rule) => item(rule))].join('\n')
}

// The refusal for ids no row carries, or `undefined` when every id is a row's.
function unknown_error(ids: ReadonlyArray<string>): string | undefined {
	const known = new Set(guard_rule_rows.rows().map((rule) => rule.id))
	const unknown = ids.filter((id) => !known.has(id))

	if (unknown.length === 0) return undefined

	return `rule:list: no rule ${unknown.join(', ')} — \`pnpm josh rule:list\` lists every id`
}

function run(ids: ReadonlyArray<string>): number {
	const error = unknown_error(ids)

	if (error !== undefined) {
		console.error(error)

		return 1
	}

	process.stdout.write(`${render(ids)}\n`)

	return 0
}

if (cli_entry.is_main(import.meta.url)) process.exitCode = run(cli_entry.command_arguments())

const rule_list = { MISSING_WHY, render, unknown_error }

export { rule_list }
