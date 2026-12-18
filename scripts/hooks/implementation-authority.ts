import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import { github_link } from '#scripts/discovery/github-link'
import { hook_tool_payload } from '#scripts/josh/hook-tool-payload'
import { lane_paths } from '#scripts/lane/lane-paths'
import { json_value } from '#scripts/lib/json-value'
import { last_prompt } from '#scripts/rules/last-prompt'
import { unasked_filing } from '#scripts/rules/unasked-filing'
import { time_shell } from '#scripts/time-runtime/time-shell'
import { z } from 'zod'
import { hook_context, type HookContext } from './hook-context'
import { hook_ledger } from './hook-ledger'
import { implementation_shell } from './implementation-shell'
import { no_filing_declaration } from './no-filing-declaration'
import { person_instruction } from './person-instruction'
import { producer_checkpoint } from './producer-checkpoint'
import { role_command } from './role-command'
import { step_zero_notice } from './step-zero-notice'

const HANDOFF =
	' Implementation refused before execution. Record the plan with issue:plan or issue:comment and hand it to lane:dispatch; an Issue body fix is `pnpm josh issue:body <N> --body-file <path>`; repeating the request does not grant authority.'
const UNKNOWN =
	' Cannot verify the write targets of this shell or patch input. Use explicit Edit/Write paths for operational records, or hand implementation to a worker lane; a producer deletes one file in its own worktree with `pnpm josh git:remove <path>`.'

const MATCHED = hook_ledger.MATCHED_OPENING

function edit_refusal(tool_input: unknown): string | undefined {
	return step_zero_notice.edited_paths(tool_input).length === 0 ? 'no edited path' : undefined
}

// The rule an unverified write matched (joshuafolkken/kit#5793), so a false refusal can be diagnosed.
function unverified_write(raw_payload: string): string | undefined {
	const payload = hook_tool_payload.parse(raw_payload)
	if (payload === undefined) return 'an unparsed hook payload'
	if (['apply_patch', 'exec'].includes(payload.tool_name)) return `\`${payload.tool_name}\` input`
	if (['Edit', 'Write'].includes(payload.tool_name)) return edit_refusal(payload.tool_input)
	if (payload.tool_name !== 'Bash') return undefined

	return implementation_shell.refusal(time_shell.bash_command(payload.tool_input))
}

// **A no-filing request is built by the production subagent** (joshuafolkken/kit#7761). The harness
// stamps `agent_id` and `agent_type` on a call made inside a subagent, and `transcript_path` names the
// parent's transcript. Only those harness fields and the person's own prompt line grant it — a tool
// result or a subagent's hand-back is not a person prompt (`last_prompt.person_prompt`). Shell writes
// keep their refusal (`implementation-shell.ts`).
//
// **The prompt that grants it is the one the producer was dispatched under**, not the person's latest:
// a prompt sent while the producer works would otherwise revoke it mid-task (joshuafolkken/kit#8248).
// The harness files the launch at `<session>/subagents/agent-<agent_id>.meta.json`, whose `toolUseId`
// names the parent's Agent call; with no such record or call, the edit is refused.
const PRODUCERS: ReadonlySet<string> = new Set(['producer', 'kit:producer'])

const SUBAGENT_CALL_SCHEMA = z.object({
	tool_name: z.enum(['Edit', 'Write', 'Bash']),
	tool_input: z.unknown(),
	agent_id: z.string().regex(/^[\w-]+$/u),
	agent_type: z.string(),
	transcript_path: z.string().min(1),
})

// **The producer builds in its own Claude Code worktree, never in the checkout** (joshuafolkken/kit#8973).
// A backlogrun's driver runs `main:sync` in the main checkout after every merge, and an uncommitted
// edit there to a file the merge touched aborts its `git pull` and stalls the whole run. Dispatched
// with `isolation: "worktree"`, the producer's paths sit under `.claude/worktrees/<name>`
// (`lane_paths.checkout_of`); any other path is refused, whatever the prompt granted. The check is
// for any worktree under `.claude/worktrees/`, not the producer's own: that is what keeps a synced
// checkout clean, and the hook's cwd does not name which worktree the producer was dispatched into.
const OUTSIDE_WORKTREE =
	' A producer edits only inside a worktree under `.claude/worktrees/` (`isolation: "worktree"`); this path is in a checkout a run syncs.'

function is_in_worktree(file_path: string, cwd: string): boolean {
	const resolved = path.resolve(cwd, file_path)

	return lane_paths.checkout_of(resolved) !== resolved
}

function is_producer_outside_worktree(raw_payload: string, cwd: string): boolean {
	const call = SUBAGENT_CALL_SCHEMA.safeParse(json_value.parse_or_undefined(raw_payload))
	if (!call.success || !PRODUCERS.has(call.data.agent_type)) return false

	return step_zero_notice
		.edited_paths(call.data.tool_input)
		.some((file_path) => !is_in_worktree(file_path, cwd))
}

const LAUNCH_SCHEMA = z.object({ toolUseId: z.string().min(1) })

function dispatch_id(transcript_path: string, agent_id: string): string | undefined {
	const session = transcript_path.replace(/\.jsonl$/u, '')
	const launch = path.join(session, 'subagents', `agent-${agent_id}.meta.json`)
	if (!existsSync(launch)) return undefined
	const parsed = LAUNCH_SCHEMA.safeParse(
		json_value.parse_or_undefined(readFileSync(launch, 'utf8')),
	)

	return parsed.data?.toolUseId
}

// **A session's no-filing declaration grants what the phrase would** (joshuafolkken/kit#9076), unless
// the dispatching prompt ends it: the end refuses even though it says no filing. A filing instruction
// in that prompt does not revoke the declaration's grant (joshuafolkken/kit#9224) — the consultation
// session files, never the producer, and one prompt can ask for both.
function is_granted(prompt: string, transcript_path: string): boolean {
	if (no_filing_declaration.is_ending(prompt)) return false

	return unasked_filing.is_no_filing(prompt) || no_filing_declaration.is_declared(transcript_path)
}

function is_no_filing_production(raw_payload: string): boolean {
	const call = SUBAGENT_CALL_SCHEMA.safeParse(json_value.parse_or_undefined(raw_payload))
	if (!call.success || !PRODUCERS.has(call.data.agent_type)) return false
	const { transcript_path, agent_id } = call.data
	const tool_use_id = dispatch_id(transcript_path, agent_id)
	if (tool_use_id === undefined) return false
	const prompt = last_prompt.call_prompt_at(transcript_path, tool_use_id)

	return prompt !== undefined && is_granted(prompt, transcript_path)
}

// A granted edit names its paths, so it passes `unverified_write` too.
function is_refused_runtime_edit(raw_payload: string, cwd: string): boolean {
	if (!step_zero_notice.is_runtime_edit(raw_payload, cwd, true)) return false

	return !is_no_filing_production(raw_payload)
}

const SHELL_CWD_SCHEMA = z.object({ cwd: z.string().min(1) })

// The directory the shell runs in: the harness's `cwd` field, else the hook's own.
function shell_cwd(raw_payload: string, hook_cwd: string): string {
	const parsed = SHELL_CWD_SCHEMA.safeParse(json_value.parse_or_undefined(raw_payload))

	return parsed.data?.cwd ?? hook_cwd
}

// **A granted producer's shell in its own worktree is the producer's work** (joshuafolkken/kit#9097):
// `bash-revert.ts` leaves what it writes in place, and its checkpoint passes here. A shell running
// outside a worktree is a consultation shell, and keeps both guards.
function is_producer_worktree_call(raw_payload: string, cwd: string): boolean {
	return (
		hook_tool_payload.parse(raw_payload)?.tool_name === 'Bash' &&
		is_in_worktree('.', shell_cwd(raw_payload, cwd))
	)
}

function is_producer_worktree_shell(raw_payload: string, cwd: string): boolean {
	return is_producer_worktree_call(raw_payload, cwd) && is_no_filing_production(raw_payload)
}

// **A granted producer installs its worktree's locked dependencies** (joshuafolkken/kit#9195). A fresh
// Claude Code worktree has no `node_modules`, so its gate, spell check and tests cannot run there.
// The lane's own install (`lane-install.ts`) is the precedent: only the exact command, which can
// never rewrite `package.json` or the lockfile, passes — any other argument, chain or redirect keeps
// the dependency-change refusal (`implementation-shell-deny.ts` → `PACKAGE_WRITES`).
const FROZEN_INSTALL = 'pnpm install --frozen-lockfile'

function is_frozen_install(command: string): boolean {
	// Spaces and tabs only: a line break ends the shell command, so `pnpm install` on its own line
	// would run unfrozen.
	return command.trim().replaceAll(/[ \t]+/gu, ' ') === FROZEN_INSTALL
}

// **A granted producer adds the dependencies the person approved by name** (joshuafolkken/kit#9217;
// the record: `no-filing-declaration.ts`). Every word is checked, so a chain, redirect or substitution
// never passes. A version is digits or a dist-tag word only: `ws@npm:other` or a URL would install
// another package under the approved name, and `ws@..` or `ws@1.tgz` could name a local one.
const ADD_FLAGS: ReadonlySet<string> = new Set(['-D', '--save-dev'])
const PACKAGE_SPEC = /^(@?[^@]+)(?:@(?:[\^~]?\d[\d.]*|[a-z]+))?$/u

function added_specs(command: string): Array<string> {
	const [program, verb, ...words] = command.trim().split(/[ \t]+/u)
	if (program !== 'pnpm' || verb !== 'add') return []

	return words.filter((word) => !ADD_FLAGS.has(word))
}

function is_approved_add(command: string, raw_payload: string): boolean {
	const specs = added_specs(command)
	const call = SUBAGENT_CALL_SCHEMA.safeParse(json_value.parse_or_undefined(raw_payload))
	if (specs.length === 0 || !call.success) return false
	const approved = no_filing_declaration.approved_packages(call.data.transcript_path)

	return specs.every((spec) => approved.has(PACKAGE_SPEC.exec(spec)?.[1] ?? ''))
}

// A granted producer's checkpoint, frozen install or approved add in its own worktree
// (`producer-checkpoint.ts`).
function is_allowed_command(raw_payload: string): boolean {
	const command = time_shell.bash_command(hook_tool_payload.parse(raw_payload)?.tool_input)

	return (
		producer_checkpoint.allows(command) ||
		is_frozen_install(command) ||
		is_approved_add(command, raw_payload)
	)
}

function is_producer_work(raw_payload: string, cwd: string): boolean {
	return is_allowed_command(raw_payload) && is_producer_worktree_shell(raw_payload, cwd)
}

// **A refusal that lacks only the grant names it** (joshuafolkken/kit#9382): an allowed command in a
// producer's own worktree is refused when the person's prompt it was dispatched under carried no
// no-filing phrase and no session declaration was recorded — which reads as a guard that mistook the
// producer for the main session. The text names what is read (`is_no_filing_production`): never the
// brief, so a producer does not take its wording for the grant.
const GRANT_MISSING =
	' Grant missing: the person’s own prompt before this producer’s dispatch has no 「起票せずに」 / "do not file", and no 「このセッションは起票せずに」 / "no filing in this session" declaration is recorded; the hook reads neither the brief nor the dispatch prompt. Once the person says one, the producer is dispatched again (`prompts/collaboration-workflow/no-filing.md` → "handoff — 渡し方").'

function grant_hint(raw_payload: string, cwd: string): string {
	const call = SUBAGENT_CALL_SCHEMA.safeParse(json_value.parse_or_undefined(raw_payload))

	const is_missing =
		call.success &&
		PRODUCERS.has(call.data.agent_type) &&
		is_allowed_command(raw_payload) &&
		is_producer_worktree_call(raw_payload, cwd)

	return is_missing ? GRANT_MISSING : ''
}

// **A refused install names the one form that passes** (joshuafolkken/kit#9280): a producer whose
// install carried a log redirect and a chain read only the hand-off, and stopped for a person.
const INSTALL = /\bpnpm\s+install\b/u
const INSTALL_ALONE = ` A producer installs its worktree's locked dependencies with \`${FROZEN_INSTALL}\` as the whole command: no other argument, \`cd\`, chain, pipe or redirect.`

function install_hint(raw_payload: string, cwd: string): string {
	const command = time_shell.bash_command(hook_tool_payload.parse(raw_payload)?.tool_input)

	return INSTALL.test(command) && is_producer_worktree_shell(raw_payload, cwd) ? INSTALL_ALONE : ''
}

// **A refused git write in a producer's worktree names the routes that pass**: a producer that tried
// `git -C <worktree> merge` or a raw `git fetch` read no alternative and guessed. Each is one plain
// command from the worktree cwd (`producer-checkpoint.ts`). A branch comes in through the checkpoint,
// not a bare `git merge` the auto-mode classifier refuses (`git-checkpoint-reference.ts`); main comes in
// through josh, which fetches.
const GIT = /\bgit\b/u
const GIT_ROUTE =
	' A producer runs each command as its own Bash call from its worktree cwd: no `cd`, `git -C`, chain, pipe or redirect. A commit, which takes its `wip/<name>` in, is `pnpm josh git:checkpoint <name> "<what>"`, with `--merge <other>` for another `wip/<other>`; main comes in with `pnpm josh wip:finish <name>`, which merges it (never a raw `git fetch` or a bare `main:merge`).'

function git_hint(raw_payload: string, cwd: string): string {
	const command = time_shell.bash_command(hook_tool_payload.parse(raw_payload)?.tool_input)

	return GIT.test(command) && is_producer_worktree_shell(raw_payload, cwd) ? GIT_ROUTE : ''
}

// **A refused checkpoint names what kept the refusal**: a producer that chained `cd /tmp` after the
// checkpoint read the chain as the cause and split a command that passed.
function checkpoint_hint(raw_payload: string, cwd: string): string {
	const command = time_shell.bash_command(hook_tool_payload.parse(raw_payload)?.tool_input)
	const blocking = producer_checkpoint.blocking_segments(command)
	if (blocking.length === 0 || !is_producer_worktree_shell(raw_payload, cwd)) return ''
	const named = blocking.map((segment) => `\`${segment}\``).join(', ')

	return ` The checkpoint itself passes; ${named} beside it keeps the refusal.`
}

function refusal_hints(raw_payload: string, cwd: string): string {
	const hints = [install_hint, checkpoint_hint, git_hint, grant_hint]

	return hints.map((hint) => hint(raw_payload, cwd)).join('')
}

// A granted producer's work, or a command the person instructed on their main line
// (`person-instruction.ts`), runs; any other call keeps its rule.
function is_granted_call(raw_payload: string, context: HookContext): boolean {
	return (
		is_producer_work(raw_payload, context.cwd) ||
		person_instruction.grants(raw_payload, context.env)
	)
}

function unverified_rule(raw_payload: string, context: HookContext): string | undefined {
	return is_granted_call(raw_payload, context) ? undefined : unverified_write(raw_payload)
}

function edit_refusal_tail(raw_payload: string, cwd: string): string | undefined {
	if (is_producer_outside_worktree(raw_payload, cwd)) return OUTSIDE_WORKTREE

	return is_refused_runtime_edit(raw_payload, cwd) ? HANDOFF : undefined
}

// A command the session's role is told to run (`role-command.ts`).
function is_role_command(raw_payload: string, environment: HookContext['env']): boolean {
	const payload = hook_tool_payload.parse(raw_payload)
	if (payload?.tool_name !== 'Bash') return false

	return role_command.allows(time_shell.bash_command(payload.tool_input), environment)
}

function is_unscoped(raw_payload: string, environment: HookContext['env']): boolean {
	return agent_session_role.can_implement(environment) || is_role_command(raw_payload, environment)
}

function reason(
	raw_payload: string,
	context: HookContext = hook_context.from_process(),
): string | undefined {
	if (is_unscoped(raw_payload, context.env)) return undefined

	// A refused edit is where the no-filing route is needed, so the refusal carries its procedure.
	const scope = agent_session_role.scope_line(context.env, github_link.is_linked, true)
	const tail = edit_refusal_tail(raw_payload, context.cwd)

	if (tail !== undefined) return scope + tail

	const rule = unverified_rule(raw_payload, context)
	if (rule === undefined) return undefined

	const hints = refusal_hints(raw_payload, context.cwd)
	const person_hint = person_instruction.hint(raw_payload, context.env)

	return `${scope}${HANDOFF}${UNKNOWN}${MATCHED}${rule}.${hints}${person_hint}`
}

function is_producer(agent_type: string): boolean {
	return PRODUCERS.has(agent_type)
}

const implementation_authority = {
	GIT_ROUTE,
	GRANT_MISSING,
	UNKNOWN,
	is_producer,
	is_producer_worktree_shell,
	reason,
}

export { implementation_authority }
