#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { cli_flags } from '#scripts/lib/cli-flags'
import { run_chain } from '#scripts/run/review/run-chain'
import { wip_finish_stages, type FinishMode } from './wip-finish-stages'

// `josh wip:finish <name> [--after-go | --no-confirm] [--round 2]` — a no-filing finish's command
// steps in one call (`wip-finish-stages.ts`), stopping at the first refusal with the action after it.

const USAGE = 'Usage: josh wip:finish <name> [--after-go | --no-confirm] [--round <1|2>]'
const OPTIONS = {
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

interface FinishRequest {
	mode: FinishMode
	is_unconfirmed: boolean
}

type Values = NonNullable<ReturnType<typeof cli_flags.arguments_of<typeof OPTIONS>>>['values']

// `--after-go` and `--no-confirm` exclude each other: the second runs both halves.
function request_from(name: string, values: Values): FinishRequest | undefined {
	const round = values.round ?? FIRST_ROUND
	const is_after_go = values['after-go'] === true
	const is_unconfirmed = values['no-confirm'] === true

	if (!ROUNDS.has(round) || (is_after_go && is_unconfirmed)) return undefined
	const is_second_round = round === SECOND_ROUND

	return {
		mode: { name: name.replace(WIP_PREFIX, ''), is_after_go, is_second_round },
		is_unconfirmed,
	}
}

function request_of(argv: ReadonlyArray<string>): FinishRequest | undefined {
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

async function run(argv: ReadonlyArray<string>): Promise<number> {
	const request = request_of(argv)

	if (request === undefined) return refuse(USAGE)
	const { mode, is_unconfirmed } = request
	const stages = wip_finish_stages.stages_of(mode, is_unconfirmed, print)
	const runner = run_chain.josh_runner(`${COMMAND} ${mode.name}`)
	const chain = await run_chain.run_untraced(stages, mode.name, print, runner)

	if (chain.stop !== undefined) return refuse(run_chain.stop_report(chain.stop, mode.name, COMMAND))
	print(run_chain.done_report(stages, mode.name, COMMAND))
	print(`next: ${wip_finish_stages.done_next(mode, is_unconfirmed)}`)

	return run_chain.SUCCESS_EXIT_CODE
}

async function main(argv: ReadonlyArray<string>): Promise<void> {
	process.exitCode = await run(argv)
}

const wip_finish_cli = { run }

if (cli_entry.is_main(import.meta.url)) await main(cli_entry.command_arguments())

export { wip_finish_cli }
