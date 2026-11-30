// The causes a held reason's tag names (`backlog-wait-cause.ts` classifies them), apart from the
// classifier so a reader that only spells or reads a tag — `run:board`'s seat lines, drawn in a browser
// too (joshuafolkken/kit#9182) — imports no more than the words.

type WaitCause = 'chain' | 'gate' | 'publication' | 'lane'

type WaitCauses = Readonly<Record<WaitCause, ReadonlyArray<number>>> & {
	not_before_ms?: number
}

const CAUSES: ReadonlyArray<WaitCause> = ['chain', 'gate', 'publication', 'lane']
const TAG_SEPARATOR = '+'

// The present causes joined by `+` in `CAUSES` order (`chain`, `gate+lane`, …) — the held reason's last
// part — or `undefined` when none applies.
function tag_of(causes: WaitCauses): string | undefined {
	const present = CAUSES.filter((cause) => causes[cause].length > 0)

	return present.length > 0 ? present.join(TAG_SEPARATOR) : undefined
}

// The causes a tag names, or `undefined` when one of its parts is no cause.
function causes_of_tag(tag: string): ReadonlyArray<WaitCause> | undefined {
	const parts = tag.split(TAG_SEPARATOR)
	const causes = CAUSES.filter((cause) => parts.includes(cause))

	return causes.length === parts.length ? causes : undefined
}

const backlog_wait_tag = { CAUSES, causes_of_tag, tag_of }

export type { WaitCause, WaitCauses }
export { backlog_wait_tag }
