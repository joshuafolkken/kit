import { figure_format } from '#scripts/lib/figure-format'
import { cost_pricing } from './cost-pricing'
import { cost_usage, type UsageRecord } from './cost-usage'

// The models a report's records name that the price table cannot price. Their requests count as $0 in
// the report's dollars, so it names them on one `unpriced:` line rather than presenting a partial
// total as the whole — certain to happen once a default follows a new version before its price row is
// added. Every report that prints dollars shares this line.

interface UnpricedModel {
	model: string
	requests: number
	tokens: number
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

// Counts taken apart, one per session, as one count per model.
function merged(models: ReadonlyArray<UnpricedModel>): Array<UnpricedModel> {
	const rows = new Map<string, UnpricedModel>()

	for (const { model, requests, tokens } of models) {
		const row = rows.get(model) ?? { model, requests: 0, tokens: 0 }

		rows.set(model, { model, requests: row.requests + requests, tokens: row.tokens + tokens })
	}

	return [...rows.values()]
}

function model_text(entry: UnpricedModel): string {
	const tokens = figure_format.format_tokens(entry.tokens)

	return `${entry.model} — ${String(entry.requests)} requests / ${tokens} tokens`
}

function models_text(models: ReadonlyArray<UnpricedModel>): string {
	return models.length === 0 ? 'none' : models.map((entry) => model_text(entry)).join(', ')
}

function line_of(text: string): string {
	return `unpriced: ${text}; totals are a lower bound`
}

// The one line, or none when every request was priced.
function lines(models: ReadonlyArray<UnpricedModel>): Array<string> {
	return models.length === 0 ? [] : [line_of(models_text(models))]
}

const cost_unpriced = { line_of, lines, merged, models_text, unpriced_of }

export type { UnpricedModel }
export { cost_unpriced }
