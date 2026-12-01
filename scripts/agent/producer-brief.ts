import { git_checkpoint } from '#scripts/git/git-checkpoint'
import { USAGE_ERROR_EXIT_CODE } from '#scripts/josh/josh-composite-arguments'
import { unasked_filing } from '#scripts/rules/unasked-filing'

// `josh producer:brief <name>` — the standing part of a no-filing producer's brief. The main line
// wrote it free-hand and, on 2026-11-28, wrote its own wish to run the tests into it; the command is
// now the one place that part is written, and only a quote worded as the person's request for the
// tests now lifts the deferral. The wording is checked, not who wrote it.
const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const QUOTE_FLAG = '--tests-now-quote'
// The user called for the finish, gave a commit instruction or typed an implementing keyword: this
// producer runs the finish (`prompts/collaboration-workflow/principles.md` → "consult-vs-execute").
const FINISH_FLAG = '--finish-quote'
// After the finish quote: the finish carries its verdict to the run instead of handing over unverified.
const CARRY_FLAG = '--carry'
const USAGE = `usage: pnpm josh producer:brief <name> [${QUOTE_FLAG} "<the user's words>" | ${FINISH_FLAG} "<the user's words>" [${CARRY_FLAG}]]`
const REFUSAL =
	`josh producer:brief: ${QUOTE_FLAG} does not carry the user's own request for the tests and the ` +
	'gate now (「テストと gate も」, "tests and the gate too") — pass their words bare. The main ' +
	"line's own wish is not a request; without one, the tests, the gate and the review wait for the finish."
const FINISH_REFUSAL =
	`josh producer:brief: ${FINISH_FLAG} does not carry the user's own call for the finish (「仕上げ」, ` +
	"a commit instruction or an implementing keyword) — pass their words bare. The main line's own wish is not a request."
const FINISH_WORDS: ReadonlyArray<RegExp> = [
	/仕上げ/u,
	/コミット/u,
	/\b(?:commit|finish)\b/iu,
	/\b(?:kickoff|halfrun|prrun|fullrun|backlogrun)\b/u,
]
// A guard against a quote that plainly says "not now", not a parser: the main line still decides
// whether the user called the finish. A finish word is negated only where the negation governs it.
// English: "don't" / "do not" / "not yet" / "never" / "hold off (on)" / "wait to|with|on" right before
// it, or "not yet" after it within the clause. Japanese: one of the negative morphemes below right
// after the finish stem (or its dictionary form), through at most two particles and a form of the
// verb "to do". A negation elsewhere ("don't wait, commit it", or one that belongs to a later word)
// leaves the call standing. The prohibitive particle counts only after a dictionary form and at a
// clause end (or before the emphatic particle), so the polite and colloquial imperatives stay calls;
// obligation forms stay calls too. The rows each phrase takes: `producer-brief.test.ts`.
// Known limit: no list of negative forms is complete. A false refusal exits 1 with its reason and the
// caller rephrases; a missed negation is caught by the main line, which decides whether the user called the finish.
const NEGATIVE_MORPHEMES: ReadonlyArray<string> = [
	'ない(?!と)',
	'なく(?!ちゃ|ては)',
	'なかっ',
	'ず(?!つ)',
	'ぬ',
	'まい',
	'ません',
	'不要',
	'なし',
	'まだ',
	'やめ',
	'待っ',
	'保留',
	'だめ',
	'ダメ',
	'禁止',
	'見送',
	'控え',
	'いらない',
	String.raw`(?<=る)な(?![^\s、。,.!！?？よ])`,
]
const NEGATED_FINISH: ReadonlyArray<RegExp> = [
	/\b(?:don't|do not|not yet|never|hold off(?: on)?|wait (?:to|with|on))\s+(?:the\s+)?(?:commit|finish)\b/iu,
	/\b(?:commit|finish)\b[^.,;:!?—]{0,12}\bnot yet\b/iu,
	new RegExp(
		`(?:仕上げ|コミット)(?:る|する)?[はをもの]{0,2}(?:し(?:ちゃ|ては)?|する|さ|せ)?(?:${NEGATIVE_MORPHEMES.join('|')})`,
		'u',
	),
]
const DEFERRED: ReadonlyArray<string> = [
	'- Do not run the tests, `pnpm josh gate` or the pre-commit review: they wait for the finish. Build the change and check it by running it.',
	'- A deferred test or its artifact (a golden, a snapshot) that is red or cannot run → report it as a finish item; do not fix it now.',
]

// What a quote flag needs its words to say, the refusal where they do not, and the brief lines.
interface QuoteRule {
	accepts: (quote: string) => boolean
	refusal: string
	lines: (quote: string) => ReadonlyArray<string>
}

interface Quoted {
	words: string
	rule: QuoteRule
}

interface BriefRequest {
	name: string
	quote: Quoted | undefined
}

// The person's own words call for the finish; a quoted phrase is not their call.
function is_finish(quote: string): boolean {
	const words = unasked_filing.own_words(quote)

	return (
		FINISH_WORDS.some((pattern) => pattern.test(words)) &&
		NEGATED_FINISH.every((pattern) => !pattern.test(words))
	)
}

function words_of(quote: string): string {
	return quote.trim().replaceAll(/\s+/gu, ' ')
}

function tests_now(quote: string): ReadonlyArray<string> {
	return [
		`- The user asked for the tests and the gate now: "${words_of(quote)}". Run the tests and \`pnpm josh gate\`; the pre-commit review still waits for the finish.`,
	]
}

// The finish's two depths (`.claude/agents/producer.md` → the finish); the main line picks one before
// the finish starts (`principles.md` → "consult-vs-execute").
const CARRY_LINES: ReadonlyArray<string> = [
	"Depth: finish (carry) — `main` merged, dependencies installed, related tests, refactor, spell-check words and docs regeneration, `pnpm josh gate --whole-tree` green; the review's findings come back to you to fix; end with `pnpm josh wip:verdict --record`.",
	'- A total grew → return its growth and wait for the owner\'s approval, quoted in this brief or a later request. Then checkpoint, run `pnpm josh metrics --accept --reason "<why>"` and checkpoint the record: before `pnpm josh gate --whole-tree`, the review and `pnpm josh wip:verdict`. Changed growth needs a new approval.',
	'- Leave the run only take-in, PR and merge. Anything else left (only what a person must do, or what the user deferred) → list it in the reply.',
]
const UNVERIFIED_LINES: ReadonlyArray<string> = [
	'Depth: finish (hand over unverified) — dependencies installed, related tests, refactor, spell-check words and docs regeneration, `pnpm josh lint:related` and `pnpm josh cspell:dot`; no `pnpm josh gate`, no review and no full unit suite: the run gates and reviews once.',
	'- Leave the run take-in, the gate, the review, PR and merge; the report says the gate and the review did not run. Anything else left (only what a person must do, or what the user deferred) → list it in the reply.',
]

function finish_lines(quote: string, depth: ReadonlyArray<string>): ReadonlyArray<string> {
	const [head = '', ...rest] = depth

	return [
		`- This is the finish — the user: "${words_of(quote)}". Run it as \`.claude/agents/producer.md\` states (the finish). ${head}`,
		...rest,
	]
}

function finish_unverified(quote: string): ReadonlyArray<string> {
	return finish_lines(quote, UNVERIFIED_LINES)
}

function finish_carry(quote: string): ReadonlyArray<string> {
	return finish_lines(quote, CARRY_LINES)
}

const FINISH_RULE: QuoteRule = {
	accepts: is_finish,
	refusal: FINISH_REFUSAL,
	lines: finish_unverified,
}
const CARRY_RULE: QuoteRule = { ...FINISH_RULE, lines: finish_carry }

const QUOTES: ReadonlyMap<string, QuoteRule> = new Map([
	[QUOTE_FLAG, { accepts: unasked_filing.is_tests_now, refusal: REFUSAL, lines: tests_now }],
	[FINISH_FLAG, FINISH_RULE],
])

// The rule a flag takes, with `--carry` after the finish quote alone; undefined for anything else.
function rule_of(flag: string, depth: ReadonlyArray<string>): QuoteRule | undefined {
	if (depth.length === 0) return QUOTES.get(flag)
	const is_carry = depth.length === 1 && depth[0] === CARRY_FLAG

	return flag === FINISH_FLAG && is_carry ? CARRY_RULE : undefined
}

// Nothing after the name — no quote — or one flag with its one value (the finish quote may add
// `--carry`); undefined for anything else.
function quoted_of(rest: ReadonlyArray<string>): Pick<BriefRequest, 'quote'> | undefined {
	if (rest.length === 0) return { quote: undefined }
	const [flag = '', words, ...depth] = rest
	const rule = rule_of(flag, depth)

	if (rule === undefined || words === undefined) return undefined

	return { quote: { words, rule } }
}

function request_of(argv: ReadonlyArray<string>): BriefRequest | undefined {
	const [name = '', ...rest] = argv
	const quoted = quoted_of(rest)
	if (quoted === undefined || !git_checkpoint.is_name(name)) return undefined

	return { name, ...quoted }
}

// The refusal for a quote that does not say what its flag needs; none where it does.
function refusal_of(quote: Quoted | undefined): string | undefined {
	if (quote === undefined || quote.rule.accepts(quote.words)) return undefined

	return quote.rule.refusal
}

function quote_lines(quote: Quoted | undefined): ReadonlyArray<string> {
	return quote === undefined ? DEFERRED : quote.rule.lines(quote.words)
}

function brief(request: BriefRequest): string {
	const { name } = request

	return [
		'Producer brief — standing part. Append the goal and the investigation conclusion.',
		`branch: wip/${name}`,
		'- Build on this branch only. The main line picks the branches so the last deliverable lands on main soonest; another branch is never yours to open.',
		`- Start, checkpoint (\`pnpm josh git:checkpoint ${name} "<what>"\`) and reply as \`.claude/agents/producer.md\` states ("Checkpoint your own work branch", "Reply with").`,
		'- After each finished request: checkpoint, then report it; a report with uncommitted changes is refused (SubagentStop hook).',
		'- Delete a file with `pnpm josh git:remove <path>` as `.claude/agents/producer.md` states ("Delete a file").',
		...quote_lines(request.quote),
		'- Never push, merge or open a pull request. A hook refuses a step → take the route its message names, else stop that step and report its exact text.',
	].join('\n')
}

function failed(message: string, exit_code: number): number {
	console.error(message)

	return exit_code
}

function run(argv: ReadonlyArray<string>): number {
	const request = request_of(argv)
	if (request === undefined) return failed(USAGE, USAGE_ERROR_EXIT_CODE)
	const refusal = refusal_of(request.quote)
	if (refusal !== undefined) return failed(refusal, FAILURE_EXIT_CODE)

	console.info(brief(request))

	return SUCCESS_EXIT_CODE
}

const producer_brief = { run }

export { producer_brief }
