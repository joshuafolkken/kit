// The icons josh prints in front of a result line.
//
// They were one character each, declared beside whichever command printed them — the verification
// gate, the health check, the propagation run — and that was harmless while nothing ever *read*
// them. `time-reported-failure.ts` now does: a josh check that ran inside a pipeline exits with the
// pipe's status rather than its own, so the only evidence left that it failed is the line it printed.
// A detector matching a character the emitter is free to change on its own is a detector that goes
// quiet without failing, so the character is declared once here and both ends import it.
//
// **`josh propagate`'s `✓` is still its own.** It opens its success line with `✓` where the gate and
// the health check use `✔`, and unifying those would change what a command prints in order to tidy a
// constant — a decision about output, not about single-sourcing.
//
// **The success icon is read too.** `josh-verdict.ts` reads the gate's
// `✔ verification gate passed` line to tell a green gate from the third-party warning bodies it
// forwards, so the pass icon is under the same rule as the failure icon: declared
// once, imported by the printer and the reader alike.
//
// **The warning icon is read as well.** It opens the gate's `not verified` verdict — a gate that ran no
// check — which `josh-verdict.ts` reads back, so it is declared here for the reason the other two are.

//
// **The hold icon is read as well.** `josh issue:file` opens each line that refuses or holds a filing
// with it, and `turn-filings.ts` reads it back so a piped filing that filed nothing is not counted as
// filed.

const FAIL_ICON = '✗'
const PASS_ICON = '✔'
const WARN_ICON = '⚠'
const HOLD_ICON = '✖'

const status_icons = { FAIL_ICON, PASS_ICON, WARN_ICON, HOLD_ICON }

export { status_icons }
