import { git_checkpoint } from '#scripts/git/git-checkpoint'
import { USAGE_ERROR_EXIT_CODE } from '#scripts/josh/josh-composite-arguments'
import { review_round } from '#scripts/review/review-round'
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
// The user's request words, repeatable: the brief numbers them Q1, Q2, … so the deliverable, its report
// and the hand-off brief's acceptance criteria are held to each (`no-filing.md` → "handoff").
const REQUEST_FLAG = '--request-quote'
const FLAG_AND_VALUE = 2
const USAGE = `usage: pnpm josh producer:brief <name> [${QUOTE_FLAG} "<the user's words>" | ${FINISH_FLAG} "<the user's words>"] [${OWNS_FLAG} "<files>" ${OTHERS_FLAG} "<files>"] [${REQUEST_FLAG} "<the user's words>"]…`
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
// The standing rules these lines point at; the producer reads `.claude/agents/producer.md` as its
// own definition, so the brief carries the action and the pointer, not the rule's prose.
const NO_FILING_FILE = 'prompts/collaboration-workflow/no-filing.md'
const PRODUCER_FILE = '.claude/agents/producer.md'
const DEFERRED: ReadonlyArray<string> = [
	`- Do not run the tests, the scoped checks (\`lint:related\`, \`test:related\`, \`check:related\`), \`pnpm josh gate\` or the pre-commit review: they wait for the finish (\`${NO_FILING_FILE}\` → "finish"). Build the change and check it by running it. A deferred test or golden red or unable to run → report it as a finish item; do not fix it now.`,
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
	requests: ReadonlyArray<string>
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

// The finish always carries its verdict to the run (#9296: a depth picked by measuring before the
// finish missed the tests the finish adds); its steps are the producer definition's "finish (carry)".
// The finish steps come back to this producer, since the gate and review stamps are kept per worktree.
function finish_carry(quote: string): ReadonlyArray<string> {
	return [
		`- This is the finish — the user: "${words_of(quote)}". Run the finish (carry) as \`${PRODUCER_FILE}\` states, through \`pnpm josh wip:verdict --record <name> --rounds <${review_round.ROUND_CHOICES}>\`; end your turn with each report — the main line sends you each later finish step by SendMessage, the review's findings included.`,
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

function is_request(pair: FlagPair): boolean {
	return pair[0] === REQUEST_FLAG
}

// The request quotes in their order; undefined when one is blank.
function requests_of(pairs: ReadonlyArray<FlagPair>): ReadonlyArray<string> | undefined {
	const words = pairs.filter((pair) => is_request(pair)).map(([, value]) => words_of(value))

	return words.includes('') ? undefined : words
}

// The flags but the repeatable request quote; undefined for an unknown or repeated flag, both quote
// flags, or an ownership flag without its partner.
function flags_of(pairs: ReadonlyArray<FlagPair>): Flags | undefined {
	const named = pairs.filter((pair) => !is_request(pair))
	const flags: Flags = new Map(named)

	return is_each_once(named, flags) && is_owned_pair(flags) ? flags : undefined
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

// The flags and the request quotes after a valid name; undefined for an odd count or a bad flag.
function parts_of(rest: ReadonlyArray<string>): Omit<BriefRequest, 'name'> | undefined {
	if (rest.length % FLAG_AND_VALUE !== 0) return undefined
	const pairs = pairs_of(rest)
	const flags = flags_of(pairs)
	const requests = requests_of(pairs)
	if (flags === undefined || requests === undefined) return undefined

	return { quote: quote_of(flags), ownership: ownership_of(flags), requests }
}

function request_of(argv: ReadonlyArray<string>): BriefRequest | undefined {
	const [name = '', ...rest] = argv
	const parts = parts_of(rest)
	if (parts === undefined || !git_checkpoint.is_name(name)) return undefined

	return { name, ...parts }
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
		`- Other producers work wip/${name} at once (\`${NO_FILING_FILE}\` → "handoff"). Files you own: ${ownership.owns}. Files the others own: ${ownership.others}.`,
		`- When wip/${name} moves, \`pnpm josh git:checkpoint ${name} "<what>"\` takes it in; never run \`git merge\` yourself.`,
		'- Before touching a shared file nobody owns, stop and report it.',
		'- The machine is shared: run only the checks you need.',
	]
}

// The user's request words, numbered: each is a criterion the deliverable is held to.
function request_lines(requests: ReadonlyArray<string>): ReadonlyArray<string> {
	if (requests.length === 0) return []

	return [
		"- The user's request words — the deliverable must satisfy each Qn; the report and the hand-off brief's acceptance criteria name each Qn and the part of it, if any, that is not met:",
		...requests.map((words, index) => `  - Q${String(index + 1)}「${words}」`),
	]
}

function brief(request: BriefRequest): string {
	const { name } = request

	return [
		'Producer brief — standing part. Append the goal and the investigation conclusion.',
		`branch: wip/${name}`,
		`- Dispatched with \`isolation: "worktree"\`: a producer in the main checkout returns without working (\`${PRODUCER_FILE}\`).`,
		...request_lines(request.requests),
		`- Build on this branch only; merge another in only when the main line names it (\`${NO_FILING_FILE}\` → "work-branches").`,
		`- After each finished request: checkpoint (\`pnpm josh git:checkpoint ${name} "<what>"\`), then report it, as \`${PRODUCER_FILE}\` states; delete a file with \`pnpm josh git:remove <path>\`.`,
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
