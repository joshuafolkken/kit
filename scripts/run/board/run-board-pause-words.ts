// The words a paused row says where no stop was recorded for it (`run-board-pause.ts`), apart from the
// reads that find a stop so a draw that only compares the words — `run-board-render-title.ts`, in a
// browser too (joshuafolkken/kit#9182) — imports no more than them.

const FALLBACK = 'person: read the issue and decide (no stop recorded)'

const run_board_pause_words = { FALLBACK }

export { run_board_pause_words }
