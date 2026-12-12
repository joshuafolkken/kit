import { styleText } from 'node:util'
import { run_board_render_title } from './render/run-board-render-title'
import { run_board_labels } from './run-board-labels'

// The line a `run:board` frame says a failure on: a failed read in its header (`run-board-header.ts`),
// a failed redraw over the last frame (`run-board-live.ts`). It stands apart from the header so the
// live loop — which runs in a browser too (joshuafolkken/kit#9182) — says a failure without the
// header's reads.

const { HEADER_ICONS, minute_of } = run_board_labels
const { title_of } = run_board_render_title
const REASON_LIMIT = 40

// A read is said only when it failed — the board otherwise keeps quiet about a routine read — and why,
// where that is known, cut so it never pushes the line past its pane.
function warning_of(word: string, failed: number | undefined, reason?: string): string | undefined {
	if (failed === undefined) return undefined
	const why = reason === undefined || reason === '' ? '' : ` ${title_of(reason, REASON_LIMIT)}`

	return styleText('yellow', `${HEADER_ICONS.warning} ${word} ${minute_of(failed)}${why}`)
}

const run_board_warning = { warning_of }

export { run_board_warning }
