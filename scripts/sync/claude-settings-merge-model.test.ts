import { agent_model_alias } from '#scripts/agent/agent-model-alias'
import { claude_settings_fixture } from '#scripts/claude/claude-settings-fixture'
import { json_format } from '#scripts/config-merge/json-format'
import { cost_pricing } from '#scripts/cost-runtime/cost-pricing'
import { transform_copied_content } from '#scripts/init/init-copy-content'
import { describe, expect, it } from 'vitest'
import { claude_settings_merge } from './claude-settings-merge'

// joshuafolkken/kit#9531: kit ships a model default and auto-compact windows, and a project's own
// choice of either survives a sync.
type Settings = Record<string, unknown>

const MODEL_KEY = 'model'
const MODEL_SETTINGS_KEY = 'modelSettings'
const FABLE = 'claude-fable-5-2'
const OPUS = 'claude-opus-5-6'
const SONNET = 'claude-sonnet-5-6'
const OPUS_PINNED = 'claude-opus-5-5'
const SONNET_PINNED = 'claude-sonnet-5-5'
const KIT_WINDOW = 200_000
const OWN_WINDOW = 500_000

const DISTRIBUTED = transform_copied_content(
	'.claude/settings.json',
	claude_settings_fixture.read_settings_text(),
)

function parse(content: string): Settings {
	return JSON.parse(content) as Settings
}

function merged_with(edit: (settings: Settings) => void): Settings {
	const settings = parse(DISTRIBUTED)

	edit(settings)

	return parse(
		claude_settings_merge.merge_claude_settings(json_format.format_json(settings), DISTRIBUTED),
	)
}

function merged_without(dropped: string): Settings {
	const kept = Object.entries(parse(DISTRIBUTED)).filter(([key]) => key !== dropped)
	const existing = json_format.format_json(Object.fromEntries(kept))

	return parse(claude_settings_merge.merge_claude_settings(existing, DISTRIBUTED))
}

describe("kit's model settings", () => {
	it('ships the opus default and a 200k auto-compact window for Fable, Opus and Sonnet', () => {
		const kit = parse(DISTRIBUTED)

		expect(kit[MODEL_KEY]).toBe('opus')
		expect(kit[MODEL_SETTINGS_KEY]).toEqual({
			[FABLE]: { autoCompactWindow: KIT_WINDOW },
			[OPUS]: { autoCompactWindow: KIT_WINDOW },
			[OPUS_PINNED]: { autoCompactWindow: KIT_WINDOW },
			[SONNET]: { autoCompactWindow: KIT_WINDOW },
			[SONNET_PINNED]: { autoCompactWindow: KIT_WINDOW },
		})
	})

	// An alias default moves to a new id by itself; without an entry the id loses the window silently.
	it('has an entry for the id each alias runs, for every family it sets', () => {
		const ids = Object.keys(parse(DISTRIBUTED)[MODEL_SETTINGS_KEY] as Settings)
		const families = new Set(ids.map((id) => agent_model_alias.family_of(id)))
		const expected = Object.entries(cost_pricing.ALIAS_IDS)
			.filter(([family]) => families.has(family))
			.map(([, id]) => id)

		expect(expected).not.toHaveLength(0)
		expect(ids).toEqual(expect.arrayContaining(expected))
	})
})

describe('merge_claude_settings — model', () => {
	it("writes kit's model where the project has none", () => {
		const merged = merged_without(MODEL_KEY)

		expect(merged[MODEL_KEY]).toBe('opus')
	})

	it("keeps the project's own model over kit's", () => {
		const merged = merged_with((settings) => {
			settings[MODEL_KEY] = 'fable'
		})

		expect(merged[MODEL_KEY]).toBe('fable')
	})
})

describe('merge_claude_settings — modelSettings', () => {
	it("keeps the project's own window and adds the model ids it lacks", () => {
		const merged = merged_with((settings) => {
			settings[MODEL_SETTINGS_KEY] = {
				[OPUS_PINNED]: { autoCompactWindow: OWN_WINDOW },
				[SONNET_PINNED]: { autoCompactWindow: KIT_WINDOW },
			}
		})

		expect(merged[MODEL_SETTINGS_KEY]).toEqual({
			[OPUS_PINNED]: { autoCompactWindow: OWN_WINDOW },
			[SONNET_PINNED]: { autoCompactWindow: KIT_WINDOW },
			[FABLE]: { autoCompactWindow: KIT_WINDOW },
			[OPUS]: { autoCompactWindow: KIT_WINDOW },
			[SONNET]: { autoCompactWindow: KIT_WINDOW },
		})
	})

	it("keeps the project's own Sonnet window", () => {
		const merged = merged_with((settings) => {
			settings[MODEL_SETTINGS_KEY] = { [SONNET]: { autoCompactWindow: OWN_WINDOW } }
		})

		expect(merged[MODEL_SETTINGS_KEY]).toMatchObject({
			[SONNET]: { autoCompactWindow: OWN_WINDOW },
		})
	})

	it("adds kit's setting beside a project's own setting for the same model id", () => {
		const merged = merged_with((settings) => {
			settings[MODEL_SETTINGS_KEY] = { [OPUS]: { effort: 'high' } }
		})

		expect(merged[MODEL_SETTINGS_KEY]).toMatchObject({
			[OPUS]: { effort: 'high', autoCompactWindow: KIT_WINDOW },
		})
	})
})

describe('merge_claude_settings — no modelSettings', () => {
	it("writes kit's modelSettings where the project has none", () => {
		const merged = merged_without(MODEL_SETTINGS_KEY)

		expect(merged[MODEL_SETTINGS_KEY]).toEqual(parse(DISTRIBUTED)[MODEL_SETTINGS_KEY])
	})
})
