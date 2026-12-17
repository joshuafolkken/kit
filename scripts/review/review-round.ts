import { stamp_file } from '#scripts/josh/stamp-file'
import { review_attest } from './review-attest'

// The review round cap's single source: round 1 reads the change, every later round up to the cap is a
// verification pass over the fix delta, and a fix after the last round is the owner's call.
const ROUNDS = ['1', '2', '3'] as const
type Round = (typeof ROUNDS)[number]
const REVIEW_ROUND_CAP = ROUNDS.length
const ROUND_CHOICES = ROUNDS.join('|')
const FULL_CHANGE_FLAG = '--full-change'
const FINAL_LINE = 'Review round: 2 — final, whole change, read only.'
const SECOND_ROUND = 2
const ROUND_ARGUMENT_COUNT = 2
const ROUND_PREFIX = 'josh-review-round-'

function round_of(text: string | undefined): Round | undefined {
	return ROUNDS.find((round) => round === text)
}

function numbered_round(argv: ReadonlyArray<string>): number | undefined {
	if (argv.length !== ROUND_ARGUMENT_COUNT || argv[0] !== '--round') return undefined

	return round_of(argv[1]) === undefined ? undefined : Number(argv[1])
}

function is_last(round: number): boolean {
	return round >= REVIEW_ROUND_CAP
}

function parse_round(argv: ReadonlyArray<string>): number | undefined {
	if (argv.length === 0) return 1
	if (argv.length === 1) return argv[0] === FULL_CHANGE_FLAG ? SECOND_ROUND : undefined

	return numbered_round(argv)
}

// The whole-change round a ship reads is round 2, so a brief names round 1 or 2, never the cap's.
type BriefRound = Exclude<Round, '3'>

function from_brief(brief: string, fallback: BriefRound = '1'): BriefRound {
	return brief.split('\n').includes(FINAL_LINE) ? '2' : fallback
}

function record(round: number, root?: string): void {
	const pointer = review_attest.read_pointer(root)

	if (pointer === undefined) return
	stamp_file.write_text_stamp(stamp_file.stamp_path(ROUND_PREFIX, pointer.nonce), String(round))
}

function current(root?: string): Round {
	const pointer = review_attest.read_pointer(root)
	const text =
		pointer === undefined
			? undefined
			: stamp_file.read_stamp_text(stamp_file.stamp_path(ROUND_PREFIX, pointer.nonce))

	return round_of(text) ?? '1'
}

// The one refusal for a round that disagrees with the brief's: the brief is the round's only source
// (joshuafolkken/kit#6372), so the way out is another brief, never another argument.
function mismatch_note(round: Round): string {
	return `the last review here is round ${round}: the round is read from the last code brief, not from this command's arguments — for round ${String(SECOND_ROUND)}, compose the code brief with \`pnpm josh review:brief ${FULL_CHANGE_FLAG}\` (or \`--round ${String(SECOND_ROUND)}\`), for a later round up to ${String(REVIEW_ROUND_CAP)} with \`--round <n>\`, then attest and review that tree`
}

const review_round = {
	current,
	is_last,
	mismatch_note,
	from_brief,
	record,
	parse_round,
	FINAL_LINE,
	FULL_CHANGE_FLAG,
	REVIEW_ROUND_CAP,
	ROUND_CHOICES,
	SECOND_ROUND,
}

export type { Round }
export { review_round }
