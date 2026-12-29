// The control characters the board writes and reads, spelled once (joshuafolkken/kit#10090).
const ESC = '\u{1B}'
const BEL = '\u{7}'
const NUL = '\u{0}'
const CSI = `${ESC}[`

const run_board_control_characters = { ESC, BEL, NUL, CSI }

export { run_board_control_characters }
