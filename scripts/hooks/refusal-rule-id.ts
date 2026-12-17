// The rule id each refusal text came from, noted where the id is known (`delivered_rules.delivery`)
// and read where only the text is left (`pretool-guard.ts` → `record_refusal`, `hook-demoted.ts`),
// so a hook-ledger line is named by the rule's id rather than re-parsed from its prose
// (joshuafolkken/kit#9893). One hook call is one process, so the map lives no longer than the call.
//
// **A leaf: it imports nothing**, so any rule or hook module can note or read it without a cycle.

const ids = new Map<string, string>()

function note(reason: string, id: string): void {
	ids.set(reason, id)
}

// `undefined` for a text no rule noted: a guard with no catalog row, or a reason rewritten after it was noted.
function of(reason: string): string | undefined {
	return ids.get(reason)
}

// For suites, whose worker process outlives one call.
function clear(): void {
	ids.clear()
}

const refusal_rule_id = { clear, note, of }

export { refusal_rule_id }
