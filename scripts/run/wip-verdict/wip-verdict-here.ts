// joshuafolkken/kit#9236: what the writer and the reader of a wip verdict each recompute for themselves —
// the committed tree they stand on, and whether the recorded findings leave a High or Medium open.

import { verification_inputs } from '#scripts/gate/verification-inputs'
import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { observation_ledger } from '#scripts/observations/observation-ledger'
import { review_finding_spec } from '#scripts/review/review-finding-spec'
import { review_round_one_closure } from '#scripts/review/review-round-one-closure'
import type { VerdictIdentity } from './wip-verdict-record'

const HEAD_TREE = 'HEAD^{tree}'
const DIRTY = 'the worktree has uncommitted changes'

type IdentityRead = { identity: VerdictIdentity } | { miss: string }

// Only a clean worktree is the tree its HEAD names. The ledger is read past: the first carry leaves its
// own lines there uncommitted, and must not refuse the next one (joshuafolkken/kit#9284).
async function read_identity(branch: string): Promise<IdentityRead> {
	const changed = observation_ledger.other_paths(await git_command.status())

	if (changed.length > 0) return { miss: DIRTY }

	const tree = await git_spawn.read(['rev-parse', HEAD_TREE])
	const inputs = verification_inputs.fingerprint(verification_inputs.DECLARED_LABELS)

	return { identity: { tree, inputs, branch } }
}

function open_reason(spec: string): string | undefined {
	const finding = review_finding_spec.parse_positional(spec)?.finding

	if (finding === undefined) return `not a finding spec: ${spec}`
	if (!review_round_one_closure.is_open(finding)) return undefined

	return `a High or Medium finding is neither fixed nor a false positive: ${spec}`
}

// Why these `review:record` specs do not close their round; `undefined` when they do. A High or Medium
// must be fixed or a false positive, as the ship's own round 2 asks of its ledger.
function open_finding(specs: ReadonlyArray<string>): string | undefined {
	return specs.map((spec) => open_reason(spec)).find((reason) => reason !== undefined)
}

const wip_verdict_here = { open_finding, read_identity }

export { wip_verdict_here }
