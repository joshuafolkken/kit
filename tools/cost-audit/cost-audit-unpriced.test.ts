import { cost_unpriced } from '#scripts/cost-runtime/cost-unpriced'
import { cost_usage } from '#scripts/cost-runtime/cost-usage'
import { describe, expect, it } from 'vitest'
import { cost_audit } from './cost-audit'
import { cost_audit_fixture } from './cost-audit-fixture'
import { cost_audit_format } from './cost-audit-format'
import { cost_audit_unpriced } from './cost-audit-unpriced'

const UNPRICED_MODEL = 'claude-imaginary-9'
const MINUTE = 5
const OUTPUT_TOKENS = 500
const DAYS = 7

function unpriced_record(id: string): ReturnType<typeof cost_audit_fixture.record> {
	const base = cost_audit_fixture.record(id, MINUTE, 1)

	return {
		...base,
		model: UNPRICED_MODEL,
		totals: { ...cost_usage.EMPTY_TOTALS, input_tokens: 1000, output_tokens: OUTPUT_TOKENS },
	}
}

const records = [
	unpriced_record('r1'),
	unpriced_record('r2'),
	cost_audit_fixture.record('r3', MINUTE, 1),
]

// joshuafolkken/kit#10029: a model the price table cannot price counted as $0 with nothing printed.
describe('cost_audit_unpriced', () => {
	it('counts the requests and tokens of each unpriced model, leaving priced ones out', () => {
		expect(cost_unpriced.unpriced_of(records)).toStrictEqual([
			{ model: UNPRICED_MODEL, requests: 2, tokens: 3000 },
		])
	})

	it('prints nothing when every request is priced', () => {
		const priced = cost_unpriced.unpriced_of([cost_audit_fixture.record('r3', MINUTE, 1)])

		expect(cost_audit_unpriced.unpriced_lines({ current: priced, previous: priced })).toStrictEqual(
			[],
		)
	})

	// The review of joshuafolkken/kit#10029: a model unpriced only in the period before lowers the
	// previous total, which reads as a rise with nothing said.
	it('names a model unpriced only in the period before', () => {
		const previous = cost_unpriced.unpriced_of(records)

		expect(cost_audit_unpriced.unpriced_lines({ current: [], previous })).toStrictEqual([
			`unpriced: none (prev ${UNPRICED_MODEL} — 2 requests / 3,000 tokens); totals are a lower bound`,
		])
	})
})

describe('cost_audit.audit unpriced', () => {
	it('audits a model unpriced only in the period before under the previous period', () => {
		const sessions = [cost_audit_fixture.session('main', records)]
		const now_ms = cost_audit_fixture.ms(MINUTE) + DAYS * cost_audit.MS_PER_DAY + 1
		const audit = cost_audit.audit({ sessions, days: DAYS, now_ms, merges: undefined })

		expect(audit.unpriced).toStrictEqual({
			current: [],
			previous: [{ model: UNPRICED_MODEL, requests: 2, tokens: 3000 }],
		})
	})

	it('prints one `unpriced:` line under the cost:audit heading', () => {
		const sessions = [cost_audit_fixture.session('main', records)]
		const now_ms = cost_audit_fixture.ms(MINUTE) + 1
		const audit = cost_audit.audit({ sessions, days: 7, now_ms, merges: undefined })
		const lines = cost_audit_format.report_lines(audit)

		expect(lines.filter((line) => line.startsWith('unpriced:'))).toHaveLength(1)
		expect(audit.unpriced.previous).toStrictEqual([])
		expect(lines[1]).toMatch(
			/^unpriced: claude-imaginary-9 — 2 requests \/ \S+ tokens \(prev none\); totals are a lower bound$/u,
		)
	})
})
