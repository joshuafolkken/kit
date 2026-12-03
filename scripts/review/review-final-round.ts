import { git_common_directory } from '#scripts/git/git-common-directory'
import { stamp_file } from '#scripts/josh/stamp-file'
import { review_attest } from './review-attest'
import { review_checkout, type ReviewCheckout } from './review-checkout'
import { review_round } from './review-round'
import { review_stamps } from './review-stamps'

// The final round of an issue's review, kept across resumes (joshuafolkken/kit#9267): `owed` once a
// recorded round 1 has to be followed by a whole-change round 2, `spent` once any round 2 is attested
// and recorded. It outlives the process and the brief, because a brief minted between the rounds
// clears the staleness that made the final round due.

const PREFIX = 'josh-review-final-round-'
const FINAL_ROUND = '2'
const STATE = { OWED: 'owed', SPENT: 'spent' } as const

type FinalRoundState = (typeof STATE)[keyof typeof STATE]

// Keyed like the park record, so a lane and its main checkout read one marker. `directory` is the
// caller's, so a test never writes the live one.
function marker_path(issue: number, directory: string): string | undefined {
	const repository = git_common_directory.repository(directory)

	return repository === undefined
		? undefined
		: stamp_file.stamp_path(`${PREFIX}${String(issue)}-`, repository)
}

function read(issue: number, directory: string = process.cwd()): FinalRoundState | undefined {
	const target = marker_path(issue, directory)
	const text = target === undefined ? undefined : stamp_file.read_stamp_text(target)

	return Object.values(STATE).find((state) => state === text)
}

function is_owed(issue: number, directory: string = process.cwd()): boolean {
	return read(issue, directory) === STATE.OWED
}

// `false` where there is no repository to key the marker on, so nothing was kept.
function mark(issue: number, state: FinalRoundState, directory: string = process.cwd()): boolean {
	const target = marker_path(issue, directory)

	if (target === undefined) return false
	stamp_file.replace_text_stamp(target, state)

	return true
}

function clear(issue: number, directory: string = process.cwd()): void {
	const target = marker_path(issue, directory)

	if (target !== undefined) stamp_file.remove_stamp(target)
}

// The owner's grant of one more final round. An owed round was not read yet, so it stays owed.
function grant(issue: number, directory: string = process.cwd()): void {
	if (read(issue, directory) === STATE.SPENT) clear(issue, directory)
}

// A round-2 brief replaced the attested round-1 one on this branch, and its review did not finish.
function is_open_on({ root, branch }: ReviewCheckout): boolean {
	const is_final = review_round.current(root) === FINAL_ROUND

	if (!is_final || review_attest.is_attested_on({ branch }, root)) return false

	const pointer = review_attest.read_pointer(root)
	const expected = pointer && review_attest.read_expectation(pointer.nonce)

	return expected?.branch === branch
}

async function is_open_here(): Promise<boolean> {
	return is_open_on(await review_checkout.read_checkout())
}

// Whether the recorded round is this checkout's own: attested on its branch, or followed there by a
// round-2 brief. The ledger is keyed by the issue alone, so a record from another lane is not.
// **Which files moved since is not asked**: the round this answers for reads the whole change.
async function stands_here(): Promise<boolean> {
	const reviewed = review_stamps.reviewed_stamp.read()

	if (reviewed === undefined) return false

	const checkout = await review_checkout.read_checkout()

	return (
		review_attest.is_vouched_on(checkout, reviewed.taken_at, checkout.root) || is_open_on(checkout)
	)
}

const review_final_round = {
	STATE,
	clear,
	grant,
	is_open_here,
	is_owed,
	mark,
	read,
	stands_here,
}

export type { FinalRoundState }
export { review_final_round }
