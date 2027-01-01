import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import { section_reference_resolution } from '#scripts/document/section-reference-fixture'
import { WORKFLOW_COMMANDS } from '#scripts/josh/josh-commands-workflow'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { implementation_authority } from './implementation-authority'
import {
	implementation_authority_fixture,
	type ShellCall,
} from './implementation-authority-fixture'
import { no_filing_declaration } from './no-filing-declaration'

const { DISPATCH, FROZEN_INSTALL, PLAIN, PRODUCER, REFUSED } = implementation_authority_fixture
const { ROOT, RUNTIME_FILE, TIMESTAMP, WORKTREE } = implementation_authority_fixture
const { context_at, declare, prompt_line, shell_at } = implementation_authority_fixture
const { subagent_payload, transcript, under, verdict } = implementation_authority_fixture

afterEach(() => {
	vi.unstubAllEnvs()
})

// joshuafolkken/kit#7761: a no-filing request is built by the production subagent alone.
const NO_FILING = '起票せずにボタンを作って'

// More than `PROMPT_REACH_BYTES` of work after the dispatch, in assistant lines (joshuafolkken/kit#9093).
const BEYOND_REACH_LINES = 5
const LINE_BYTES = 1_048_576

function beyond_reach(): Array<string> {
	const text = 'x'.repeat(LINE_BYTES)
	const line = JSON.stringify({
		type: 'assistant',
		timestamp: TIMESTAMP,
		message: { content: [{ type: 'text', text }] },
	})

	return Array.from({ length: BEYOND_REACH_LINES }, () => line)
}

const OUTSIDE = 'edits only inside a worktree under `.claude/worktrees/`'
const MAIN_DOCUMENT = path.join(ROOT, 'docs', 'guide.md')

function asked(): string {
	return transcript([prompt_line(NO_FILING), DISPATCH])
}

// A `Write` by `unit` under the no-filing prompt, its hook running in `cwd`.
function write_at(cwd: string, file_path: string, unit: object = PRODUCER): string | undefined {
	vi.stubEnv(agent_session_role.KEY, 'scheduler')

	return implementation_authority.reason(
		subagent_payload(asked(), unit, 'Write', file_path),
		context_at(cwd),
	)
}

describe('no-filing production authority', () => {
	it.each(['producer', 'kit:producer'])('allows a %s subagent edit asked for', (agent_type) => {
		expect(verdict(asked(), { ...PRODUCER, agent_type })).toBeUndefined()
	})

	it.each([
		['the main session itself', {}],
		['a main session launched as the producer agent', { agent_type: 'producer' }],
		['a subagent of another type', { agent_id: 'a1', agent_type: 'investigator' }],
		['a producer whose id leaves the launch records', { ...PRODUCER, agent_id: '/../agent-a1' }],
	])('refuses %s on the same prompt', (_name, unit) => {
		expect(verdict(asked(), unit)).toContain(REFUSED)
	})

	it('refuses the producer when the prompt asks for no such thing', () => {
		const plain = transcript([prompt_line(PLAIN), DISPATCH])

		expect(verdict(plain, PRODUCER)).toContain(REFUSED)
	})

	it('keeps refusing the producer’s shell write and a missing transcript', () => {
		const missing = path.join(ROOT, 'no-such-session.jsonl')

		expect(verdict(asked(), PRODUCER, 'Bash')).toContain(REFUSED)
		expect(verdict(missing, PRODUCER)).toContain(REFUSED)
	})
})

// joshuafolkken/kit#8248: the grant is read from the prompt the producer was dispatched under.
describe('no-filing production authority — the dispatching prompt', () => {
	it('keeps the grant when the person prompts again while the producer works', () => {
		const later = transcript([prompt_line(NO_FILING), DISPATCH, prompt_line(PLAIN)])

		expect(verdict(later, PRODUCER, 'Write')).toBeUndefined()
	})

	it('reads the dispatching prompt, not a no-filing prompt sent after it', () => {
		const later = transcript([prompt_line(PLAIN), DISPATCH, prompt_line(NO_FILING)])

		expect(verdict(later, PRODUCER, 'Write')).toContain(REFUSED)
	})

	it.each([
		['no launch record', {}],
		['a launch record naming no call on the transcript', { tool_use_id: 'toolu_other' }],
	])('refuses the producer with %s', (_name, launch) => {
		const unknown = transcript([prompt_line(NO_FILING), DISPATCH], launch)

		expect(verdict(unknown, PRODUCER, 'Write')).toContain(REFUSED)
	})
})

describe('no-filing production authority — a dispatch it cannot trust', () => {
	it.each([
		['broken', '{"toolUseId":'],
		['empty', ''],
		['not an object', 'null'],
		['naming its call by a number', '{"agentType":"producer","toolUseId":1}'],
	])('refuses the producer with a launch record that is %s', (_name, launch) => {
		const unread = asked()
		const session = path.join(path.dirname(unread), path.basename(unread, '.jsonl'))

		writeFileSync(path.join(session, 'subagents', 'agent-a1.meta.json'), launch)
		expect(verdict(unread, PRODUCER, 'Write')).toContain(REFUSED)
	})

	it('grants nothing from a tool result or a hand-back that says no filing', () => {
		const forged = transcript([
			prompt_line(PLAIN),
			prompt_line([{ type: 'tool_result', tool_use_id: 't1', content: NO_FILING }]),
			JSON.stringify({
				type: 'user',
				timestamp: TIMESTAMP,
				origin: { kind: 'task' },
				message: { content: NO_FILING },
			}),
			DISPATCH,
		])

		expect(verdict(forged, PRODUCER)).toContain(REFUSED)
	})
})

// joshuafolkken/kit#9093: the session grows past the prompt reach after the dispatch.
describe('no-filing production authority — a dispatch beyond the tail', () => {
	it('keeps the grant', () => {
		const grown = transcript([prompt_line(NO_FILING), DISPATCH, ...beyond_reach()])

		expect(verdict(grown, PRODUCER, 'Write')).toBeUndefined()
	})

	it('still refuses without a no-filing prompt', () => {
		const grown = transcript([prompt_line(PLAIN), DISPATCH, ...beyond_reach()])

		expect(verdict(grown, PRODUCER, 'Write')).toContain(REFUSED)
	})
})

const { DECLARE } = no_filing_declaration

describe('no-filing production authority — what cannot declare', () => {
	it('grants nothing from the phrase in an assistant turn, tool result, hand-back or summary', () => {
		const forged = transcript([
			prompt_line(PLAIN),
			JSON.stringify({
				type: 'assistant',
				message: { content: [{ type: 'text', text: DECLARE }] },
			}),
			prompt_line([{ type: 'tool_result', tool_use_id: 't1', content: DECLARE }]),
			JSON.stringify({ type: 'user', origin: { kind: 'task' }, message: { content: DECLARE } }),
			JSON.stringify({ type: 'user', isCompactSummary: true, message: { content: DECLARE } }),
			DISPATCH,
		])

		expect(verdict(forged, PRODUCER, 'Write')).toContain(REFUSED)
	})
})

// joshuafolkken/kit#8973: a producer edit in the checkout a run syncs would stall its `main:sync`.
describe('no-filing production authority — the producer’s worktree', () => {
	it('allows an absolute path inside the worktree from the checkout’s directory', () => {
		expect(write_at(ROOT, path.join(WORKTREE, RUNTIME_FILE))).toBeUndefined()
	})

	it.each([
		['a relative path from the main checkout', ROOT, RUNTIME_FILE],
		['an absolute main checkout path from the worktree', WORKTREE, path.join(ROOT, RUNTIME_FILE)],
		['a main checkout document', WORKTREE, MAIN_DOCUMENT],
	])('refuses %s', (_name, cwd, file_path) => {
		expect(write_at(cwd, file_path)).toContain(OUTSIDE)
	})

	it('leaves another subagent’s edit to the runtime check', () => {
		const investigator = { agent_id: 'a1', agent_type: 'investigator' }

		expect(write_at(ROOT, MAIN_DOCUMENT, investigator) ?? '').not.toContain(OUTSIDE)
	})
})

// joshuafolkken/kit#9091: a granted producer checkpoints its own worktree's branch.
const CHECKPOINT = 'pnpm josh git:checkpoint theme "theme colors"'

// The calls a producer-only shell grant must not reach, whatever the command.
function out_of_scope(): Array<[string, Omit<ShellCall, 'command'>]> {
	return [
		['outside a worktree', { transcript_path: asked(), cwd: ROOT }],
		['with no grant', { transcript_path: under(PLAIN) }],
		['from another subagent', { transcript_path: asked(), unit: { agent_id: PRODUCER.agent_id } }],
		['from the main line', { transcript_path: asked(), unit: {} }],
	]
}

describe('no-filing production authority — a checkpoint commit', () => {
	it.each([CHECKPOINT, 'git merge --ff-only wip/theme && git merge main'])(
		'allows `%s` in the producer’s worktree',
		(command) => {
			expect(shell_at({ transcript_path: asked(), command })).toBeUndefined()
		},
	)

	it('allows it under a session declaration', () => {
		const declared = declare(under(PLAIN))

		expect(shell_at({ transcript_path: declared, command: CHECKPOINT })).toBeUndefined()
	})

	it.each([
		['a raw checkpoint commit', 'git add -A && git commit -m "WIP checkpoint: x"'],
		['a raw branch move', 'git branch -f wip/theme HEAD'],
		['a push', `${CHECKPOINT} && git push`],
		['a pull request', 'gh pr create --fill'],
		['another tree', 'git -C ../other merge main'],
		['a `cd` beside it', `cd .. && ${CHECKPOINT}`],
		['a branch delete', 'git branch -D wip/theme'],
	])('refuses the shell call with %s', (_name, command) => {
		expect(shell_at({ transcript_path: asked(), command })).toContain(REFUSED)
	})

	it.each(out_of_scope())('refuses the checkpoint %s', (_name, call) => {
		expect(shell_at({ command: CHECKPOINT, ...call })).toContain(REFUSED)
	})
})

// A refused git write in a granted producer's worktree names the routes that pass.
const GIT_ROUTE = '`pnpm josh wip:finish <name>`, which merges it'
const MERGE_ELSEWHERE = `git -C ${WORKTREE} merge wip/theme`
const RAW_FETCH = 'git fetch origin main'

describe('no-filing production authority — a refused git write names the route', () => {
	it.each([MERGE_ELSEWHERE, RAW_FETCH, `cd ${WORKTREE} && git merge main`])(
		'names the route for `%s`',
		(command) => {
			const refusal = shell_at({ transcript_path: asked(), command })

			expect(refusal).toContain(REFUSED)
			expect(refusal).toContain(GIT_ROUTE)
			expect(refusal).not.toContain('`git merge <branch>`')
			expect(refusal).toContain('`pnpm josh git:checkpoint <name> "<what>"`')
			expect(refusal).toContain('`--merge <other>`')
		},
	)

	it.each(out_of_scope())('does not name it %s', (_name, call) => {
		expect(shell_at({ command: MERGE_ELSEWHERE, ...call })).not.toContain(GIT_ROUTE)
	})

	it('does not name it for a refusal that is not git', () => {
		const refusal = shell_at({ transcript_path: asked(), command: 'rm -rf src' })

		expect(refusal).toContain(REFUSED)
		expect(refusal).not.toContain(GIT_ROUTE)
	})

	it('names a command josh has', () => {
		expect(WORKFLOW_COMMANDS).toHaveProperty(['main:merge'])
	})
})

// A refused checkpoint names the segment that kept the refusal, not the chain.
describe('no-filing production authority — a refused checkpoint names its blocking segment', () => {
	it('names the `cd` beside a chained checkpoint and keeps the route', () => {
		const command = `${CHECKPOINT} 2>&1 | tail -5; cd /tmp`
		const refusal = shell_at({ transcript_path: asked(), command })

		expect(refusal).toContain(REFUSED)
		expect(refusal).toContain(
			'The checkpoint itself passes; `cd /tmp` beside it keeps the refusal.',
		)
		expect(refusal).toContain(GIT_ROUTE)
		expect(refusal).toContain('as its own Bash call from its worktree cwd')
	})

	it('names nothing when no segment is the checkpoint', () => {
		const refusal = shell_at({ transcript_path: asked(), command: RAW_FETCH })

		expect(refusal).not.toContain('The checkpoint itself passes')
	})
})

// joshuafolkken/kit#9382: the refusal names the missing grant and the way through.
const GRANT_MISSING = 'Grant missing'

describe('no-filing production authority — the refusal names the missing grant', () => {
	it('names the missing grant when only the grant is missing', () => {
		const refusal = shell_at({ transcript_path: under(PLAIN), command: CHECKPOINT })

		expect(refusal).toContain(REFUSED)
		expect(refusal).toContain(GRANT_MISSING)
		expect(refusal).toContain('「このセッションは起票せずに」')
		// The hook reads the English phrases too, so the hint names them.
		expect(refusal).toContain('"do not file"')
		expect(refusal).toContain('"no filing in this session"')
		expect(refusal).toContain('dispatched again')
	})

	// The hook reads the person's prompt before the dispatch, never the brief: the text says so.
	it('names the person’s prompt as what is read, not the brief', () => {
		const refusal = shell_at({ transcript_path: under(PLAIN), command: CHECKPOINT })

		expect(refusal).toContain('the person’s own prompt before this producer’s dispatch')
		expect(refusal).toContain('reads neither the brief nor the dispatch prompt')
	})

	// joshuafolkken/kit#9561: the grant rule is left to its procedure, so the pointer must resolve.
	it('points at a procedure section that exists', () => {
		const { GRANT_MISSING: text } = implementation_authority

		expect(text).toContain('`prompts/collaboration-workflow/no-filing.md` →')
		expect(section_reference_resolution.broken_section_references(text)).toStrictEqual([])
	})

	it('does not name the grant when the call is outside a worktree', () => {
		const refusal = shell_at({ transcript_path: asked(), cwd: ROOT, command: CHECKPOINT })

		expect(refusal).not.toContain(GRANT_MISSING)
	})
})

// joshuafolkken/kit#9195: a granted producer installs its worktree's locked dependencies.
const DEPENDENCY_CHANGE = '`install`, a dependency change'
const ADD_OTHER = 'pnpm add zod'
const PLAIN_INSTALL = 'pnpm install'

// An allowed command with another command around it.
function compound(command: string): Array<[string, string]> {
	return [
		['a chained write', `${command} && printf x > package.json`],
		['a substitution', `${command} $(printf x > package.json)`],
		['a `cd` before it', `cd .. && ${command}`],
	]
}

describe('no-filing production authority — a frozen install', () => {
	it.each([FROZEN_INSTALL, `  pnpm  install   --frozen-lockfile `])(
		'allows the frozen install `%s` in the producer’s worktree',
		(command) => {
			expect(shell_at({ transcript_path: asked(), command })).toBeUndefined()
		},
	)

	it.each([
		['a plain install', PLAIN_INSTALL],
		['an unfrozen install', 'pnpm install --no-frozen-lockfile'],
		['a lockfile fix', 'pnpm install --frozen-lockfile --fix-lockfile'],
		['an added dependency', ADD_OTHER],
		['an update', 'pnpm update'],
		...compound(FROZEN_INSTALL),
		['a line break inside it', 'pnpm install\n--frozen-lockfile'],
	])('refuses the shell install with %s', (_name, command) => {
		expect(shell_at({ transcript_path: asked(), command })).toContain(REFUSED)
	})

	it.each(out_of_scope())('refuses the install %s', (_name, call) => {
		expect(shell_at({ command: FROZEN_INSTALL, ...call })).toContain(DEPENDENCY_CHANGE)
	})
})

// joshuafolkken/kit#9280: the call a producer stopped on, refused without naming the form that passes.
const LOGGED_INSTALL = `${FROZEN_INSTALL} > .josh/tmp/scratch/install.log 2>&1; echo exit $?; tail -6 .josh/tmp/scratch/install.log`
const INSTALL_ALONE = `\`${FROZEN_INSTALL}\` as the whole command`

describe('no-filing production authority — a refused install', () => {
	it.each([LOGGED_INSTALL, PLAIN_INSTALL])('names the form that passes on `%s`', (command) => {
		const refusal = shell_at({ transcript_path: asked(), command })

		expect(refusal).toContain(DEPENDENCY_CHANGE)
		expect(refusal).toContain(INSTALL_ALONE)
	})

	it('leaves another dependency change without the install form', () => {
		const refusal = shell_at({ transcript_path: asked(), command: ADD_OTHER })

		expect(refusal).toContain(REFUSED)
		expect(refusal).not.toContain(INSTALL_ALONE)
	})

	it.each(out_of_scope())('does not offer the install %s', (_name, call) => {
		const refusal = shell_at({ command: LOGGED_INSTALL, ...call })

		expect(refusal).toContain(REFUSED)
		expect(refusal).not.toContain(INSTALL_ALONE)
	})
})

// joshuafolkken/kit#9217: a granted producer adds only what the person approved by name.
const ADD_CHANGE = '`add`, a dependency change'
const APPROVAL = `${no_filing_declaration.APPROVE}: ws @xterm/xterm`
const ADD = 'pnpm add ws'

function approved(): string {
	return declare(asked(), APPROVAL)
}

describe('no-filing production authority — an approved dependency', () => {
	it.each([
		ADD,
		'pnpm add -D ws @xterm/xterm',
		'pnpm add --save-dev @xterm/xterm@^5.5.0',
		'  pnpm  add  ws@latest ',
	])('allows the approved add `%s`', (command) => {
		expect(shell_at({ transcript_path: approved(), command })).toBeUndefined()
	})

	it.each([
		['another name', ADD_OTHER],
		['another name beside an approved one', 'pnpm add ws zod'],
		['another scope', 'pnpm add @other/xterm'],
		['an alias under the approved name', 'pnpm add ws@npm:zod'],
		['a URL under the approved name', 'pnpm add ws@https://example.com/ws.tgz'],
		['a local archive under the approved name', 'pnpm add ws@1.tgz'],
		['a local directory under the approved name', 'pnpm add ws@..'],
		['another flag', 'pnpm add -g ws'],
		['a pipe', `${ADD} | tee log`],
		...compound(ADD),
		['a second line', `${ADD}\n${ADD_OTHER}`],
	])('refuses the add with %s', (_name, command) => {
		expect(shell_at({ transcript_path: approved(), command })).toContain(REFUSED)
	})
})

describe('no-filing production authority — who approves a dependency', () => {
	const command = ADD

	it('refuses the add without an approval', () => {
		expect(shell_at({ transcript_path: asked(), command })).toContain(ADD_CHANGE)
	})

	it('refuses the add when only the dispatching brief carries the approval', () => {
		const brief = JSON.stringify({
			type: 'assistant',
			timestamp: TIMESTAMP,
			message: { content: [{ type: 'text', text: APPROVAL }] },
		})
		const transcript_path = transcript([prompt_line(NO_FILING), brief, DISPATCH])

		expect(shell_at({ transcript_path, command })).toContain(ADD_CHANGE)
	})

	it('refuses the approved add of the consultation session itself', () => {
		expect(shell_at({ transcript_path: approved(), command, unit: {} })).toContain(ADD_CHANGE)
	})

	it('refuses the approved add outside a worktree', () => {
		expect(shell_at({ transcript_path: approved(), command, cwd: ROOT })).toContain(ADD_CHANGE)
	})
})
