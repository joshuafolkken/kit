// joshuafolkken/kit#9377: the theme's memo of drawn lines, holding at most `limit`. A read or a write
// makes a line the newest, and a write past the limit drops the line read or written longest ago — the
// least-recently-used rule `@cacheable/memory`'s `lruSize` kept, with none of that package: a served
// board's browser bundle carried it and the five packages it brings. No expiry and no copy, as the
// memo was configured (no `ttl`, `useClone: false`).

interface LineMemo {
	get: (line: string) => string | undefined
	set: (line: string, drawn: string) => void
	clear: () => void
	size: () => number
}

// `lines` with `line` moved to the newest place; a `Map` iterates in insertion order.
function refreshed(lines: Map<string, string>, line: string, drawn: string): void {
	lines.delete(line)
	lines.set(line, drawn)
}

function line_memo(limit: number): LineMemo {
	const lines = new Map<string, string>()

	return {
		get(line: string): string | undefined {
			const drawn = lines.get(line)

			if (drawn !== undefined) refreshed(lines, line, drawn)

			return drawn
		},
		set(line: string, drawn: string): void {
			refreshed(lines, line, drawn)
			const [oldest] = lines.keys()

			if (oldest !== undefined && lines.size > limit) lines.delete(oldest)
		},
		clear(): void {
			lines.clear()
		},
		size(): number {
			return lines.size
		},
	}
}

const run_board_line_memo = { line_memo }

export type { LineMemo }
export { run_board_line_memo }
