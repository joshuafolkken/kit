#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { cli_flags } from '#scripts/lib/cli-flags'
import { run_chain, type ChainRun } from '#scripts/run/review/run-chain'
import { wip_verdict_interaction } from '#scripts/run/wip-verdict/wip-verdict-interaction'
import { wip_finish_stages, type FinishMode } from './wip-finish-stages'

// `josh wip:finish <name> [--after-go | --no-confirm] [--round 2] [--accept-metrics <why>]` — a
// no-filing finish's command steps in one call (`wip-finish-stages.ts`), stopping at the first refusal
// with the action after it.

const USAGE =
	'Usage: josh wip:finish <name> [--after-go | --no-confirm] [--round <1|2>] [--accept-metrics <why>]'
const OPTIONS = {
	'accept-metrics': { type: 'string' },
	'after-go': { type: 'boolean' },
	'no-confirm': { type: 'boolean' },
	round: { type: 'string' },
} as const
const COMMAND = 'wip:finish'
const FIRST_ROUND = '1'
const SECOND_ROUND = '2'
const ROUNDS: ReadonlySet<string> = new Set([FIRST_ROUND, SECOND_ROUND])
const WIP_PREFIX = /^wip\//u
const FAILURE_EXIT_CODE = 1

type Values = NonNullable<ReturnType<typeof cli_flags.arguments_of<typeof OPTIONS>>>['values']

// `--after-go` excludes `--no-confirm` (which runs both halves) and `--accept-metrics` (its half has
// no metrics stage, so the reason would be dropped).
function is_after_go_mixed(values: Values): boolean {
	return values['no-confirm'] === true || values['accept-metrics'] !== undefined
}

function request_from(name: string, values: Values): FinishMode | undefined {
	const round = values.round ?? FIRST_ROUND
	const is_after_go = values['after-go'] === true
	const is_unconfirmed = values['no-confirm'] === true

	if (!ROUNDS.has(round) || (is_after_go && is_after_go_mixed(values))) return undefined
	const is_second_round = round === SECOND_ROUND

	return {
		name: name.replace(WIP_PREFIX, ''),
		is_after_go,
		is_second_round,
		is_unconfirmed,
		accept_reason: values['accept-metrics'],
	}
}

function request_of(argv: ReadonlyArray<string>): FinishMode | undefined {
	const parsed = cli_flags.arguments_of(argv, OPTIONS)

	if (parsed === undefined) return undefined
	const [name, ...rest] = parsed.positionals

	return name === undefined || rest.length > 0 ? undefined : request_from(name, parsed.values)
}

function refuse(message: string): number {
	console.error(message)

	return FAILURE_EXIT_CODE
}

function print(text: string): void {
	console.info(text)
}

// A stopped finish is the one most worth timing, so its report keeps each stage's elapsed time too.
function stop_report(chain: ChainRun, name: string): string {
	const report = run_chain.stops_report(chain.stops, name, COMMAND)

	return `${report}\nran: ${run_chain.stages_line(chain.stages)}`
}

// Read only where the next line names the review: the bare first half ends at the report.
async function is_interaction_due(mode: FinishMode): Promise<boolean> {
	return wip_finish_stages.reaches_brief(mode) && (await wip_verdict_interaction.is_due())
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
	const mode = request_of(argv)

	if (mode === undefined) return refuse(USAGE)
	const stages = wip_finish_stages.stages_of(mode, print)
	const runner = run_chain.josh_runner(`${COMMAND} ${mode.name}`)
	const chain = await run_chain.run_untraced(stages, mode.name, print, runner)

	if (chain.stops.length > 0) return refuse(stop_report(chain, mode.name))
	print(run_chain.done_report(chain.stages, mode.name, COMMAND))
	print(`next: ${wip_finish_stages.done_next(mode, await is_interaction_due(mode))}`)

	return run_chain.SUCCESS_EXIT_CODE
}

async function main(argv: ReadonlyArray<string>): Promise<void> {
	process.exitCode = await run(argv)
}

const wip_finish_cli = { run }

if (cli_entry.is_main(import.meta.url)) await main(cli_entry.command_arguments())

export { wip_finish_cli }
