import type { Withdrawer } from './lane-withdraw-prose'
import { lane_yield } from './lane-yield'

// How each withdrawer is named on the event stream and in the stash note, and what `lane:withdraw`'s
// report says of it (`lane-withdraw.ts`); the issue comment's sentences are `lane-withdraw-prose.ts`'s.
// Kept apart from the withdrawal itself so a reader of the event stream — the live board, `run:add` —
// matches the names without loading what a withdrawal runs.

// What the report says of an open issue's place in the run once its lane is withdrawn.
const STAYS_OPEN = 'The Issue stays open: this run does not offer it again, the next run does.'

const TEXT = {
	person: {
		name: 'a person',
		cause: 'a person withdrew it with `lane:withdraw`',
		stays: STAYS_OPEN,
	},
	supervisor: {
		name: 'the run:wake supervisor',
		cause: 'the `run:wake` supervisor withdrew it after its issue was closed',
		stays: STAYS_OPEN,
	},
	merge: {
		name: 'the run:merge driver',
		cause: '`run:merge` withdrew it after its issue was closed without a merge',
		stays: STAYS_OPEN,
	},
	yield: lane_yield.YIELD_TEXT,
} as const satisfies Record<Withdrawer, Record<string, string>>

// How every withdrawer is named in the `withdraw` event — the board reads the reason after it.
const NAMES: ReadonlyArray<string> = Object.values(TEXT).map((text) => text.name)

// What a person's withdrawal event carries after its issue; the supervisor's and the merge driver's
// closes of a closed issue name themselves instead (joshuafolkken/kit#8619).
const PERSON_MARK = ` withdrawn by ${TEXT.person.name}:`

const lane_withdrawer_text = { NAMES, PERSON_MARK, TEXT }

export { lane_withdrawer_text }
