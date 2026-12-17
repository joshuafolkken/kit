// **The no-filing declaration's phrase** (joshuafolkken/kit#9076), shared by the hook that records the
// declaration (`no-filing-declaration.ts`) and the filing guard a newer declaration revokes a standing
// finish-and-file instruction for (`unasked-filing.ts`). A leaf, because the recording hook imports
// the guard.
//
// The documents show the phrase with the particle `wa`; the same phrase with `de-wa` declares too — on
// 2026-11-28 it recorded nothing and the producer was refused. No other spelling is read. The plain
// "do not file" ending declares too (joshuafolkken/kit#9382), but only as a closed statement: followed
// by the end, a space or a stop, never by a word that turns it into a question or a plan.
const DECLARED = /このセッション(?:は|では)起票(?:せずに|しない(?=$|[\s。、，．,.!！]))/mu

// The words with the declaring phrase removed — the words unchanged when they declare nothing.
function without_declared(words: string): string {
	return words.replace(DECLARED, ' ')
}

// The person's own words (quotes removed by the caller) declare no-filing work.
function is_declared(words: string): boolean {
	return DECLARED.test(words)
}

const no_filing_declared = { is_declared, without_declared }

export { no_filing_declared }
