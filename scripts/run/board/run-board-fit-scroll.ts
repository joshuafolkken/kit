import type { Cut } from './run-board-fit-cut'
import type { FrameParts, PlanLine, PlanSection, SectionKey } from './run-board-fit-types'

// A live `run:board`'s sections scrolled within the rows the frame keeps: once `run-board-fit.ts` has
// found how many rows give way, a section a person scrolled shifts its window over its rows in the order
// they give way. With `n` rows in that order, `g` of them cut and an offset `k` (0 to `g`), the rows cut
// are the first `g - k` and the last `k`, so the count cut, each `more N` and the frame's height stay as
// they were. The findings shift their notes the same way, the newest `k` cut for `k` older ones.
// Each frame clamps every offset to its section's cut rows and writes it back, with the section the
// arrows move (`target`): the one last wheeled or clicked (`active`), else the topmost with rows cut.

// The scroll a person asked for: the section last wheeled or clicked, the section the arrows moved on
// the last frame, and each section's offset.
interface ScrollState {
	active?: SectionKey | undefined
	target?: SectionKey | undefined
	offsets: Partial<Record<SectionKey, number>>
}

// Where a live board keeps its scroll for the keys and the frames to read, and the redraw a click that
// only moves `active` asks (`run-board-keys.ts` sets it).
interface ScrollHolder {
	current: ScrollState
	redraw?: (() => void) | undefined
}

// A section that scrolls: its key, its rows in the order they give way, how many of them are cut and
// the offset it is drawn at.
interface ScrollPart {
	key: SectionKey
	give: ReadonlyArray<PlanLine>
	cut: number
	offset: number
}

type Counted = Omit<ScrollPart, 'offset'>

// The sections drawn whole or not at all, never windowed (`counted_parts` counts none of them).
const FIXED: ReadonlySet<SectionKey> = new Set(['throughput', 'usage', 'agents', 'processes'])

// Whether `key`'s section scrolls: a fixed one is never the one the arrows move.
function scrolls(key: SectionKey): boolean {
	return !FIXED.has(key)
}

// The section's rows in the order they give way.
function give_of(section: PlanSection, place: ReadonlyMap<unknown, number>): Array<PlanLine> {
	return section.lines
		.filter((line) => place.has(line))
		.toSorted((left, right) => (place.get(left) ?? 0) - (place.get(right) ?? 0))
}

function plan_part(
	section: PlanSection,
	place: ReadonlyMap<unknown, number>,
	cut: Cut,
): Array<Counted> {
	if (section.key === undefined) return []
	const give = give_of(section, place)

	return [{ key: section.key, give, cut: give.filter((line) => cut.rows.has(line)).length }]
}

// Every section that scrolls, top to bottom: the plan's, the findings, then those below them.
function counted_parts(parts: FrameParts, order: ReadonlyArray<unknown>, cut: Cut): Array<Counted> {
	const place: ReadonlyMap<unknown, number> = new Map(order.map((item, index) => [item, index]))

	function of(sections: ReadonlyArray<PlanSection>): Array<Counted> {
		return sections.flatMap((section) => plan_part(section, place, cut))
	}

	const notes = parts.notes.is_folded === true ? 0 : cut.notes

	return [...of(parts.plan), { key: 'findings', give: [], cut: notes }, ...of(parts.below ?? [])]
}

// Each section with its offset clamped to its cut rows.
function clamped_parts(
	counted: ReadonlyArray<Counted>,
	offsets: ScrollState['offsets'],
): Array<ScrollPart> {
	return counted.map((part) => {
		const offset = Math.min(Math.max(offsets[part.key] ?? 0, 0), part.cut)

		return { ...part, offset }
	})
}

// A section's cut rows shifted by its offset: the first `cut - offset` and the last `offset`.
function window_cut(part: ScrollPart): Array<PlanLine> {
	const { give, cut, offset } = part

	return [...give.slice(0, cut - offset), ...give.slice(give.length - offset)]
}

// The cut rows with each scrolled section's shifted; as they were where none is.
function windowed(
	rows: ReadonlySet<PlanLine>,
	parts: ReadonlyArray<ScrollPart>,
): ReadonlySet<PlanLine> {
	const moved = parts.filter((part) => part.offset > 0)
	if (moved.length === 0) return rows
	const own = new Set(moved.flatMap((part) => part.give))
	const kept = [...rows].filter((line) => !own.has(line))

	return new Set([...kept, ...moved.flatMap((part) => window_cut(part))])
}

// The offsets drawn, a section at 0 left out.
function offsets_of(parts: ReadonlyArray<ScrollPart>): ScrollState['offsets'] {
	return Object.fromEntries(
		parts.filter((part) => part.offset > 0).map((part) => [part.key, part.offset]),
	)
}

// The section the arrows move: the active one, else the topmost with rows cut.
function target_of(
	parts: ReadonlyArray<ScrollPart>,
	active: SectionKey | undefined,
): SectionKey | undefined {
	return active ?? parts.find((part) => part.cut > 0)?.key
}

// `cut` with each section's rows shifted as `holder` asks, every offset clamped and written back with
// the arrows' target; `cut` as it is where nothing scrolls.
function shifted(
	parts: FrameParts,
	order: ReadonlyArray<unknown>,
	cut: Cut,
	holder: ScrollHolder | undefined,
): Cut {
	if (holder === undefined) return cut
	const { active, offsets } = holder.current
	const scrolled = clamped_parts(counted_parts(parts, order, cut), offsets)
	const shifts = offsets_of(scrolled)

	holder.current = { active, target: target_of(scrolled, active), offsets: shifts }

	return {
		...cut,
		rows: windowed(cut.rows, scrolled),
		notes_shift: shifts.findings ?? 0,
	}
}

function holder_of(): ScrollHolder {
	return { current: { offsets: {} } }
}

const run_board_fit_scroll = { holder_of, scrolls, shifted }

export { run_board_fit_scroll }
export type { ScrollHolder, ScrollState }
