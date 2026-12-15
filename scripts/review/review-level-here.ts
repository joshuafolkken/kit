import { changed_paths } from '#scripts/git/changed-paths'
import { review_level, type ReviewLevel } from './review-level'
import { review_size } from './review-size'

// Level `low` is a "no review" verdict: no reviewer, no self-check, no interaction review — the gate
// and CI are the check. This is that level over this checkout's change, read as `review:brief` reads it.

const LOW_LINE = 'low: no review'

// The one level reading: `review:brief` and `is_low` both read it here.
async function level_of(paths: ReadonlyArray<string>, is_staged = false): Promise<ReviewLevel> {
	return review_level.level_for(paths, await review_size.read(paths, is_staged))
}

async function is_low(): Promise<boolean> {
	const level = await level_of(await changed_paths.read_changed_paths(false))

	return level === review_level.REDUCED_LEVEL
}

const review_level_here = { is_low, level_of, LOW_LINE }

export { review_level_here }
