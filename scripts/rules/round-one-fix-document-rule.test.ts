import { read_unwrapped } from '#scripts/document/ai-document-fixture'
import { describe, expect, it } from 'vitest'

// joshuafolkken/kit#4830: a lane child that fixed a round-1 finding reopened `run:review` and ran
// round 1 again, because nothing said `review:record` stamps the fixed tree and ship reuses that
// round, and the "gate before `git -y`" line read as binding a lane — where only `run:review` runs it.

const CHAIN_RULE = '.claude/skills/workflow-commands/chain-rule.md'
const LANE_STEP = '0. **A lane child**'
// joshuafolkken/kit#5946: step 0 is its own section, ending at the next heading.
const LANE_STEP_END = '## Orchestration facts single-sourced here'

function lane_step(): string {
	const content = read_unwrapped(CHAIN_RULE)

	return content.slice(content.indexOf(LANE_STEP), content.indexOf(LANE_STEP_END))
}

describe('chain-rule — a lane child records and ships after a round-1 fix', () => {
	it('step 0 says the record covers the fixed tree and run:review is not reopened', () => {
		const step = lane_step()

		expect(step).toContain('it stamps the fixed tree, so ship reuses this round 1')
		expect(step).toContain('never reopen `run:review`')
	})

	// joshuafolkken/kit#4835: a round-1 fix that reaches the run tooling makes the interaction review due.
	it('step 0 runs the interaction brief the record prints before the ship', () => {
		expect(lane_step()).toContain(
			'on `Interaction review now due`, record that pass before the ship, running it first if none ran beside round 1',
		)
	})

	// joshuafolkken/kit#4781: a lane child that ran round 1 with one reviewer left the interaction
	// review to run alone in ship, so step 0 names the second reviewer and its record.
	it('step 0 runs two reviewers on two briefs and records the second as the interaction pass', () => {
		expect(lane_step()).toContain(
			'on two briefs, two `reviewer`s side by side, the second recorded with `review:record --from-slot --interaction --issue <N>`',
		)
	})

	// joshuafolkken/kit#7730: the join's recheck judges the fixed tree before the ship, with the ship's
	// judgment; joshuafolkken/kit#8271: the record starts none, and the ship reads the recheck's answer.
	it("step 0 leaves the fixed tree's one test:pinned to the recheck before the ship", () => {
		expect(lane_step()).toContain('the record starts no `test:pinned`')
		expect(lane_step()).toContain(
			"the recheck runs the fixed tree's one `test:pinned` and the ship's pre-detach reads its answer — run none by hand",
		)
		expect(lane_step()).toContain(
			'`pnpm josh run:chain <N> --join --ship "<title> #<N>" --from recheck`',
		)
		expect(lane_step()).not.toContain('run:review --pinned')
	})

	it('checks review fixes before the first commit with the touched scope', () => {
		const content = read_unwrapped(CHAIN_RULE)

		expect(content).toContain(
			'After the last pre-commit review fix: `pnpm josh test:related --touched` once.',
		)
		expect(content).not.toContain('Any round-1 fix runs its affected scoped check and the gate')
	})
})

describe('chain-rule — a review round’s fixes are checked once', () => {
	// joshuafolkken/kit#4949: a lane child ran check:related after each round-1 finding it fixed,
	// and the earlier run added nothing the later one did not answer.
	it('leaves the full reach after review fixes to ship', () => {
		expect(read_unwrapped(CHAIN_RULE)).toContain(
			"ship's scoped pair runs full reach after review fixes",
		)
	})
})

// joshuafolkken/kit#5024: chain-rule said check:related after every edit while CLAUDE.md's Code
// Change Rules said re-run one check, and a lane child ran the minutes-long check:related per edit.
describe('chain-rule — one check per edit while implementing, check:related once before the review', () => {
	const ONE_CHECK = 'while implementing re-run one check'

	it('chain-rule and CLAUDE.md both re-run one check per edit while implementing', () => {
		expect(read_unwrapped(CHAIN_RULE)).toContain(ONE_CHECK)
		expect(read_unwrapped('CLAUDE.md')).toContain(ONE_CHECK)
	})

	it('chain-rule runs check:related once before run:review, not after every edit', () => {
		const content = read_unwrapped(CHAIN_RULE)

		expect(content).toContain('`pnpm josh check:related` once before `run:review`')
		expect(content).not.toContain('`pnpm josh check:related` after every edit')
	})
})

// joshuafolkken/kit#4983: ship's sync merges main and its scoped pair re-checks the tree, so a lane
// child's own main:merge and its last check:related before the ship were run twice.
describe('chain-rule — a lane child leaves the merge and the last check to ship', () => {
	it('step 0 runs no main:merge and names the conflict stop ship returns', () => {
		expect(lane_step()).toContain(
			"(no `main:merge` in the chain: `run:entry` merges main into a relaunched lane behind `origin/main`, ship's sync at the ship, stopping `conflict`)",
		)
	})

	it('step 0 runs no check:related after the round’s fixes or before a re-detach', () => {
		const step = lane_step()

		// The interaction brief refuses a tree the scoped pair has not passed, as round 1's does.
		expect(step).toContain("round's fixes, no `check:related` after them unless a brief follows")
		expect(step).toContain('`check:related`, `check` or `metrics` before it or a re-detach')
		expect(step).not.toContain('all made before one `pnpm josh check:related`')
	})

	it('step 0 says when ship reuses the pre-review green', () => {
		expect(lane_step()).toContain(
			'ship reuses the scoped pair green on this tree and base (no fix, main unmoved)',
		)
	})

	it('a lane child resolves ship’s conflict stop without check:related', () => {
		const content = read_unwrapped(CHAIN_RULE)

		expect(content).toContain(
			"A lane child's resolution of ship's `conflict` stop: markers removed → the re-detach the stop prints",
		)
		expect(content).not.toContain('markers removed → `pnpm josh check:related`')
	})
})
