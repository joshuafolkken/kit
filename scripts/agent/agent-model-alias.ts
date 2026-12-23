// The Claude model families, each also the alias `--model` and the `Agent` tool take for the family's
// newest version.
const FAMILIES = ['opus', 'sonnet', 'haiku', 'fable'] as const
// What every full Claude model id starts with; an alias never does.
const CLAUDE_ID_PREFIX = 'claude-'
// The family of a full Claude model id (`claude-opus-5-5` → `opus`), so a brief can print it beside the
// id instead of the session converting it by hand.
const CLAUDE_MODEL_PATTERN = new RegExp(
	`^${CLAUDE_ID_PREFIX}(?<family>${FAMILIES.join('|')})-`,
	'u',
)

type ModelFamily = (typeof FAMILIES)[number]

// The alias of a Claude model id; `undefined` for any other model, a bare alias included.
function alias_of(model: string): string | undefined {
	return CLAUDE_MODEL_PATTERN.exec(model)?.groups?.['family']
}

// The family of a Claude id, so an id and its alias compare equal; a bare alias and any other model is
// itself.
function family_of(model: string): string {
	return alias_of(model) ?? model
}

// The ` (<alias>)` suffix printed after a model id; empty when the model has no alias.
function suffix_of(model: string): string {
	const alias = alias_of(model)

	return alias === undefined ? '' : ` (${alias})`
}

const agent_model_alias = { CLAUDE_ID_PREFIX, FAMILIES, alias_of, family_of, suffix_of }

export type { ModelFamily }
export { agent_model_alias }
