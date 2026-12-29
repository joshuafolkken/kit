import { cost_unpriced, type UnpricedModel } from '#scripts/cost-runtime/cost-unpriced'

// The models in the period the price table cannot price (joshuafolkken/kit#10029). Their requests
// count as $0 in every other figure of the audit, so the report names them on one line rather than
// presenting a partial total as the whole: `claude-fable-5-2` went unpriced for a period with nothing
// printed, and the period-over-period comparison it skewed read as a regression.

interface UnpricedPeriods {
	current: ReadonlyArray<UnpricedModel>
	previous: ReadonlyArray<UnpricedModel>
}

// One line naming every unpriced model of both periods, or none when both priced every request.
function unpriced_lines(periods: UnpricedPeriods): Array<string> {
	if (periods.current.length === 0 && periods.previous.length === 0) return []

	const current = cost_unpriced.models_text(periods.current)
	const previous = cost_unpriced.models_text(periods.previous)

	return [cost_unpriced.line_of(`${current} (prev ${previous})`)]
}

const cost_audit_unpriced = { unpriced_lines }

export type { UnpricedPeriods }
export { cost_audit_unpriced }
