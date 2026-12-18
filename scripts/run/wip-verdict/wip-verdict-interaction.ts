import { review_interaction } from '#scripts/review/review-interaction'

// The interaction review a wip branch's verdict carries where its change needs the pass
// (joshuafolkken/kit#9327): its own brief, submit and attest, apart from the code review's — the one
// condition and route `wip:verdict` refuses on and `wip:finish` names before it.

const ROUTE =
	'`pnpm josh review:brief --interaction`, its `reviewer` with `review:submit --interaction`, and attest it'

async function is_due(): Promise<boolean> {
	return (await review_interaction.pending()) === 'missing'
}

const wip_verdict_interaction = { is_due, ROUTE }

export { wip_verdict_interaction }
