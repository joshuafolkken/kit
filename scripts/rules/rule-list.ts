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

function render(): string {
	return [HEADER, '', ...guard_rule_rows.rows().map((rule) => item(rule))].join('\n')
}

if (cli_entry.is_main(import.meta.url)) process.stdout.write(`${render()}\n`)

const rule_list = { MISSING_WHY, render }

export { rule_list }
