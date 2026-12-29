// joshuafolkken/kit#9191: a span of a live `run:board` frame a click acts on — a demo footer item, a
// section head's mark and title, a link — led by the action it takes between private-use characters no
// terminal draws, and closed after its text. The marks count as no columns (`run-board-fit.ts`), are read
// off the final fitted frame (`run-board-hit.ts`) and are taken out before the frame is written
// (`run-board-spot.ts`). `run-board-spot.ts` and `run-board-row-key.ts` hold E000–E008.

const OPEN = '\u{E009}'
const SPLIT = '\u{E00A}'
const CLOSE = '\u{E00B}'
// Leads the action of a section head's span, so a wheel or a click finds the section it stands in by
// its heads alone, never by a demo footer key of the same letter (`run-board-scroll.ts`).
const HEAD = '\u{E00C}'
const MARK = new RegExp(`${OPEN}[^${SPLIT}]*${SPLIT}|${CLOSE}`, 'gu')
// A line holding a mark: an open one alone counts, as a line cut inside a span holds no close.
const ANY_MARK = new RegExp(`[${OPEN}${CLOSE}]`, 'u')
// A text split at its marks, each mark kept as a part of its own.
const AT_MARKS = new RegExp(`(${MARK.source})`, 'u')

function is_mark(part: string): boolean {
	return part.startsWith(OPEN) || part === CLOSE
}

// `text` in its marks and the runs between them, in order.
function split_marks(text: string): Array<string> {
	return ANY_MARK.test(text) ? text.split(AT_MARKS) : [text]
}

// `text` a click acts on with `action`: a key a person could type, or a URL to open.
function marked(action: string, text: string): string {
	return `${OPEN}${action}${SPLIT}${text}${CLOSE}`
}

// `text` a section head's mark and title, a click on it typing `key` as `marked` does.
function headed(key: string, text: string): string {
	return marked(`${HEAD}${key}`, text)
}

function unmarked(line: string): string {
	return ANY_MARK.test(line) ? line.replaceAll(MARK, '') : line
}

const run_board_hit_mark = {
	HEAD,
	MARK,
	OPEN,
	SPLIT,
	headed,
	is_mark,
	marked,
	split_marks,
	unmarked,
}

export { run_board_hit_mark }
