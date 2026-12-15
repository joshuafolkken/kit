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
// producer runs the finish (`prompts/collaboration-workflow/no-filing.md` → "finish").
const FINISH_FLAG = '--finish-quote'
// Several producers on one branch at once: the files this one owns and what the others own, given
// together (`prompts/collaboration-workflow/no-filing.md` → "handoff").
const OWNS_FLAG = '--owns'
const OTHERS_FLAG = '--others'
const FLAG_AND_VALUE = 2
const USAGE = `usage: pnpm josh producer:brief <name> [${QUOTE_FLAG} "<the user's words>" | ${FINISH_FLAG} "<the user's words>"] [${OWNS_FLAG} "<files>" ${OTHERS_FLAG} "<files>"]`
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
	'- Do not run the tests, the scoped checks (`lint:related`, `test:related`, `check:related`), `pnpm josh gate` or the pre-commit review: they wait for the finish. Build the change and check it by running it.',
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

interface Ownership {
	owns: string
	others: string
}

interface BriefRequest {
	name: string
	quote: Quoted | undefined
	ownership: Ownership | undefined
}

type Flags = ReadonlyMap<string, string>
type FlagPair = readonly [string, string]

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

// The finish always carries its verdict to the run (`.claude/agents/producer.md` → the finish): a
// depth picked by measuring before the finish missed the tests the finish adds (#9296).
const CARRY_LINES: ReadonlyArray<string> = [
	"Depth: finish (carry) — `main` merged, dependencies installed, refactor, spell-check words and docs regeneration, then report; this round: `pnpm josh wip:finish <name> [--after-go] [--round 2]` only — no separate `lint:related`, `test:related` or `gate` run; `--after-go` only once your brief says the owner has looked or needs no confirmation (「確認不要」); the main line sends you each later finish step by SendMessage, the review's findings (and the interaction review's, where the change touches the run tooling) included — after a fix, round 2 (`wip:finish <name> --no-confirm --round 2`) goes on at once and the fix is reported after —, so end your turn with each report — the next step resumes you; end with `pnpm josh wip:verdict --record <name> --rounds <1|2>`.",
	'- A total grew and no line can go → checkpoint, run `pnpm josh metrics --accept --reason "<why>"` and checkpoint the record, before `wip:finish --after-go`, the review and `pnpm josh wip:verdict`; state the totals line and the reason in the finish report.',
	'- Leave the run only take-in, PR and merge. Anything else left (only what a person must do, or what the user deferred) → list it in the reply.',
]

function finish_carry(quote: string): ReadonlyArray<string> {
	const [head = '', ...rest] = CARRY_LINES

	return [
		`- This is the finish — the user: "${words_of(quote)}". Run it as \`.claude/agents/producer.md\` states (the finish). ${head}`,
		...rest,
	]
}

const QUOTES: ReadonlyMap<string, QuoteRule> = new Map([
	[QUOTE_FLAG, { accepts: unasked_filing.is_tests_now, refusal: REFUSAL, lines: tests_now }],
	[FINISH_FLAG, { accepts: is_finish, refusal: FINISH_REFUSAL, lines: finish_carry }],
])

const KNOWN_FLAGS: ReadonlySet<string> = new Set([...QUOTES.keys(), OWNS_FLAG, OTHERS_FLAG])

// The arguments after the name read as flag-value pairs.
function pairs_of(rest: ReadonlyArray<string>): ReadonlyArray<FlagPair> {
	return rest.flatMap((flag, index): Array<FlagPair> =>
		index % FLAG_AND_VALUE === 0 ? [[flag, rest[index + 1] ?? '']] : [],
	)
}

// Every flag known and given once, and at most one quote flag.
function is_each_once(pairs: ReadonlyArray<FlagPair>, flags: Flags): boolean {
	const quotes = [...QUOTES.keys()].filter((flag) => flags.has(flag))

	return (
		pairs.every(([flag]) => KNOWN_FLAGS.has(flag)) &&
		flags.size === pairs.length &&
		quotes.length <= 1
	)
}

// Neither ownership flag, or both with words.
function is_owned_pair(flags: Flags): boolean {
	const values = [flags.get(OWNS_FLAG), flags.get(OTHERS_FLAG)]

	return (
		values.every((value) => value === undefined) ||
		values.every((value) => value !== undefined && words_of(value) !== '')
	)
}

// The flags after the name; undefined for an odd count, an unknown or repeated flag, both quote
// flags, or an ownership flag without its partner.
function flags_of(rest: ReadonlyArray<string>): Flags | undefined {
	if (rest.length % FLAG_AND_VALUE !== 0) return undefined
	const pairs = pairs_of(rest)
	const flags: Flags = new Map(pairs)

	return is_each_once(pairs, flags) && is_owned_pair(flags) ? flags : undefined
}

function quote_of(flags: Flags): Quoted | undefined {
	const found = [...QUOTES].find(([flag]) => flags.has(flag))
	if (found === undefined) return undefined
	const [flag, rule] = found

	return { words: flags.get(flag) ?? '', rule }
}

function ownership_of(flags: Flags): Ownership | undefined {
	const owns = flags.get(OWNS_FLAG)
	const others = flags.get(OTHERS_FLAG)
	if (owns === undefined || others === undefined) return undefined

	return { owns: words_of(owns), others: words_of(others) }
}

function request_of(argv: ReadonlyArray<string>): BriefRequest | undefined {
	const [name = '', ...rest] = argv
	const flags = flags_of(rest)
	if (flags === undefined || !git_checkpoint.is_name(name)) return undefined

	return { name, quote: quote_of(flags), ownership: ownership_of(flags) }
}

// The refusal for a quote that does not say what its flag needs; none where it does.
function refusal_of(quote: Quoted | undefined): string | undefined {
	if (quote === undefined || quote.rule.accepts(quote.words)) return undefined

	return quote.rule.refusal
}

function quote_lines(quote: Quoted | undefined): ReadonlyArray<string> {
	return quote === undefined ? DEFERRED : quote.rule.lines(quote.words)
}

// What a brief for one of several producers on the branch carries (`no-filing.md` → "handoff").
function ownership_lines(name: string, ownership: Ownership | undefined): ReadonlyArray<string> {
	if (ownership === undefined) return []

	return [
		`- Other producers work wip/${name} at once (\`prompts/collaboration-workflow/no-filing.md\` → "handoff"). Files you own: ${ownership.owns}. Files the others own: ${ownership.others}.`,
		`- When wip/${name} moves, \`pnpm josh git:checkpoint ${name} "<what>"\` takes it in; never run \`git merge\` yourself.`,
		'- Before touching a shared file nobody owns, stop and report it.',
		'- The machine is shared: run only the checks you need.',
	]
}

function brief(request: BriefRequest): string {
	const { name } = request

	return [
		'Producer brief — standing part. Append the goal and the investigation conclusion.',
		`branch: wip/${name}`,
		'- Build on this branch only. The main line picks the branches so everything is released soonest; another branch is never yours to open, but merge one in when the main line names it.',
		`- Start, checkpoint (\`pnpm josh git:checkpoint ${name} "<what>"\`) and reply as \`.claude/agents/producer.md\` states ("Checkpoint your own work branch", "Reply with").`,
		'- After each finished request: checkpoint, then report it; a report with uncommitted changes is refused (SubagentStop hook).',
		'- Delete a file with `pnpm josh git:remove <path>` as `.claude/agents/producer.md` states ("Delete a file").',
		...ownership_lines(name, request.ownership),
		...quote_lines(request.quote),
		'- Never push, merge into `main` or open a pull request. A hook refuses a step → take the route its message names, else stop that step and report its exact text.',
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
