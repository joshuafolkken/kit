import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { check_reuse } from '#scripts/gate/check-reuse'
import { gate_plan } from '#scripts/gate/gate-plan'
import { gate_tree } from '#scripts/gate/gate-tree'
import { git_command } from '#scripts/git/git-command'
import { git_fixture_workspace } from '#scripts/git/git-fixture-workspace'
import { review_attest } from '#scripts/review/review-attest'
import { review_checkout } from '#scripts/review/review-checkout'
import { review_round } from '#scripts/review/review-round'
import { review_stamps } from '#scripts/review/review-stamps'
import { wip_verdict_cli } from '#scripts/run/wip-verdict/wip-verdict-cli'
import type { HarnessResult } from '#tools/test/josh-harness'
import { josh_harness_fixture } from '#tools/test/josh-harness-fixture'
import { josh_in_process } from '#tools/test/josh-in-process'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { metrics_base } from './metrics-base'
import { metrics_command } from './metrics-command'

// The finish of a wip branch whose code total grew, in the order the how-to gives: record the growth,
// gate, review, `wip:verdict` (joshuafolkken/kit#9251). `josh metrics`, git and the verdict recorder
// are real. The gate's other checks and the reviewer are not run: `gate` and `review` below leave
// their records through the writers the real ones use, `gate` only once the metrics check passed.

const WIP_REF = 'refs/heads/wip/board'
// The fixture has no remote: the branch starts from this ref, which the recorder's fetch would refresh.
const ORIGIN_MAIN_REF = 'refs/remotes/origin/main'
const GROWN_FILE = 'scripts/grown.ts'
const GROWN_TEXT = 'export const GROWN_A = 1\nexport const GROWN_B = 1\n'
const ACCEPT: ReadonlyArray<string> = ['--accept', '--reason', 'Fixture code']
const RECORD: ReadonlyArray<string> = ['--record', 'board', '--rounds', '1']

const environment = josh_harness_fixture.open_environments(['kit'])

type Command = (argv: ReadonlyArray<string>) => Promise<number>

async function step(command: Command, argv: ReadonlyArray<string> = []): Promise<HarnessResult> {
	return await josh_in_process.run_in_process(environment('kit').root, command, argv)
}

async function point_at_head(reference: string): Promise<void> {
	await git_fixture_workspace.git(environment('kit').root, ['update-ref', reference, 'HEAD'])
}

async function checkpoint(): Promise<void> {
	const { root } = environment('kit')

	await git_fixture_workspace.git(root, ['add', '-A'])
	await git_fixture_workspace.git(root, ['commit', '-m', 'checkpoint'])
	await point_at_head(WIP_REF)
}

async function start_grown_wip(): Promise<void> {
	const { root } = environment('kit')
	const file = path.join(root, GROWN_FILE)

	await point_at_head(ORIGIN_MAIN_REF)
	await git_fixture_workspace.git(root, ['switch', '-c', 'worktree-agent-1'])
	mkdirSync(path.dirname(file), { recursive: true })
	writeFileSync(file, GROWN_TEXT)
	await checkpoint()
}

async function gate(): Promise<number> {
	const metrics_exit = await metrics_command.run_metrics(['--no-startup'])

	if (metrics_exit !== 0) return metrics_exit

	const tree = await gate_tree.read_gate_tree()

	review_stamps.gate_stamp.write(tree.files, { base: tree.base })
	check_reuse.write_green_labels(gate_plan.whole_tree_labels(true), tree)

	return 0
}

async function review(): Promise<number> {
	const checkout = await review_checkout.read_checkout()
	const tree = await gate_tree.read_gate_tree()
	const nonce = review_attest.record_target(checkout, checkout.root)

	review_round.record(1, checkout.root)
	review_stamps.briefed_stamp.write(tree.files, { base: tree.base })

	return review_attest.attest(nonce, checkout).status === 'ok' ? 0 : 1
}

async function record_growth(): Promise<void> {
	expect(await step(metrics_command.run_metrics, ACCEPT)).toMatchObject({ exit_code: 0 })
	await checkpoint()

	const approvals = metrics_base.approval_texts(environment('kit').root)

	expect([...approvals.keys()]).toStrictEqual(['wip-board.json'])
}

// The recorder prints through `console`, which vitest keeps from the streams `step` captures.
async function expect_verdict_recorded(): Promise<void> {
	const info = vi.spyOn(console, 'info').mockReturnValue()
	const error = vi.spyOn(console, 'error').mockReturnValue()
	const verdict = await step(wip_verdict_cli.run, RECORD)

	expect(error.mock.calls).toStrictEqual([])
	expect(info).toHaveBeenCalledWith(expect.stringContaining('wip verdict: recorded tree'))
	expect(verdict.exit_code).toBe(0)
}

beforeEach(() => {
	vi.stubEnv(metrics_base.BASE_VARIABLE, '')
	vi.spyOn(git_command, 'fetch_branch').mockResolvedValue('')
})

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllEnvs()
})

it(
	'records a grown wip branch, then passes the gate, the review and the verdict record',
	async () => {
		await start_grown_wip()
		expect(await step(gate)).toMatchObject({ exit_code: 1 })

		await record_growth()

		expect(await step(gate)).toMatchObject({ exit_code: 0 })
		expect(await step(review)).toMatchObject({ exit_code: 0 })
		await expect_verdict_recorded()
	},
	josh_harness_fixture.SCENARIO_TIMEOUT_MS,
)
