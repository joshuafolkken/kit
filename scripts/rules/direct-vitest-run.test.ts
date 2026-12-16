import { delivered_rules_harness } from '#tools/rules/delivered-rules-harness'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { delivered_rules } from './delivered-rules'
import { direct_vitest_run } from './direct-vitest-run'
import { lane_direct_tool } from './lane-direct-tool'
import { poll_loop } from './poll-loop'

// joshuafolkken/kit#7144: a hand-typed `vitest run` that `pnpm josh test:related` can carry is pointed
// there on every occurrence; a value-taking flag, another subcommand, help and a reserved run stay
// silent.

const harness = delivered_rules_harness.create_harness('rule-guard-vitest-run-')
const { payload_of } = harness
const NOW_MS = 1_700_000_000_000
const LATER_MS = NOW_MS + 1000
const ROW_ID = 'direct-vitest-run'
const PNPM_VITEST_RUN = 'pnpm vitest run'
const FILE = 'scripts/rules/poll-loop.test.ts'
const RELATED = 'pnpm josh test:related'

beforeEach(() => {
	process.env[delivered_rules.SWITCH_ENV_KEY] = ''
})

afterAll(() => {
	harness.cleanup()
})

describe('direct_vitest_run.is_direct_vitest_run — refuses', () => {
	it.each([
		'vitest',
		'vitest run',
		'vitest run scripts/rules/poll-loop.test.ts',
		'vitest scripts/rules/poll-loop.test.ts',
		PNPM_VITEST_RUN,
		'pnpm exec vitest run -t "a title"',
		'npx vitest run --reporter=dot',
		'node_modules/.bin/vitest run',
		"sh -c 'pnpm vitest run'",
		'pnpm josh ms && pnpm vitest run',
	])('refuses %j', (command) => {
		expect(direct_vitest_run.is_direct_vitest_run(command)).toBe(true)
	})
})

describe('direct_vitest_run.is_direct_vitest_run — is silent on', () => {
	it.each([
		'pnpm josh test:related scripts/rules/poll-loop.test.ts',
		'pnpm vitest run --project unit',
		'pnpm vitest run --project=unit',
		'vitest run --config vitest.harness.config.ts',
		'vitest run -c vitest.harness.config.ts',
		'vitest run --config=vitest.harness.config.ts',
		'vitest run -c=vitest.harness.config.ts',
		'vitest bench',
		'vitest list',
		'vitest init browser',
		'vitest typecheck',
		'vitest related scripts/rules/poll-loop.ts',
		'vitest watch',
		'vitest dev',
		'vitest --help',
		'vitest -h',
		'vitest --version',
		'vitest -v',
		'pnpm josh reserved-run 4 -- pnpm vitest run',
		'echo "pnpm vitest run"',
		"git commit -m 'vitest run'",
	])('is silent on %j', (command) => {
		expect(direct_vitest_run.is_direct_vitest_run(command)).toBe(false)
	})
})

// joshuafolkken/kit#8686: the reading `lane-direct-tool` rewrites a lane's vitest line on.
describe('direct_vitest_run.is_carried_arguments', () => {
	it.each([[[]], [['run', '-u', 'a.test.ts']], [['a.test.ts', '--update']]])(
		'carries %j',
		(args) => {
			expect(direct_vitest_run.is_carried_arguments(args)).toBe(true)
		},
	)

	it.each([[['run', '--project', 'unit']], [['run', '--config=v.ts']], [['list', 'a.test.ts']]])(
		'leaves %j',
		(args) => {
			expect(direct_vitest_run.is_carried_arguments(args)).toBe(false)
		},
	)
})

describe('direct-vitest-run — delivered through the guard', () => {
	it('refuses every occurrence, the reissue included', () => {
		const payload = payload_of('vitest-run-every', PNPM_VITEST_RUN)

		expect(delivered_rules.delivery(payload, NOW_MS)).toBe(
			direct_vitest_run.DIRECT_VITEST_RUN_REASON,
		)
		expect(delivered_rules.delivery(payload, LATER_MS)).toBe(
			direct_vitest_run.DIRECT_VITEST_RUN_REASON,
		)
	})

	it('leaves a polling loop over a vitest run to poll-loop alone', () => {
		const command = 'while ! pnpm vitest run; do sleep 5; done'

		expect(delivered_rules.delivery(payload_of('vitest-run-poll', command), NOW_MS)).toBe(
			poll_loop.POLL_LOOP_REASON,
		)
	})

	it('is registered ahead of timed-rerun and lane-direct-tool', () => {
		const ids = delivered_rules.DELIVERED_RULES.map((row) => row.id)

		expect(ids.indexOf(ROW_ID)).toBeLessThan(ids.indexOf('timed-rerun'))
		expect(ids.indexOf(ROW_ID)).toBeLessThan(ids.indexOf('lane-direct-tool'))
	})

	it('points the refusal at test:related', () => {
		expect(direct_vitest_run.DIRECT_VITEST_RUN_REASON).toContain(RELATED)
	})
})

// A one-command run `test:related` carries is rewritten to it in any session, not refused; the
// exclusions above stay silent and a line it cannot carry keeps the refusal.
describe('lane_direct_tool.test_related_command — the rewrite to test:related', () => {
	it.each([
		[`vitest run ${FILE}`, `${RELATED} ${FILE}`],
		[`${PNPM_VITEST_RUN} ${FILE}`, `${RELATED} ${FILE}`],
		[`npx vitest run ${FILE} -u`, `${RELATED} ${FILE} -u`],
		[`pnpm exec vitest ${FILE} --reporter=dot`, `${RELATED} ${FILE} --reporter=dot`],
	])('rewrites %j to %j', (command, expected) => {
		expect(lane_direct_tool.test_related_command(command)).toBe(expected)
	})

	it.each([
		`${PNPM_VITEST_RUN} ${FILE} | tail -5`,
		`pnpm josh ms && ${PNPM_VITEST_RUN} ${FILE}`,
		`CI=1 ${PNPM_VITEST_RUN} ${FILE}`,
		`time ${PNPM_VITEST_RUN} ${FILE}`,
		`${PNPM_VITEST_RUN} --project unit`,
		`${PNPM_VITEST_RUN} --config vitest.harness.config.ts`,
		`${PNPM_VITEST_RUN} -t "a title"`,
		`vitest bench ${FILE}`,
	])('leaves %j to the refusal', (command) => {
		expect(lane_direct_tool.test_related_command(command)).toBeUndefined()
	})
})

describe('direct-vitest-run — the rewrite on the row', () => {
	it('is the row this rule rewrites with, outside a lane too', () => {
		const row = delivered_rules.DELIVERED_RULES.find((rule) => rule.id === ROW_ID)

		expect(row?.rewrite).toBe(lane_direct_tool.test_related_input)
		expect(row?.rewrite_note).toBe(direct_vitest_run.TEST_RELATED_NOTE)
	})

	it('lands the rewritten line on the run the row keeps', () => {
		const input = lane_direct_tool.test_related_input({
			name: 'Bash',
			input: { command: `vitest run ${FILE}` },
		})
		const call = { name: 'Bash', input: input ?? {} }

		expect(direct_vitest_run.ROW.keeps(call)).toBe(true)
		expect(direct_vitest_run.ROW.is_trigger(call)).toBe(false)
	})
})
