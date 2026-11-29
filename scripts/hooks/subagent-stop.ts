import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { hook_decision } from '#scripts/josh/hook-decision'
import { lane_paths } from '#scripts/lane/lane-paths'
import { json_value } from '#scripts/lib/json-value'
import { z } from 'zod'
import { bash_revert } from './bash-revert'
import { implementation_authority } from './implementation-authority'

// **A producer hands back only committed work** (joshuafolkken/kit#9214). A report — the final one
// or the interim one for a finished request — leaves uncommitted changes in its worktree for the
// next request or the next worker to trip over, so the hand-back is refused until a checkpoint
// commits them. `Stop` does not fire for a subagent; `SubagentStop` does.

const STATUS_WIDTH = 3
const LISTED_FILES = 5
const LINE_BREAK = /\r?\n/u

const payload_schema = z.object({
	agent_type: z.string().nullish(),
	cwd: z.string(),
	agent_transcript_path: z.string().nullish(),
	stop_hook_active: z.boolean().nullish(),
})

const cwd_record_schema = z.object({ cwd: z.string() })

type Payload = z.infer<typeof payload_schema>

function is_worktree(directory: string): boolean {
	return lane_paths.checkout_of(directory) !== directory
}

// The last directory the producer's own transcript recorded, for a hook launched in the checkout.
function transcript_cwd(transcript: string): string | undefined {
	if (!existsSync(transcript)) return undefined

	const records = readFileSync(transcript, 'utf8')
		.split(LINE_BREAK)
		.map((line) => json_value.parse_with(line, cwd_record_schema)?.cwd)

	return records.findLast((cwd) => cwd !== undefined && is_worktree(cwd))
}

function worktree_of(payload: Payload): string | undefined {
	if (is_worktree(payload.cwd)) return payload.cwd

	const transcript = payload.agent_transcript_path

	return transcript === undefined || transcript === null ? undefined : transcript_cwd(transcript)
}

function listing(files: Array<string>): string {
	const shown = files.slice(0, LISTED_FILES).join(', ')
	const rest = files.length - LISTED_FILES

	return rest > 0 ? `${shown} and ${String(rest)} more` : shown
}

function refusal(worktree: string, files: Array<string>): string {
	return (
		`Uncommitted changes in ${worktree}: ${listing(files)}. Checkpoint before you report: ` +
		'`pnpm josh git:checkpoint <name> "<what>"`, then reply again ' +
		'(`.claude/agents/producer.md` → "Checkpoint your own work branch").'
	)
}

function is_exempt(payload: Payload): boolean {
	if (payload.stop_hook_active === true) return true

	return !implementation_authority.is_producer(payload.agent_type ?? '')
}

// The block envelope for a producer stopping with uncommitted changes, else `undefined`. A second stop
// after a refusal (`stop_hook_active`) passes, so the refusal bounds itself to one.
function decide(raw_payload: string): string | undefined {
	const payload = json_value.parse_with(raw_payload, payload_schema)
	if (payload === undefined || is_exempt(payload)) return undefined

	const worktree = worktree_of(payload)
	if (worktree === undefined) return undefined

	const files = bash_revert.dirty_entries(worktree).map((entry) => entry.slice(STATUS_WIDTH))
	if (files.length === 0) return undefined

	return JSON.stringify({ decision: 'block', reason: refusal(worktree, files) })
}

function respond(raw_payload: string): void {
	const envelope = decide(raw_payload)

	if (envelope !== undefined) process.stdout.write(`${envelope}\n`)
}

const subagent_stop = { decide }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	await hook_decision.respond_from_stdin('subagent:stop', respond)
}

export { subagent_stop }
