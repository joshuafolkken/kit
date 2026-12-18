import { delivered_rules, type MeasuredRule } from './delivered-rules'

// The rules a session is told at its start, before its first call. Measured over 30 days
// (`pnpm josh rule:value --period 30`), 83–94% of these rows' refusals in lane children were the first
// in that context: the model tripped them because it had not met the rule yet. Each line is the row's
// own `about`, so the text stays single-sourced in the guard row.
const FIRST_USE_RULE_IDS: ReadonlyArray<string> = [
	'implementation-cut',
	'lane-spilled-read',
	'direct-vitest-run',
	'direct-issue-read',
	'lane-background',
]

const HEADER =
	'Rules the hooks hold from the first call (all of them: `pnpm josh rule:list`) — each fires on:'

function rows(): Array<MeasuredRule> {
	return FIRST_USE_RULE_IDS.flatMap((id) =>
		delivered_rules.MEASURED_RULES.filter((rule) => rule.id === id),
	)
}

function line({ id, about }: MeasuredRule): string {
	return `- ${about.title} (\`${id}\`, ${about.topic}): ${about.fires}`
}

function render(): string {
	return [HEADER, ...rows().map((rule) => line(rule))].join('\n')
}

const session_start_rules = { FIRST_USE_RULE_IDS, HEADER, render, rows }

export { session_start_rules }
