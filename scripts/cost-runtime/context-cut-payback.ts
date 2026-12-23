import { cost_pricing } from './cost-pricing'

// **When a context cut pays back, priced from the cost model rather than fixed at a ceiling**.
// A cut ends the oversized session and relaunches a fresh one that rebuilds
// only its preamble, so what it saves is not decided by a ceiling on the accumulated context but by a
// *rate*: a cache read bills the whole context on every request, so whether to cut turns on how many
// requests are still to come and what each would pay, not on how much has piled up.
//
// The arithmetic is a break-even. A cut costs one preamble rewrite — `POST_CUT_CONTEXT` tokens written
// to cache once — and saves, on every later request, the cache read of the context it dropped
// (`current − POST_CUT_CONTEXT` tokens). The base input rate cancels: both the cost and the saving are
// billed at the same model's input rate, so only the two cache multipliers survive, and they are read
// from `cost-pricing.ts` rather than restated here — no second price list.

// The context a resumed request pays: the preamble plus the carried hand-off a fresh process rebuilds.
// Measured at ~60,000 — `.claude/skills/workflow-commands/pre-gate-cut.md` records the cut carrying a
// request from ~130k down to ~60k. It is both the cut's one-time cost (written once) and the floor the
// per-request saving is measured above.
const POST_CUT_CONTEXT = 60_000

// The requests a resumed session is expected to still run — the horizon the break-even is measured
// against. A cut only pays if enough requests remain to recoup the preamble rewrite. Measured, not
// chosen: the lane children resumed after a cut over the 14 days to 2026-10-28 ran a median of 23
// requests per resumed session (748 sessions; p25 11, p90 68 — #5341). The median, not the mean, so a
// few long resumes do not pull every cut earlier.
const EXPECTED_REMAINING_REQUESTS = 23

// The horizon per cut trigger, where its resumes are measured apart (joshuafolkken/kit#8817). One
// shared 23 misjudged the two in-lane cuts, whose resumed sessions run far apart. Measured with
// `pnpm josh cost:audit --period 7` to 2026-11-23 (#8761), the median requests per resumed session:
// an implementation cut (`implementation-cut.ts`) 65 (n=79; p25 53, p90 92); a review-fix cut
// (`run-chain-review-fix.ts`) 27 (n=163; p25 20, p90 57). Every other cut keeps the shared default.
//
// The implementation horizon was re-measured from 2026-12-08 to 2026-12-23 (#10041) over the sessions
// `cost:audit` classes as `implement cut` resumes: Opus 5.5 median 55 (n=47; p25 44, p90 69), the one
// Sonnet 5.5 resume 62 (n=1) — so the horizon is 55, the Opus median.
const IMPLEMENTATION_REMAINING_REQUESTS = 55
const REVIEW_FIX_REMAINING_REQUESTS = 27

// The price of a dropped token relative to a rewritten one, from `cost-pricing.ts`. A cache read bills
// the running model's cache-read multiplier of base input and a 5-minute cache write
// `CACHE_WRITE_5M_MULTIPLIER`, so a preamble rewrite costs this many per-request cache reads. The base
// input rate is common to both and cancels, which is why only the ratio appears. A model that reads
// cache cheaper (Opus 5.5 at 0.05x, Fable 5.1 at 0.025x) saves less per dropped token, so its cut
// breaks even later; an unpriced model reads at the standard rate.
function write_over_read(model: string | undefined): number {
	return cost_pricing.CACHE_WRITE_5M_MULTIPLIER / cost_pricing.cache_read_multiplier_of(model)
}

// The current per-request context at which a cut breaks even for `model` over exactly `remaining`
// requests. The cut threshold `pnpm josh cost --cut` applies is this evaluated at
// `EXPECTED_REMAINING_REQUESTS` for the session's newest request's model; rounded to an integer so the
// `>` comparison against a per-request billed-input count has no floating-point seam.
function break_even_context(
	model: string | undefined,
	remaining: number = EXPECTED_REMAINING_REQUESTS,
): number {
	if (remaining <= 0) return Infinity

	return Math.round(POST_CUT_CONTEXT * (1 + write_over_read(model) / remaining))
}

// The requests a cut must save over before it recoups its own preamble rewrite, at a given current
// per-request context. Decreasing in context: the more a request currently pays, the fewer resumed
// requests are needed to earn the cut back. Exposed as the diagnostic the break-even is read in —
// `break_even_requests(current, model) < remaining` is the same decision as `pays_back`.
function break_even_requests(current_context: number, model: string | undefined): number {
	const saved_per_request = current_context - POST_CUT_CONTEXT

	if (saved_per_request <= 0) return Infinity

	return (POST_CUT_CONTEXT * write_over_read(model)) / saved_per_request
}

// Whether cutting now pays back: the current per-request context has grown past the break-even point
// for the expected remaining requests. Compared against the rounded `break_even_context` with `>`, so
// it agrees to the token with `cost_verdict.classify` reading the same threshold — the same one
// decision, whether a caller holds the threshold or asks this function.
function pays_back(
	current_context: number,
	model: string | undefined,
	remaining: number = EXPECTED_REMAINING_REQUESTS,
): boolean {
	return current_context > break_even_context(model, remaining)
}

const context_cut_payback = {
	POST_CUT_CONTEXT,
	EXPECTED_REMAINING_REQUESTS,
	IMPLEMENTATION_REMAINING_REQUESTS,
	REVIEW_FIX_REMAINING_REQUESTS,
	break_even_context,
	break_even_requests,
	pays_back,
}

export { context_cut_payback }
