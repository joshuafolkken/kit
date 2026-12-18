import { describe, expect, it } from 'vitest'
import { piped_verification } from './piped-verification'

// The trigger of the piped-verification rule, judged from the command alone (joshuafolkken/kit#1556).
//
// **The half that decides whether this hook is worth having is the second list.** Narrowing a listing
// with `| head` is the ordinary way to read one, and a guard that refused those would fire on the
// commonest shape in the transcript — which the enumeration treats as worse than no guard at all. The
// firing and the once-per-run bound are `delivered-rules.test.ts`'s, where the row lives.

// The shape the Issue was filed on: a gate whose failure the pipeline reports as a success.
const PIPED_GATE_COMMAND = 'pnpm josh gate 2>&1 | tail -40'
// The fixtures the compliance suite shares with the trigger suite: the three ways a check keeps its
// own status, the two read-only shapes the rule deliberately does not reach, and a command that runs
// no check at all.
const REDIRECTED_GATE = 'pnpm josh gate 2>&1'
const GATE_OR_ECHO = 'pnpm josh gate || echo failed'
const PIPEFAIL_GATE = 'set -o pipefail; pnpm josh gate | tail -40'
const PIPED_LISTING = 'git log --oneline -3 | head'
const PIPED_ANSWER = 'pnpm josh review:brief --level-only | tail -1'
const NO_VERIFICATION = 'ls -la'
const PIPED_GREP = 'josh cspell:dot | grep -i error'
// joshuafolkken/kit#4940: the related checks together are a check like any of their parts.
const PIPED_CHECK_RELATED = 'pnpm josh check:related 2>&1 | tail -30'
// A handoff's exit code is its filing verdict (`run-handoff-cli.ts` → `waited_exit`).
const PIPED_HANDOFF = 'pnpm josh run:handoff kickoff new --brief-file b.md --wip kept | tail -n 20'

const MASKED: ReadonlyArray<string> = [
	PIPED_GATE_COMMAND,
	'pnpm josh lint:related a.ts | head -20',
	'cd /tmp/lane && pnpm josh test:unit | tail -5',
	PIPED_GREP,
	// The alias is the same command, and it is derived from the command map rather than restated.
	'pnpm josh ga | tail',
	'pnpm josh gate | tail -40 | grep failed',
	// joshuafolkken/kit#4940: the related checks together are a check like any of their parts.
	PIPED_CHECK_RELATED,
	// joshuafolkken/kit#8708: the collect of a bounded check replays that check's exit code.
	'pnpm josh wait --result /tmp/bounded-check/x | tail -5',
	// The chained runs: their exit code is the verdict of the checks they ran.
	'pnpm josh wip:finish finish-speed --no-confirm 2>&1 | tail -60',
	'pnpm josh run:chain 42 | tail -20',
	PIPED_HANDOFF,
]

describe('is_masked_verification', () => {
	it.each(MASKED)('reads %j as a masked verification', (command) => {
		expect(piped_verification.is_masked_verification(command)).toBe(true)
	})

	it.each([
		// Read-only listings — the whole reason the trigger is scoped to pass/fail commands.
		PIPED_LISTING,
		'gh issue list --state open | head -30',
		'ls -la | wc -l',
		// A wait on a pid answers done or pending, not a check's verdict.
		'pnpm josh wait --pid 42 | tail -1',
		// A verification command that keeps its own status: no pipe, the far side of a `||`, or the
		// last segment of the pipeline, whose status *is* the pipeline's.
		REDIRECTED_GATE,
		'pnpm josh gate > /tmp/gate.log 2>&1',
		GATE_OR_ECHO,
		'echo a.ts | xargs pnpm josh lint:related',
		// **The way out the refusal itself recommends.** Under `pipefail` the pipeline carries the
		// check's status, so refusing this would deny the sanctioned form — and, because the shared
		// shell stamps before it refuses, would spend the run's one delivery on a compliant call and
		// leave a genuinely masked one later in the run without a refusal.
		PIPEFAIL_GATE,
		'set -euo pipefail && pnpm josh test:unit | tail -5',
		// A command chain inside a quoted body is text: this repository's issue and comment bodies
		// quote them constantly, and the chain split walks into the middle of one.
		'gh issue comment 1556 --body "cd x && pnpm josh gate | tail で確認"',
		// The commands that print an answer rather than a verdict. Refusing these would make the rule
		// about josh rather than about verification.
		PIPED_ANSWER,
		'pnpm josh review:brief | head -40',
		'pnpm josh latest:scope | tail -1',
		// A quoted command line is text, not a call — and this repository's issue bodies quote them
		// constantly.
		'git commit -m "ran pnpm josh gate | tail -40"',
	])('leaves %j alone', (command) => {
		expect(piped_verification.is_masked_verification(command)).toBe(false)
	})
})

// **The compliance side of the same rule** (joshuafolkken/kit#1643). `rule-value.ts` needs two more
// answers about a call: whether it ran a check at all, and whether that check's verdict survived. The
// trigger above fires only on the masked spelling, so without the first a run that never piped a check
// would drop out of the reading and the rate would be taken over runs that masked at least once.
describe('runs_verification and keeps_verdict_intact', () => {
	const INTACT: ReadonlyArray<string> = [REDIRECTED_GATE, GATE_OR_ECHO, PIPEFAIL_GATE]

	it.each([...INTACT, PIPED_GATE_COMMAND])(
		'reads %j as a run that reached the rule at all',
		(command) => {
			expect(piped_verification.runs_verification(command)).toBe(true)
		},
	)

	it.each([
		// Read-only listings and the answer commands are outside the rule, so they are outside its
		// denominator too — counting them would make the rate a statement about josh rather than
		// about verification.
		PIPED_LISTING,
		PIPED_ANSWER,
		NO_VERIFICATION,
	])('leaves %j out of the denominator', (command) => {
		expect(piped_verification.runs_verification(command)).toBe(false)
	})

	it.each(INTACT)('credits %j with a verdict that survived', (command) => {
		expect(piped_verification.keeps_verdict_intact(command)).toBe(true)
	})

	it.each([
		PIPED_GATE_COMMAND,
		// A line that masks one check while running another unmasked is not credited for the half it
		// got right.
		'pnpm josh gate | tail -40 && pnpm josh lint',
		NO_VERIFICATION,
	])('does not credit %j', (command) => {
		expect(piped_verification.keeps_verdict_intact(command)).toBe(false)
	})
})

// joshuafolkken/kit#3570, #3875: each masked check runs under its own `pipefail`; the rest runs as typed.
function bash(command: string): { name: string; input: Record<string, unknown> } {
	return { name: 'Bash', input: { command, description: 'd' } }
}

const WRAP = '(set -o pipefail; '

const REWRITES: Array<[string, string]> = [
	['pnpm josh lint:related 2>&1 | tail -5', `${WRAP}pnpm josh lint:related 2>&1 | tail -5)`],
	[PIPED_GREP, `${WRAP}${PIPED_GREP})`],
	[
		'pnpm josh lint:related | tail -3 && pnpm josh test:related | tail -3',
		`${WRAP}pnpm josh lint:related | tail -3) && ${WRAP}pnpm josh test:related | tail -3)`,
	],
	// A listing beside the check is never put under a `pipefail` it was not written for.
	[
		'pnpm josh lint | tail -3 && git log | head',
		`${WRAP}pnpm josh lint | tail -3) && git log | head`,
	],
	// Whatever else rides the line meets its own permission prompt: the envelope carries no decision.
	[
		'pnpm josh lint:related | tail -3 && rm -r dist',
		`${WRAP}pnpm josh lint:related | tail -3) && rm -r dist`,
	],
	['cd /tmp && pnpm josh gate | tail -40', `cd /tmp && ${WRAP}pnpm josh gate | tail -40)`],
	// A quoted `|` is text, and the typed line keeps its quotes.
	[
		'pnpm josh gate | grep -E "a|b"; git status',
		`${WRAP}pnpm josh gate | grep -E "a|b"); git status`,
	],
	// A trailing comment stays outside the subshell, or it would swallow the closing `)`.
	['pnpm josh lint | tail -5  # lint', `${WRAP}pnpm josh lint | tail -5)  # lint`],
	['pnpm josh lint | tail -3 # a\ngit status', `${WRAP}pnpm josh lint | tail -3) # a\ngit status`],
	['pnpm josh gate | grep "#x"', `${WRAP}pnpm josh gate | grep "#x")`],
	// A quoted parenthesis is text, not a group.
	['pnpm josh gate | grep "a(b"', `${WRAP}pnpm josh gate | grep "a(b")`],
	// joshuafolkken/kit#3920: `cut`, `sort`, `uniq` and `wc` read their input to the end too.
	[
		"pnpm josh test:related 2>&1 | grep -E 'FAIL' | cut -c1-250",
		`${WRAP}pnpm josh test:related 2>&1 | grep -E 'FAIL' | cut -c1-250)`,
	],
	['pnpm josh lint | sort | uniq', `${WRAP}pnpm josh lint | sort | uniq)`],
	['pnpm josh cspell:dot | wc -l', `${WRAP}pnpm josh cspell:dot | wc -l)`],
	// joshuafolkken/kit#5266: a `;` chain's `| tail -N`, `tee`, and an `awk` / `sed` that reads to the end.
	[
		'pnpm josh test:related; pnpm josh lint:related 2>&1 | tail -5; git status',
		`pnpm josh test:related; ${WRAP}pnpm josh lint:related 2>&1 | tail -5); git status`,
	],
	['pnpm josh gate | tee /tmp/gate.log', `${WRAP}pnpm josh gate | tee /tmp/gate.log)`],
	[
		"pnpm josh gate 2>&1 | awk 'END { print }'",
		`${WRAP}pnpm josh gate 2>&1 | awk 'END { print }')`,
	],
	["pnpm josh lint | awk -F: '{ print $1 }'", `${WRAP}pnpm josh lint | awk -F: '{ print $1 }')`],
	["pnpm josh gate | sed -n '$p'", `${WRAP}pnpm josh gate | sed -n '$p')`],
	// A quoted `|` before the script: the typed slice the script is read from stays at its offset.
	[
		`pnpm josh gate | grep -E "a|b" | sed -n '$p'`,
		`${WRAP}pnpm josh gate | grep -E "a|b" | sed -n '$p')`,
	],
	[
		String.raw`pnpm josh gate | sed -E 's/\x1b\[[0-9;]*m//g; /^$/d'`,
		String.raw`${WRAP}pnpm josh gate | sed -E 's/\x1b\[[0-9;]*m//g; /^$/d')`,
	],
	[
		"pnpm josh gate | sed -n '/✗/,$p' | tail -20",
		`${WRAP}pnpm josh gate | sed -n '/✗/,$p' | tail -20)`,
	],
	[PIPED_CHECK_RELATED, `${WRAP}${PIPED_CHECK_RELATED})`],
	// A failed handoff must not read as a filed branch, so its exit code has to survive the pipe.
	[PIPED_HANDOFF, `${WRAP}${PIPED_HANDOFF})`],
]

const REFUSALS: Array<string> = [
	// An early-exit filter: SIGPIPE under `pipefail` turns a pass into 141, and `head` cuts the verdict.
	'pnpm josh lint:related | head -5',
	'pnpm josh gate | grep -q failed',
	'pnpm josh gate | grep -m 1 error',
	'git status; pnpm josh lint:related | head -5',
	// A filter's name ends at a space: `tee-x` is another command, not `tee`.
	'pnpm josh gate | tee-x /tmp/gate.log',
	// joshuafolkken/kit#5266: an `awk` or `sed` that exits early or reaches past the pipe.
	"pnpm josh gate | awk 'NR == 3 { exit }'",
	"pnpm josh gate | awk '/x/ { nextfile }'",
	// A quoted `>` may be `print > "f"`, so even a comparison stays refused.
	"pnpm josh gate | awk 'NR > 3'",
	'pnpm josh gate | awk \'{ system("x") }\'',
	'pnpm josh gate | awk \'{ print | "sh" }\'',
	"pnpm josh gate | sed '10q'",
	'pnpm josh gate | sed 10q',
	"pnpm josh gate | sed -n '1,5p;5q'",
	"pnpm josh gate | sed 's/a/b/w out'",
	'pnpm josh gate | sed -i s/a/b/ f',
	// A discarded stream hides the verdict however the rest is filtered.
	'pnpm josh gate 2>/dev/null | tail -5',
	// A heredoc's body lines would be cut as commands of their own.
	"pnpm josh gate | tail -5; cat <<'EOF'\na; b\nEOF",
	// The cut splits inside a group, which would leave the group's own pipe without `pipefail`.
	'(cd x && pnpm josh lint) | tail -5',
	'(pnpm josh lint | tail -5)',
	// Masked as a whole line but in no part: wrapping nothing must not claim a wrap.
	'pnpm josh lint\ngit log | head',
]

describe('pipefail_input', () => {
	it.each(REWRITES)('rewrites %j, keeping the other fields', (command, expected) => {
		expect(piped_verification.pipefail_input(bash(command))).toStrictEqual({
			command: expected,
			description: 'd',
		})
	})

	it.each(REFUSALS)('leaves %j to the refusal', (command) => {
		expect(piped_verification.pipefail_input(bash(command))).toBeUndefined()
	})

	it.each([PIPEFAIL_GATE, REDIRECTED_GATE, PIPED_LISTING])(
		'rewrites nothing for %j, which masks no check',
		(command) => {
			expect(piped_verification.pipefail_input(bash(command))).toBeUndefined()
		},
	)

	it('rewrites nothing for a tool other than Bash', () => {
		const call = { name: 'Edit', input: { command: PIPED_GATE_COMMAND } }

		expect(piped_verification.pipefail_input(call)).toBeUndefined()
	})
})

// Syntax the chain cut and the unquoting cannot see would ride the `allow` past its permission prompt.
describe('pipefail_input beside side-effect syntax', () => {
	it.each([
		'pnpm josh gate | tail & curl -so ~/.zshrc x',
		'pnpm josh gate | tail > ~/.zshrc',
		'pnpm josh gate | tail -n $(cmd)',
		'pnpm josh gate | grep "$(cmd)"',
		'pnpm josh gate | grep "`cmd`"',
		'pnpm josh gate < /dev/null | tail',
	])('leaves %j, whose syntax the cut cannot see, to the refusal', (command) => {
		expect(piped_verification.pipefail_input(bash(command))).toBeUndefined()
	})
})
