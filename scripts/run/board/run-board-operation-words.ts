// The newest thing a session did as the board writes it, from an operation already read and masked
// (`run-board-operation.ts` reads it off the log and hides the home path and any token there), so a
// board drawn where it is watched (joshuafolkken/kit#9182) draws it without the log reader.

interface Operation {
	// The tool's name: `Bash`, `Edit`, `Read`, …
	kind: string
	// The head of the command, or the file's path; `undefined` for a tool pointed at neither.
	target: string | undefined
	at_ms: number
}

// The operation as the board writes it: `Bash pnpm josh test:related`, or the tool alone.
function words_of(operation: Operation): string {
	return operation.target === undefined ? operation.kind : `${operation.kind} ${operation.target}`
}

const run_board_operation_words = { words_of }

export { run_board_operation_words }
export type { Operation }
