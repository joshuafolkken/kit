import type { CommandEntry } from './josh-command-types'

const PRE_TOOL_USE = 'run by the PreToolUse hook, the pending tool call as JSON on stdin'
const POST_TOOL_USE = 'run by the PostToolUse hook, the tool call as JSON on stdin'

// The Claude Code and Codex hook commands, split out of `josh-commands-development.ts` when each
// command's usage moved onto its entry (#4185). `DEV_COMMANDS` spreads this in at the same place, so
// the map keeps its order.

const AGENT_HOOK_COMMANDS: Record<string, CommandEntry> = {
	'usage:tee': {
		script: 'scripts/usage/usage-tee-cli.ts',
		description: 'Record account-wide Claude statusLine rate limits without printing output',
		category: 'Development',
		reference: ['', 'automation', ['files']],
		usage: {
			examples: [{ arguments: '', note: 'Claude statusLine JSON on stdin; stdout stays empty' }],
		},
	},
	'format:edited': {
		script: 'scripts/hooks/format-edited-cli.ts',
		description: 'Claude Code hook: format the file just edited (reads the tool call on stdin)',
		category: 'Development',
		reference: ['', 'automation', ['files', 'processes']],
		usage: { examples: [{ arguments: '', note: POST_TOOL_USE }] },
	},
	'pretool:guard': {
		script: 'scripts/hooks/pretool-guard-cli.ts',
		description:
			'Claude Code hook: the batch, investigation and rule guards in one process (reads the tool call on stdin)',
		category: 'Development',
		reference: ['', 'automation', ['none']],
		usage: { examples: [{ arguments: '', note: PRE_TOOL_USE }] },
		// **No `tsx_arguments`, deliberately.** The guards read `.env` for their other values, as other
		// commands do through `OPTIONAL_ENV_FILE_FLAGS`; the guard switches themselves come from the
		// launch environment alone (`josh-environment-file.ts`). Each guard it composes loads `.env`
		// through the shared loader on its real hook path instead, so the unit tests never see a
		// developer's `.env`.
	},
	// The hook ledger read per rule (joshuafolkken/kit#6664): which rules refuse, and how often wrongly.
	// `--apply` / `--restore` write the demoted-rules file (joshuafolkken/kit#6591).
	'hook:ledger': {
		script: 'scripts/hooks/hook-ledger-cli.ts',
		is_read_only: true,
		write_flags: ['--apply', '--restore'],
		description:
			'Print Claude Code hook refusals per hook and rule over a period: refusals, the refused call passing unchanged next, and route:interrupt issues naming the rule; list, demote or restore rules that mostly refuse allowed work',
		category: 'Development',
		reference: [
			'--period <days> [--demote [--apply]] | --restore <rule>',
			'maintainer',
			['network', 'files'],
		],
		usage: {
			examples: [
				{ arguments: '--period 7', note: "a 7-day period's refusals per rule" },
				{ arguments: '--period 7 --demote', note: 'rules to demote from blocking to notice' },
				{
					arguments: '--period 7 --demote --apply',
					note: 'record them in .josh/hook-demoted.json',
				},
				{ arguments: '--restore batching', note: 'make a demoted rule block again' },
			],
		},
	},
	// The standing weekly measurement Issue's run (joshuafolkken/kit#9568).
	'measure:weekly': {
		script: 'scripts/measure/measure-weekly-cli.ts',
		is_read_only: false,
		description:
			"Comment the hook ledger's last 7 days beside last week's and the prospects that fell short on the standing weekly measurement issue, then move its start time a week on without closing it",
		category: 'Development',
		reference: ['<issue>', 'automation', ['network', 'files']],
		usage: {
			examples: [
				{ arguments: '9600', note: 'post the weekly comment and re-arm the issue for next week' },
			],
		},
	},
	// Each role's ranked rule lines from the hook ledger, weekly and on demand (joshuafolkken/kit#9871).
	'role:rules': {
		script: 'scripts/rules/role-rules-main.ts',
		is_read_only: false,
		description:
			"Print each role's first refusals and same-agent repeats since the last run and whether the ranked rule files under docs/maintainers/role-rules are stale; --write rewrites them from the hook ledger (kit only)",
		category: 'Development',
		reference: ['', 'automation', ['files']],
		usage: {
			examples: [
				{ arguments: '', note: 'count since the last run and report stale role rule files' },
				{ arguments: '--write', note: "rewrite the role rule files (a regeneration Issue's lane)" },
			],
		},
	},
	'subagent:stop': {
		script: 'scripts/hooks/subagent-stop.ts',
		description:
			'Claude Code SubagentStop hook: refuse a producer report while its worktree has uncommitted changes (reads the SubagentStop payload on stdin)',
		category: 'Development',
		reference: ['', 'automation', ['none']],
		usage: {
			examples: [
				{ arguments: '', note: 'run by the SubagentStop hook, the payload as JSON on stdin' },
			],
		},
	},
	'subagent:model-notice': {
		script: 'scripts/hooks/subagent-model-notice.ts',
		description:
			'Claude Code PostToolUse hook on the Agent tool: hand the main line the subagent name with the model and version that ran (reads the tool call on stdin)',
		category: 'Development',
		reference: ['', 'automation', ['none']],
		usage: { examples: [{ arguments: '', note: POST_TOOL_USE }] },
	},
	'stop:guard': {
		script: 'scripts/hooks/stop-guard.ts',
		description:
			'Claude Code Stop hook: send the hold notify and release the hold itself; block on the rules that need the model (reads the Stop payload on stdin)',
		category: 'Development',
		reference: ['', 'automation', ['none']],
		usage: {
			examples: [
				{ arguments: '', note: 'run by the Stop hook, the stop payload as JSON on stdin' },
			],
		},
		// **No `tsx_arguments`, deliberately**, the same as `pretool:guard` above: this runs at every
		// turn end, so it must stay eligible for in-process dispatch rather than pay a second tsx start.
		// It loads `.env` through the shared `hook-decision.ts` loader.
	},
	'stop:stall-check': {
		script: 'scripts/backlog/backlog-stalled-main.ts',
		description:
			"The Stop hook's backlog stall check, started detached at most once a minute so the stop does not wait on its backlog read; leaves the stall marker on the run stream and prints nothing",
		category: 'Development',
		reference: ['', 'automation', ['none']],
		usage: {
			examples: [{ arguments: '', note: 'started detached by the Stop hook' }],
		},
	},
	'session:lang': {
		script: 'scripts/josh/session-language-main.ts',
		description:
			'Claude Code hook: print a non-default JOSH_SESSION_LANG for the session context, the run:board reply rule while a backlogrun is live, and the run:handoff line for a workflow keyword on a consultation model (otherwise nothing)',
		category: 'Development',
		reference: ['', 'automation', ['files']],
		usage: {
			examples: [{ arguments: '', note: 'run by the UserPromptSubmit hook; `ja` prints nothing' }],
		},
		// **No `tsx_arguments`, deliberately**, the same as `pretool:guard` above: this runs on every
		// `UserPromptSubmit`, so it must stay eligible for in-process dispatch rather than pay a second
		// tsx start each turn. It loads `.env` itself through the shared loader.
	},
	'session:resume': {
		script: 'scripts/hooks/session-resume-main.ts',
		description:
			'Claude Code SessionStart hook (resume): end the session’s no-filing declaration (reads the SessionStart payload on stdin; prints nothing)',
		category: 'Development',
		reference: ['', 'automation', ['files']],
		usage: {
			examples: [{ arguments: '', note: 'run by the SessionStart hook on a resume' }],
		},
	},
	'worktree:seed': {
		script: 'scripts/lane/worktree-seed-main.ts',
		description:
			'Copy the main checkout’s warm gate caches (`.eslintcache`, `.tsbuildinfo`, `.cspellcache`, `.eslintcache.untyped`) into this linked worktree, install its dependencies (`--frozen-lockfile`) and build `dist` (a kit consumer installs only), then print whether `run:board --serve` finds its bundle (best-effort; a producer’s first step)',
		category: 'Development',
		reference: ['', 'automation', ['files']],
		usage: {
			examples: [
				{
					arguments: '',
					note: 'in a fresh `.claude/worktrees/agent-*` worktree; rerun before reporting the board',
				},
			],
		},
	},
	'codex:hook-adapter': {
		script: 'scripts/hooks/codex-hook-adapter.ts',
		description:
			'Codex hook: run the pretool or posttool guard on a Codex payload (reads the tool call on stdin)',
		category: 'Development',
		reference: ['<pretool|posttool>', 'automation', ['none']],
		usage: {
			examples: [
				{ arguments: 'pretool', note: 'a Codex PreToolUse payload on stdin' },
				{ arguments: 'posttool', note: 'a Codex PostToolUse payload on stdin' },
			],
		},
		// The live-source fallback `scripts/hooks/run-hook.sh` derives from the `codex-hook-adapter`
		// bundle name. **No `tsx_arguments`**, the same as `pretool:guard`
		// above: it runs before every guarded Codex call.
	},
}

export { AGENT_HOOK_COMMANDS }
