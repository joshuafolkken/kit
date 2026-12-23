import { agent_model_alias } from './agent-model-alias'
import { agent_phase_profile } from './agent-phase-profile'
import { agent_provider, type AgentEnvironment } from './agent-provider'
import type { AgentProfile, ProfileResult } from './agent-role-profile'
import type { WorkerResult } from './agent-worker-profile'

// **The ship phase never runs above the Issue's `josh.worker` profile** (joshuafolkken/kit#7354): a
// phase with a model of its own takes the weaker of that model and the Issue's, ranked by the order of
// `profiles`, weakest first. A ship model no profile names cannot be ranked, so it is kept: a cap never
// raises the phase above its own model. A repository without the setting, and a phase
// without a model of its own, keep the resolved profile and never read the setting or the labels.

type ResolvedWorker = Extract<WorkerResult, { kind: 'worker' }>

// The ship phase's resolved profile, and whether its model is the default rather than one its key names.
interface ShipModel {
	profile: AgentProfile
	is_default: boolean
}

// The model's place in `profiles`: the profile naming exactly it, else the first of its family, so the
// default `sonnet` ranks beside a profile pinned to `claude-sonnet-5-5`; -1 when neither exists.
function rank_of(model: string, profiles: ResolvedWorker['settings']['profiles']): number {
	const exact = profiles.findIndex((entry) => entry.agent.model === model)
	if (exact !== -1) return exact
	const family = agent_model_alias.family_of(model)

	return profiles.findIndex((entry) => agent_model_alias.family_of(entry.agent.model) === family)
}

function is_above(model: string, { worker, settings }: ResolvedWorker): boolean {
	const limit = settings.profiles.findIndex((entry) => entry.name === worker.name)

	return rank_of(model, settings.profiles) > limit
}

// **A version the Issue's profile pins holds in the ship phase too**: a default ship model, an alias,
// gives way to the full id of its own family. A ship model its key names is kept as it is.
function is_pinned_by(model: string, { worker }: ResolvedWorker): boolean {
	return agent_model_alias.alias_of(worker.agent.model) === model
}

function capped_profile(ship: ShipModel, resolved: ResolvedWorker): AgentProfile {
	const { profile, is_default } = ship
	const is_pinned = is_default && is_pinned_by(profile.model, resolved)

	return is_pinned || is_above(profile.model, resolved)
		? { ...profile, model: resolved.worker.agent.model }
		: profile
}

function capped_by(ship: ShipModel, result: WorkerResult): ProfileResult {
	if (result.kind === 'unset') return { kind: 'profile', profile: ship.profile }

	return result.kind === 'rejected'
		? result
		: { kind: 'profile', profile: capped_profile(ship, result) }
}

// `worker` is called only for a phase with a model of its own, so every other relaunch reads nothing.
async function capped(
	resolved: ProfileResult,
	phase: string,
	worker: () => Promise<WorkerResult>,
	environment: AgentEnvironment = process.env,
): Promise<ProfileResult> {
	if (resolved.kind === 'rejected') return resolved
	const { profile } = resolved
	const entry = agent_phase_profile.phase_model(profile.role, profile.provider, phase, {})
	if (entry === undefined) return resolved
	const is_default = agent_provider.trimmed(environment[entry.key]) === undefined

	return capped_by({ profile, is_default }, await worker())
}

const agent_ship_cap = { capped }

export { agent_ship_cap }
