// The words every handed-off child's prompt opens with, after its keyword line. A leaf: the lane
// guards search a process's command line for them, and importing `run-handoff-launch` there would
// close an import cycle (joshuafolkken/kit#9230).
const OPENING = 'Handed over by another session'

const run_handoff_opening = { OPENING }

export { run_handoff_opening }
