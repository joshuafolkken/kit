import { run_board_arrows } from './run-board-arrows'
import type { SectionKey } from './run-board-fit'
import { run_board_fit_scroll, type ScrollHolder, type ScrollState } from './run-board-fit-scroll'
import { run_board_fold } from './run-board-fold'
import type { Cell, HitMap } from './run-board-hit'

// What scrolls a live `run:board`'s sections (`run-board-fit-scroll.ts` draws them): ↑ and ↓ move the
// section the arrows scroll by one row, and a wheel or a click over a section makes it that section —
// the one whose heading stands on or above the cell (`run-board-mouse.ts`). A fold or an unfold puts its
// section back at the top. The scroll is kept while the board is open, never saved.

const { ARROW, JUMP, arrows_read } = run_board_arrows
const { SECTIONS, section_of } = run_board_fold
// A jump steps past either end: `stepped` stops it at the top, the frame at the bottom.
const STEPS: ReadonlyMap<string, number> = new Map([
	[ARROW.up, -1],
	[ARROW.down, 1],
	[JUMP.top, -Number.MAX_SAFE_INTEGER],
	[JUMP.bottom, Number.MAX_SAFE_INTEGER],
])
const ARROW_KEYS = new RegExp(
	`[${[...Object.values(ARROW), ...Object.values(JUMP)].join('')}]`,
	'gu',
)

// The scroll with the arrows' section moved `step` rows, never above its top nor past the jump's
// bottom, so jumps in one chunk never stack; the frame clamps it to its cut rows
// (`run-board-fit-scroll.ts`).
function stepped(state: ScrollState, step: number): ScrollState {
	const section = state.active ?? state.target

	if (section === undefined) return state
	const sum = (state.offsets[section] ?? 0) + step
	const offset = Math.min(Math.max(0, sum), Number.MAX_SAFE_INTEGER)

	return { ...state, offsets: { ...state.offsets, [section]: offset } }
}

function steps_in(keys: string): Array<number> {
	return Array.from(keys.matchAll(ARROW_KEYS), ([key]) => STEPS.get(key) ?? 0)
}

// A chunk's ↑ and ↓ scrolled, the board redrawn where any was, and the keys left for the folds: every
// arrow taken out. A board that scrolls none hands the chunk on as it came.
function scrolled(holder: ScrollHolder | undefined, chunk: string): string {
	if (holder === undefined) return chunk
	const keys = arrows_read(chunk)
	const steps = steps_in(keys)

	for (const step of steps) holder.current = stepped(holder.current, step)
	if (steps.length > 0) holder.redraw?.()

	return keys.replaceAll(ARROW_KEYS, '')
}

// The active section, released once it is folded: the arrows then move the target.
function still_active(
	active: SectionKey | undefined,
	before: ReadonlySet<SectionKey>,
	after: ReadonlySet<SectionKey>,
): SectionKey | undefined {
	if (active === undefined) return undefined

	return after.has(active) && !before.has(active) ? undefined : active
}

// The sections a fold flipped put back at the top, and a folded active section released.
function refolded(
	holder: ScrollHolder | undefined,
	before: ReadonlySet<SectionKey>,
	after: ReadonlySet<SectionKey>,
): void {
	if (holder === undefined) return
	const { active, offsets } = holder.current
	const kept = SECTIONS.filter(
		(key) => offsets[key] !== undefined && before.has(key) === after.has(key),
	)

	holder.current = {
		...holder.current,
		active: still_active(active, before, after),
		offsets: Object.fromEntries(kept.map((key) => [key, offsets[key]])),
	}
}

// The section whose heading stands on `row` or the nearest above it; none above every heading or in a
// section that never scrolls (`run-board-fit-scroll.ts` → `scrolls`).
function section_at(map: HitMap, row: number): SectionKey | undefined {
	const heads = map.hits.filter((hit) => hit.row <= row && hit.is_head === true)
	const [nearest] = heads.toSorted((left, right) => right.row - left.row)
	const section = nearest === undefined ? undefined : section_of(nearest.action)

	return section !== undefined && run_board_fit_scroll.scrolls(section) ? section : undefined
}

// The section under `cell` made the one the arrows scroll, its heading redrawn marked.
function pointed(holder: ScrollHolder, map: HitMap, cell: Cell): void {
	const active = section_at(map, cell.row)

	if (active === undefined || active === holder.current.active) return
	holder.current = { ...holder.current, active }
	holder.redraw?.()
}

const run_board_scroll = { pointed, refolded, scrolled, section_at }

export { run_board_scroll }
