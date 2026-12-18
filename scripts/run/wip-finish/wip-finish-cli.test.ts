import { run_chain, type ChainRun, type ChainStage } from '#scripts/run/review/run-chain'
import { wip_verdict_interaction } from '#scripts/run/wip-verdict/wip-verdict-interaction'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { wip_finish_cli } from './wip-finish-cli'

const NAME = 'finish-speed'
const USAGE =
	'Usage: josh wip:finish <name> [--after-go | --no-confirm] [--round <1|2|3|4|5>] [--accept-metrics <why>]'
const STOP_EXIT = 2
const AFTER_GO = '--after-go'
const CHECK_RELATED = 'check:related'
const ACCEPT_METRICS = '--accept-metrics'
const MAIN_MERGE = 'main:merge'
const AT = '2026-12-17T00:00:00.000Z'
const MERGE_MS = 3100
const CHECK_MS = 400
const TIMED = [
	{ name: MAIN_MERGE, at: AT, elapsed_ms: MERGE_MS },
	{ name: CHECK_RELATED, at: AT, elapsed_ms: CHECK_MS },
]

function stage_names(): ReadonlyArray<string> {
	const [call] = vi.mocked(run_chain.run_untraced).mock.calls

	return (call?.[0] ?? []).map((stage) => stage.name)
}

function untraced_returns(chain: ChainRun): void {
	vi.spyOn(run_chain, 'run_untraced').mockResolvedValue(chain)
}

beforeEach(() => {
	vi.spyOn(console, 'info').mockImplementation(vi.fn())
	vi.spyOn(console, 'error').mockImplementation(vi.fn())
	vi.spyOn(wip_verdict_interaction, 'is_due').mockResolvedValue(false)
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('wip_finish_cli.run — the arguments', () => {
	it.each([
		[[]],
		[[NAME, 'other']],
		[[NAME, AFTER_GO, '--no-confirm']],
		[[NAME, '--round', '6']],
		[[NAME, '--unknown']],
		[[NAME, AFTER_GO, ACCEPT_METRICS, 'why']],
	])('refuses %j with the usage line', async (argv) => {
		untraced_returns({ stops: [], stages: [] })

		await expect(wip_finish_cli.run(argv)).resolves.toBe(1)
		expect(console.error).toHaveBeenCalledWith(USAGE)
		expect(run_chain.run_untraced).not.toHaveBeenCalled()
	})

	it('takes the branch with or without its wip/ prefix', async () => {
		untraced_returns({ stops: [], stages: [] })

		await expect(wip_finish_cli.run([`wip/${NAME}`])).resolves.toBe(0)
		expect(vi.mocked(run_chain.run_untraced).mock.calls[0]?.[1]).toBe(NAME)
	})

	it('carries --accept-metrics into the stages, so a rerun keeps it', async () => {
		untraced_returns({ stops: [], stages: [] })

		await wip_finish_cli.run([NAME, ACCEPT_METRICS, 'why'])
		const [call] = vi.mocked(run_chain.run_untraced).mock.calls
		const related = call?.[0].find((stage) => stage.name === CHECK_RELATED)

		expect(related?.next(NAME)).toContain("--accept-metrics 'why'")
	})

	it('runs the second half on --after-go', async () => {
		untraced_returns({ stops: [], stages: [] })

		await wip_finish_cli.run([NAME, AFTER_GO])
		expect(stage_names()[0]).toBe('lane:limit')
		expect(stage_names()).not.toContain(MAIN_MERGE)
	})
})

describe('wip_finish_cli.run — the report', () => {
	it('prints the stages it ran with their elapsed times and the next step', async () => {
		untraced_returns({ stops: [], stages: TIMED })

		await expect(wip_finish_cli.run([NAME])).resolves.toBe(0)
		expect(console.info).toHaveBeenCalledWith(
			`wip:finish ${NAME} — ran main:merge 3.1 s → check:related 0.4 s`,
		)
		expect(console.info).toHaveBeenCalledWith(
			expect.stringContaining(`next: report the build and wait for the owner's go`),
		)
	})

	// The same condition wip:verdict refuses on names the interaction review as its own brief.
	it('names the separate interaction brief after --after-go where it is due', async () => {
		vi.mocked(wip_verdict_interaction.is_due).mockResolvedValue(true)
		untraced_returns({ stops: [], stages: TIMED })

		await expect(wip_finish_cli.run([NAME, AFTER_GO])).resolves.toBe(0)
		expect(console.info).toHaveBeenCalledWith(
			expect.stringContaining('`pnpm josh review:brief --interaction`'),
		)
	})

	// The bare first half ends at the report, so it reads nothing for a line it does not print.
	it('reads no interaction status on the bare first half', async () => {
		untraced_returns({ stops: [], stages: TIMED })

		await expect(wip_finish_cli.run([NAME])).resolves.toBe(0)
		expect(wip_verdict_interaction.is_due).not.toHaveBeenCalled()
	})

	it('reports the stop, its next action and the elapsed times, exiting 1', async () => {
		const stage: ChainStage = { name: CHECK_RELATED, argv: [], next: () => 'fix the red check' }

		const stop = { stage, code: STOP_EXIT, next: stage.next }

		untraced_returns({ stop, stops: [stop], stages: TIMED })

		await expect(wip_finish_cli.run([NAME])).resolves.toBe(1)
		expect(console.error).toHaveBeenCalledWith(
			`wip:finish ${NAME} — stopped at check:related (exit 2)\nnext: fix the red check\nran: main:merge 3.1 s → check:related 0.4 s`,
		)
	})
})
