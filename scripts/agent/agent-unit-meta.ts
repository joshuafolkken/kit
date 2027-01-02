import path from 'node:path'
import { json_value } from '#scripts/lib/json-value'
import { file_reader } from '#scripts/lib/read-file'
import { z } from 'zod'

// The one reader of the record Claude Code files beside a subagent's transcript,
// `<session>/subagents/agent-<id>.meta.json`. Its format is the harness's own and may change, so every
// field is read on its own: one that is missing or of another type is `undefined`, never an error.

const META_SCHEMA = z.object({
	// The parent's Agent call that launched it.
	toolUseId: z.string().min(1).optional().catch(undefined),
	agentType: z.string().min(1).optional().catch(undefined),
	description: z.string().optional().catch(undefined),
	// Written once the agent hands its result back; absent while it runs.
	finished: z.boolean().optional().catch(undefined),
})

type UnitMeta = z.infer<typeof META_SCHEMA>

// `undefined` where the record is missing, unreadable or no JSON object.
function read(unit_directory: string, agent_id: string): UnitMeta | undefined {
	const text = file_reader.read_if_readable(
		path.join(unit_directory, `agent-${agent_id}.meta.json`),
	)

	return META_SCHEMA.safeParse(json_value.parse_or_undefined(text ?? '')).data
}

const agent_unit_meta = { read }

export { agent_unit_meta }
export type { UnitMeta }
