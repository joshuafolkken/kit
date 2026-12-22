import { cost_pricing } from '#scripts/cost-runtime/cost-pricing'
import { cost_usage, type UsageRecord } from '#scripts/cost-runtime/cost-usage'
import { figure_format } from '#scripts/lib/figure-format'

// The models in the period the price table cannot price (joshuafolkken/kit#10029). Their requests
// count as $0 in every other figure of the audit, so the report names them on one line rather than
// presenting a partial total as the whole: `claude-fable-5-2` went unpriced for a period with nothing
// printed, and the period-over-period comparison it skewed read as a regression.

interface UnpricedModel {
	model: string
	requests: number
	tokens: number
}

interface UnpricedPeriods {
	current: ReadonlyArray<UnpricedModel>
	previous: ReadonlyArray<UnpricedModel>
}

function tokens_of(records: ReadonlyArray<UsageRecord>): number {
	const totals = cost_usage.sum_totals(records)

	return cost_usage.billed_input(totals) + totals.output_tokens
}

function unpriced_of(records: ReadonlyArray<UsageRecord>): Array<UnpricedModel> {
	const { unpriced } = cost_pricing.total_cost(cost_pricing.cost_by_model(records))

	return unpriced.map((model) => {
		const matched = records.filter((record) => record.model === model)

		return { model, requests: matched.length, tokens: tokens_of(matched) }
	})
}

function model_text(entry: UnpricedModel): string {
	const tokens = figure_format.format_tokens(entry.tokens)

	return `${entry.model} — ${String(entry.requests)} requests / ${tokens} tokens`
}

function models_text(models: ReadonlyArray<UnpricedModel>): string {
	return models.length === 0 ? 'none' : models.map((entry) => model_text(entry)).join(', ')
}

// One line naming every unpriced model of both periods, or none when both priced every request.
function unpriced_lines(periods: UnpricedPeriods): Array<string> {
	if (periods.current.length === 0 && periods.previous.length === 0) return []

	const current = models_text(periods.current)
	const previous = models_text(periods.previous)

	return [`unpriced: ${current} (prev ${previous}); totals are a lower bound`]
}

const cost_audit_unpriced = { unpriced_of, unpriced_lines }

export type { UnpricedModel, UnpricedPeriods }
export { cost_audit_unpriced }
