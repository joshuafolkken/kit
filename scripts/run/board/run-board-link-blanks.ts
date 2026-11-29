import { run_board_escape } from './run-board-escape'

// joshuafolkken/kit#9189: drawing a link's emoji as blanks leaves them inside the link, where the
// terminal underlines them; the blanks drawing added at a link's edge go outside its escapes.
function trailing(text: string): number {
	return text.length - text.trimEnd().length
}

function leading(text: string): number {
	return text.length - text.trimStart().length
}

function is_link_part(part: string | undefined, is_open: boolean): boolean {
	if (part === undefined || !run_board_escape.is_link(part)) return false

	return run_board_escape.is_link_open(part) === is_open
}

// The blanks drawing added at the end of the text at `index` when a link closes there.
function trail_of(sources: Array<string>, text: string, index: number): number {
	if (!is_link_part(sources[index + 1], false)) return 0

	return Math.max(0, trailing(text) - trailing(sources[index] ?? ''))
}

// The blanks drawing added at the start of `body` when a link opens there.
function lead_of(sources: Array<string>, body: string, index: number): number {
	if (!is_link_part(sources[index - 1], true)) return 0

	return Math.min(body.length, Math.max(0, leading(body) - leading(sources[index] ?? '')))
}

// Add `count` blanks to the escape at `index` through `join`; nothing where there are none to add.
function pad(
	parts: Array<string>,
	index: number,
	count: number,
	join: (blanks: string, part: string) => string,
): void {
	const part = parts[index]

	if (part !== undefined && count > 0) parts[index] = join(' '.repeat(count), part)
}

// Move the blanks added at the edges of the text at `index` past the link escape beside it.
function settle(sources: Array<string>, drawn: Array<string>, index: number): void {
	const text = drawn[index] ?? ''
	const trail = trail_of(sources, text, index)
	const body = text.slice(0, text.length - trail)
	const lead = lead_of(sources, body, index)

	drawn[index] = body.slice(lead)
	pad(drawn, index + 1, trail, (blanks, part) => part + blanks)
	pad(drawn, index - 1, lead, (blanks, part) => blanks + part)
}

// `sources` are a frame's parts, `drawn` the same parts after drawing; returns `drawn` settled.
function settled(sources: Array<string>, drawn: Array<string>): Array<string> {
	const result = [...drawn]

	for (const [index, source] of sources.entries()) {
		if (!run_board_escape.is_escape(source)) settle(sources, result, index)
	}

	return result
}

const run_board_link_blanks = { settled }

export { run_board_link_blanks }
