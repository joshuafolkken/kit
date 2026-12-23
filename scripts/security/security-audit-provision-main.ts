#!/usr/bin/env tsx
import { design_consultation } from '#scripts/agent/design-consultation'
import { session_owner_pin } from '#scripts/discovery/session-owner-pin'
import { session_model_record } from '#scripts/josh/session-model-record'
import { cli_entry } from '#scripts/lib/cli-entry'
import { json_value } from '#scripts/lib/json-value'
import { session_start_rules } from '#scripts/rules/session-start-rules'
import { z } from 'zod'
import { security_audit_provision } from './security-audit-provision'

// The `josh audit:provision` entry and the session-start hook's bundle, kept apart from
// `security-audit-provision.ts` because `start-steps.ts` imports that one: a bundle is one file, so a
// main guard there would fire for every command that carries it (joshuafolkken/kit#4186).
//
// Run by the session-start hook (`--session-start`), it pins the session's owner
// (`session-owner-pin.ts`) and records the payload's model (`session-model-record.ts`) at no spawn of
// its own, and provisions nothing: the scanner is fetched by the first `josh audit` that needs it
// (`security-audit-cache.ts`). A manual `josh audit:provision` pins only when passed
// `--session-start`, which re-pins to whatever owner `origin` names at that moment.
//
// **`--session-model` records the model alone** — the `clear` start's hook: `/clear` opens a new
// transcript on the same machine, so it needs a model record, not the owner pin (joshuafolkken/kit#5761).
//
// **Both starts print the first-use rules** (`session-start-rules.ts`): a startup or a `/clear` opens an
// empty context, and the hook's stdout is the session's context before its first call.
//
// **`--subagent-start` prints the same rules to a subagent** — the `SubagentStart` hook: an Agent-tool
// subagent opens an empty context too, and only a JSON `additionalContext` reaches it (plain stdout
// does not). The payload is the subagent's, so it pins nothing and records no model. A
// design-consultant payload gets nothing: the unit edits and commits nothing, so lane rules are only
// first-call cache write (joshuafolkken/kit#10051).
const SESSION_START_FLAG = '--session-start'
const SESSION_MODEL_FLAG = '--session-model'
const SUBAGENT_START_FLAG = '--subagent-start'

const payload_schema = z.object({ agent_type: z.string().catch('') })

// A read-only design-consultant unit gets no lane context: its calls would carry it as cache write.
async function is_design_consultant(): Promise<boolean> {
	const payload = json_value.parse_with(await session_model_record.read_stdin(), payload_schema)

	return design_consultation.is_unit(payload?.agent_type)
}

function subagent_start_output(): string {
	const output = {
		hookSpecificOutput: {
			hookEventName: 'SubagentStart',
			additionalContext: session_start_rules.render(),
		},
	}

	return `${JSON.stringify(output)}\n`
}

async function write_subagent_start(): Promise<void> {
	if (await is_design_consultant()) return

	process.stdout.write(subagent_start_output())
}

async function main(argv: ReadonlyArray<string>): Promise<void> {
	if (argv.includes(SUBAGENT_START_FLAG)) {
		await write_subagent_start()

		return
	}

	const is_session_start = argv.includes(SESSION_START_FLAG)

	if (is_session_start) session_owner_pin.pin()

	if (is_session_start || argv.includes(SESSION_MODEL_FLAG)) {
		await session_model_record.record_from_stdin()
		process.stdout.write(`${session_start_rules.render()}\n`)

		return
	}

	await security_audit_provision.run([...argv])
}

if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	await main(process.argv.slice(ARGV_OFFSET))
}
