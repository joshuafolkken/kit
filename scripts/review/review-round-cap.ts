// The review round cap's single source, kept a leaf so the command catalog reads it without loading
// the review modules: round 1 reads the change, every later round up to the cap is a verification pass
// over the fix delta, and a fix after the last round is the owner's call.
const ROUNDS = ['1', '2', '3', '4', '5'] as const
type Round = (typeof ROUNDS)[number]
const REVIEW_ROUND_CAP = ROUNDS.length
const ROUND_CHOICES = ROUNDS.join('|')
// The verification rounds, `2..<cap>`, as a label and a flag range.
const VERIFICATION_ROUNDS = `2..${String(REVIEW_ROUND_CAP)}`

const review_round_cap = { REVIEW_ROUND_CAP, ROUND_CHOICES, ROUNDS, VERIFICATION_ROUNDS }

export type { Round }
export { review_round_cap }
