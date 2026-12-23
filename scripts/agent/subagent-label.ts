import { agent_model_alias } from './agent-model-alias'

// The `name (Model version)` form a reply names a subagent in: `subagent-model-notice.ts` hands it over
// and `reply-close.ts` leaves its ` (Model version)` part out of the close line's letter count.

const VERSION_PART = String.raw`\d{1,2}`
// `claude-<family>-<major>[-<minor>][-<release date>]`.
const CLAUDE_ID = new RegExp(
	String.raw`^${agent_model_alias.CLAUDE_ID_PREFIX}(?<family>[a-z]+)-(?<version>${VERSION_PART}(?:-${VERSION_PART})?)(?:-\d{8})?$`,
	'u',
)

function capitalized(family: string): string {
	return `${family.charAt(0).toUpperCase()}${family.slice(1)}`
}

const FAMILY_NAMES = agent_model_alias.FAMILIES.map((family) => capitalized(family)).join('|')
// Right after a name or the backtick closing one only, so any other parenthesis still counts.
const MODEL_NOTE = new RegExp(
	String.raw`(?<=[\w\x60]) \((?:${FAMILY_NAMES}) ${VERSION_PART}(?:\.${VERSION_PART})?\)`,
	'gu',
)

// `claude-fable-5-2` → `Fable 5.2`; an id of any other shape is shown as it is.
function display_name(model: string): string {
	return model.replace(
		CLAUDE_ID,
		(_id, family: string, version: string) => `${capitalized(family)} ${version.replace('-', '.')}`,
	)
}

function label_of(name: string, model: string): string {
	return `${name} (${display_name(model)})`
}

function without_models(text: string): string {
	return text.replaceAll(MODEL_NOTE, '')
}

const subagent_label = { display_name, label_of, without_models }

export { subagent_label }
