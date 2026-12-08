import { readFileSync } from 'node:fs'

// The first lines of a file that fit in a byte budget, beside how many lines it holds — the `limit` a
// hook gives a whole `Read` it narrows instead of refusing (joshuafolkken/kit#9535).

interface ReadWindow {
	// The lines the narrowed `Read` returns, from the first; at least one, so a file of one long line
	// still reads.
	limit: number
	total: number
}

const NEWLINE = '\n'

function line_count(text: string): number {
	const breaks = text.split(NEWLINE).length - 1

	return text === '' || text.endsWith(NEWLINE) ? breaks : breaks + 1
}

// **A file that cannot be read, or whose every line the limit would cover, has no window**, so the call
// goes on as typed: a limit leaving nothing out names no `offset` to read on from.
function window_of(path: string, budget_bytes: number): ReadWindow | undefined {
	try {
		const bytes = readFileSync(path)
		const total = line_count(bytes.toString('utf8'))
		const whole_lines = bytes.subarray(0, budget_bytes).toString('utf8').split(NEWLINE).length - 1
		const limit = Math.max(1, whole_lines)

		return limit < total ? { limit, total } : undefined
	} catch {
		return undefined
	}
}

function limited_input(
	input: Record<string, unknown>,
	window: ReadWindow,
): Record<string, unknown> {
	return { ...input, limit: window.limit }
}

// What the narrowed `Read` left out, and the `offset` that reads on from it.
function rest_text(window: ReadWindow): string {
	const rest = window.total - window.limit

	return `lines 1–${String(window.limit)} of ${String(window.total)}; ${String(rest)} more from \`offset: ${String(window.limit + 1)}\``
}

const read_window = { limited_input, rest_text, window_of }

export type { ReadWindow }
export { read_window }
