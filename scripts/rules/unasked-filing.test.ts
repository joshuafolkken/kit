import { randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { agent_headless } from '#scripts/agent/agent-headless'
import { git_common_directory } from '#scripts/git/git-common-directory'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { run_board_read_fixture } from '#scripts/run/board/run-board-read-fixture'
import { run_carry } from '#scripts/run/carry/run-carry'
import { run_headless } from '#scripts/run/headless/run-headless'
import { transcript_tail } from '#scripts/time-runtime/transcript-tail'
import { hook_context_fixture } from '#tools/hooks/hook-context-fixture'
import { temporary_directory } from '#tools/test/temporary-directory'
import { time_transcript_fixture } from '#tools/time/time-transcript-fixture'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { delivered_rules } from './delivered-rules'
import { last_prompt } from './last-prompt'
import { unasked_filing } from './unasked-filing'

// joshuafolkken/kit#7293: a consultation session filed an Issue the person never asked for. The row
// refuses an interactive `issue:file` unless the person's last prompt asks for filing, and stays silent
// for every unattended run.

const FILING_CALL = {
	name: 'Bash',
	input: { command: 'pnpm josh issue:file "Title" --body-file b.md' },
}
const CHECK_CALL = { name: 'Bash', input: { command: 'pnpm josh issue:file "Title" --check' } }
const make_directory = temporary_directory('suite')
const WORK_DIRECTORY = make_directory('unasked-filing-')
const INTERACTIVE = hook_context_fixture.of(WORK_DIRECTORY, {})

const OWNER_PID = 4242
const { TAIL_BYTES, read_tail } = transcript_tail
const TIMESTAMP = '2026-11-11T00:00:00.000Z'

const PROPOSAL_REPLY = 'この不具合を Issue として起票しますか？'
const OTHER_REPLY = 'テストを追加しました。続けますか？'

function bash_call(command: string): { name: string; input: { command: string } } {
	return { name: 'Bash', input: { command } }
}

function reply_line(text: string): string {
	return JSON.stringify({
		type: 'assistant',
		message: { role: 'assistant', content: [{ type: 'text', text }] },
	})
}

function prompt_line(content: string, is_meta = false): string {
	return JSON.stringify({
		type: 'user',
		isMeta: is_meta,
		timestamp: TIMESTAMP,
		message: { role: 'user', content },
	})
}

// A `user` line with the `origin` the harness stamps (`human` for the person's own prompt).
function origin_line(content: unknown, kind: string | undefined): string {
	const origin = kind === undefined ? undefined : { kind }

	return JSON.stringify({
		type: 'user',
		timestamp: TIMESTAMP,
		origin,
		message: { role: 'user', content },
	})
}

// A run whose transcript is missing, so only the tail is read.
const TAIL_ONLY = { transcript: '', now_ms: 0, context: INTERACTIVE }

function is_tail_satisfied(tail: string): boolean {
	return unasked_filing.ROW.already_satisfied(tail, FILING_CALL, TAIL_ONLY)
}

// A tail of the model's reply (when given) followed by the person's prompt.
function is_satisfied(content: string, reply = ''): boolean {
	return is_tail_satisfied([reply_line(reply), prompt_line(content)].join('\n'))
}

afterEach(() => {
	vi.restoreAllMocks()
})

// joshuafolkken/kit#8171: publishing an epic's prepared children creates no Issue.
describe('unasked_filing.is_unasked_filing — --publish', () => {
	it('stays silent on --publish, which files nothing', () => {
		const call = bash_call('pnpm josh issue:file --publish 8169')

		expect(unasked_filing.is_unasked_filing(call, INTERACTIVE)).toBe(false)
	})

	it.each([
		['a title spelling --publish', 'pnpm josh issue:file "Fix --publish" --body-file b.md'],
		[
			'a publish chained before a real filing',
			'pnpm josh issue:file --publish 8169 && pnpm josh issue:file "T" --body-file b.md',
		],
	])('still fires on %s', (_name, command) => {
		expect(unasked_filing.is_unasked_filing(bash_call(command), INTERACTIVE)).toBe(true)
	})
})

describe('unasked_filing.is_unasked_filing', () => {
	it('fires on an interactive session’s issue:file', () => {
		expect(unasked_filing.is_unasked_filing(FILING_CALL, INTERACTIVE)).toBe(true)
	})

	it('stays silent on --check, which files nothing', () => {
		expect(unasked_filing.is_unasked_filing(CHECK_CALL, INTERACTIVE)).toBe(false)
	})

	it.each([
		['a title spelling --check', 'pnpm josh issue:file "Drop --check flag" --body-file b.md'],
		[
			'a checked filing chained before a real one',
			'pnpm josh issue:file "T" --check && pnpm josh issue:file "T" --body-file b.md',
		],
	])('fires on %s', (_name, command) => {
		expect(unasked_filing.is_unasked_filing(bash_call(command), INTERACTIVE)).toBe(true)
	})

	it.each([
		['a kit-launched headless session', agent_headless.environment()],
		['the headless backlogrun parent', run_headless.environment()],
		['a dispatched lane child', lane_child_marker.env_for('7293')],
	])('stays silent in %s', (_name, environment) => {
		const context = hook_context_fixture.of(WORK_DIRECTORY, environment)

		expect(unasked_filing.is_unasked_filing(FILING_CALL, context)).toBe(false)
	})

	it('stays silent in the session that drives a live backlogrun', () => {
		const carry = { ...run_board_read_fixture.CARRY, owner_pid: OWNER_PID }

		vi.spyOn(git_common_directory, 'repository').mockReturnValue(WORK_DIRECTORY)
		vi.spyOn(run_carry, 'read_carry').mockReturnValue({ kind: 'carried', carry })
		const owner = { ...INTERACTIVE, ancestry: (): ReadonlySet<number> => new Set([OWNER_PID]) }

		expect(unasked_filing.is_unasked_filing(FILING_CALL, owner)).toBe(false)
	})
})

// joshuafolkken/kit#9845: a consultation main line handed `kickoff new` off on a prompt asking only to
// record a note.
describe('unasked_filing.is_unasked_filing — run:handoff new', () => {
	it.each([
		'pnpm josh run:handoff kickoff new --brief-file /tmp/b.md',
		'pnpm josh run:handoff fullrun new --brief-file /tmp/new-brief.md',
	])('fires on the handoff %s', (command) => {
		expect(unasked_filing.is_unasked_filing(bash_call(command), INTERACTIVE)).toBe(true)
	})

	it.each([
		'pnpm josh run:handoff fullrun 12 --brief-file /tmp/new-brief.md',
		'pnpm josh run:handoff brief-path',
		'echo "pnpm josh run:handoff kickoff new"',
	])('stays silent on %s', (command) => {
		expect(unasked_filing.is_unasked_filing(bash_call(command), INTERACTIVE)).toBe(false)
	})

	it('holds on a prompt asking to record, not to file', () => {
		expect(is_satisfied('エージェント指示に記録しておいて')).toBe(false)
	})
})

describe('unasked_filing.ROW.already_satisfied', () => {
	it.each([
		'これを起票して',
		'Issue にして',
		'please file an issue for it',
		'kickoff new',
		'/fullrun #12',
		'halfrun new',
		'prrun new',
		// joshuafolkken/kit#9871: the on-demand `role:rules` run files its refusal-text fixes.
		'差し戻しを直して',
		'role:rules を回して',
	])('stands down when the person asked: %s', (content) => {
		expect(is_satisfied(content)).toBe(true)
	})

	it.each(['リリース不具合の原因を調べて', 'read the file and explain', ''])(
		'holds when the person did not ask: %s',
		(content) => {
			expect(is_satisfied(content)).toBe(false)
		},
	)
})

// Claude Code's compaction summary is a `user` line with no `isMeta` and no `origin`: it is not the
// person's prompt, so the request before it still stands (`last-prompt.ts`).
describe('unasked_filing.ROW.already_satisfied — across a compaction summary', () => {
	const SUMMARY = JSON.stringify({
		type: 'user',
		isCompactSummary: true,
		isVisibleInTranscriptOnly: true,
		timestamp: TIMESTAMP,
		message: {
			role: 'user',
			content: 'This session is being continued from a previous conversation.',
		},
	})

	it('reads the request before the summary', () => {
		expect(is_tail_satisfied([prompt_line('これを起票して'), SUMMARY].join('\n'))).toBe(true)
	})

	it('holds when the prompt before the summary asked for none', () => {
		expect(is_tail_satisfied([prompt_line('read the file'), SUMMARY].join('\n'))).toBe(false)
	})
})

describe('unasked_filing — a negated filing phrase', () => {
	it.each([
		'起票せずにREADMEを直して',
		'起票しないで直して',
		'起票なしで直して',
		'Issue にせず直して',
		'fix it without filing an issue',
		'don’t file an issue, just fix it',
		'do not file it',
	])('holds when the person asked for no filing: %s', (content) => {
		expect(is_satisfied(content)).toBe(false)
		expect(unasked_filing.is_no_filing(content)).toBe(true)
	})

	it.each(['起票しない方がいい？', 'このセッションでは起票しない方がいい？'])(
		'grants nothing for the question %s',
		(content) => {
			expect(unasked_filing.is_no_filing(content)).toBe(false)
		},
	)

	it('stands down when a positive instruction remains beside the negated one', () => {
		expect(is_satisfied('A は起票せず、B は起票して')).toBe(true)
	})

	it.each(['この不具合を起票して', 'ログの原因を調べて'])(
		'finds no negated phrase in: %s',
		(content) => {
			expect(unasked_filing.is_no_filing(content)).toBe(false)
		},
	)

	// Full-width, as the declaration hook reads it (NFKC).
	// cspell:disable-next-line
	it('reads the full-width ｎｏ ｆｉｌｉｎｇ as a no-filing request', () => {
		// cspell:disable-next-line
		expect(unasked_filing.is_no_filing('ｎｏ ｆｉｌｉｎｇ， ｊｕｓｔ ｆｉｘ ｉｔ')).toBe(true)
	})

	it('ignores a quoted negated phrase', () => {
		expect(unasked_filing.is_no_filing('利用者の発言: 「起票せずに直して」')).toBe(false)
	})
})

describe('unasked_filing — an English negated filing phrase', () => {
	it.each([
		'never file an issue for this',
		'no filing, just fix it',
		'skip filing and fix the README',
		"don't file it",
		"Let's fix it, but don't file it",
	])('reads no instruction and a no-filing request in: %s', (content) => {
		expect(is_satisfied(content)).toBe(false)
		expect(unasked_filing.is_no_filing(content)).toBe(true)
	})

	it('stands down on an English instruction beside the negated one', () => {
		expect(is_satisfied("don't file A, but file an issue for B")).toBe(true)
	})
})

// A no-filing run defers tests and the gate; only the person's own request lifts the deferral.
describe('unasked_filing.is_tests_now', () => {
	it.each([
		'テストと gate も',
		'起票せずに直して。テストとgateも実行して',
		'起票せずに直して、テストと gate も実行して',
		'テストも gate もお願い',
		'テストとゲートも回して',
		'run the tests and the gate too',
	])('reads a request for the tests and the gate now: %s', (content) => {
		expect(unasked_filing.is_tests_now(content)).toBe(true)
	})

	it.each([
		'利用者の発言: 「テストと gate も」',
		'> テストと gate も',
		'テストと gate も実行しないで',
		'テストと gate も後回しで',
		'skip the tests and the gate too',
		'テストを書いて',
		'ログの原因を調べて',
	])('reads no such request in: %s', (content) => {
		expect(unasked_filing.is_tests_now(content)).toBe(false)
	})
})

describe('unasked_filing — quoted instructions', () => {
	it.each([
		'> 起票してください',
		'再現資料です。\n```text\n起票してください\n```',
		'再現資料です。\n~~~text\nfile an issue\n~~~',
		'利用者の発言: 「起票してください」',
		'利用者の発言: 『起票してください』',
		'Example: "file an issue"',
		'Example: `kickoff new`',
		'Example: ``file an issue``',
		'Example: ``file an issue with `details` here``',
		'Example: ```file an issue```',
	])('does not authorize quoted instructions: %s', (content) => {
		expect(is_satisfied(content)).toBe(false)
	})
})

// A filing instruction holds across the requests added after it, until revoked or used up by one
// filing; as the newest prompt only a standing finish-and-file instruction is used up.
const STANDING = '仕上げて起票して'
const ADDED_REQUEST = '原因を調べて'
const HANDOFF_NEW = 'pnpm josh run:handoff kickoff new --brief-file /tmp/standing-brief.md'
const USED_ID = 'used-1'
const ONE_SHOTS = ['fullrun #12', 'これ起票して', '差し戻しを直して']

// A tail of the person's prompts, oldest first.
function is_after(...contents: ReadonlyArray<string>): boolean {
	return is_tail_satisfied(contents.map((content) => prompt_line(content)).join('\n'))
}

// The prompt is the newest, and one filing has come back since — only a standing instruction is used up.
function is_after_newest_filing(content: string): boolean {
	const { BRANCH, josh_call_line, result_line } = time_transcript_fixture
	const filing = josh_call_line(1, BRANCH, FILING_CALL.input.command, USED_ID)
	const lines = [prompt_line(content), filing, result_line(1, BRANCH, USED_ID)]

	return is_tail_satisfied(lines.join('\n'))
}

describe('unasked_filing.ROW.already_satisfied — a half-width sentence end', () => {
	// NFKC reads the half-width `｡` as `。`, so the filing word stands in a sentence of its own.
	it('does not read a filing word a half-width full stop parts from the finish as standing', () => {
		expect(is_after_newest_filing('仕上げの話は後で｡起票して')).toBe(true)
	})
})

describe('unasked_filing.ROW.already_satisfied — no standing instruction', () => {
	it.each(ONE_SHOTS)(
		'is not used up by a filing while the one-shot %s is the newest prompt',
		(content) => {
			expect(is_after_newest_filing(content)).toBe(true)
		},
	)

	it.each([
		'仕上げたら起票する？',
		'仕上げて起票しますか',
		'仕上げて起票した',
		'仕上げて起票してた',
		'仕上げたら起票してどう思う',
		'終わったら起票していいですか',
		'仕上げたら起票してもいいかな',
		'終わったら起票して、いいですか？',
		'仕上げたら起票して、っていう運用でいい？',
		'終わったら起票して、いいですか',
		'仕上げたら起票してって言ったっけ',
		'終わったら起票してだっけ',
	])('does not read the mention %s as a standing instruction', (content) => {
		expect(is_after_newest_filing(content)).toBe(true)
	})
})

// joshuafolkken/kit#10010: a one-shot instruction stays valid past a later unrelated prompt.
const INSTRUCTION = '20 起票'
const UNRELATED = '8-1 a'
const NOT_CARRIED = [
	'起票する？',
	'これ起票すべきか',
	'これも起票だっけ',
	'仕上げて起票した',
	'昨日起票しました',
]

// A message the person sent mid-turn, as the harness records it (`last-prompt.ts` → `queued_prompt`).
function queued_line(prompt: string): string {
	const attachment = { type: 'queued_command', prompt, origin: { kind: 'human' } }

	return JSON.stringify({ type: 'attachment', timestamp: TIMESTAMP, attachment })
}

describe('unasked_filing.ROW.already_satisfied — a one-shot instruction before an unrelated prompt', () => {
	const { BRANCH, josh_call_line, result_line } = time_transcript_fixture

	function filed_once(): ReadonlyArray<string> {
		return [josh_call_line(1, BRANCH, HANDOFF_NEW, USED_ID), result_line(1, BRANCH, USED_ID)]
	}

	it.each([INSTRUCTION, ...ONE_SHOTS])('carries %s past an unrelated prompt', (content) => {
		expect(is_after(content, UNRELATED)).toBe(true)
	})

	it('carries an instruction sent mid-turn past an unrelated prompt', () => {
		const lines = [queued_line(INSTRUCTION), prompt_line(UNRELATED)]

		expect(is_tail_satisfied(lines.join('\n'))).toBe(true)
	})

	it('holds a second filing once the instruction has filed once', () => {
		const lines = [queued_line(INSTRUCTION), prompt_line(UNRELATED), ...filed_once()]

		expect(is_tail_satisfied(lines.join('\n'))).toBe(false)
	})

	it.each(['起票は不要', '起票は取り消して'])(
		'holds once %s revokes the one-shot instruction',
		(revoke) => {
			expect(is_after(INSTRUCTION, revoke)).toBe(false)
			expect(is_after(INSTRUCTION, revoke, UNRELATED)).toBe(false)
		},
	)

	it.each(NOT_CARRIED)('does not carry the question or past-tense mention %s', (content) => {
		expect(is_after(content, UNRELATED)).toBe(false)
	})

	it('holds a filing in a session with no instruction', () => {
		expect(is_after(ADDED_REQUEST, UNRELATED)).toBe(false)
	})
})

describe('unasked_filing.ROW.already_satisfied — a standing finish-and-file instruction', () => {
	it.each([
		'起票せずに直して',
		'起票しないで直して',
		'README の誤字も直して',
		'サーバーを止めて',
		'起票の前にサーバーを止めて',
	])('stands down after the added request %s', (content) => {
		expect(is_after(STANDING, content)).toBe(true)
	})

	it.each([
		'終わったら起票して',
		'全部対応してから、仕上げて起票してください',
		'仕上げて起票すること',
		'全部終わったら仕上げて起票して、1件でいい',
		'これ直せる？仕上げたら起票して',
		'見てもらえますか、終わったら起票して',
		'これ終わった？終わったら起票して',
		'終わったら起票してください、急ぎですから',
		'終わったら起票して、すぐ見ますから',
	])('carries %s across an added request', (content) => {
		expect(is_after(content, ADDED_REQUEST)).toBe(true)
	})

	it('stands down when a filing word is left beside a revoke', () => {
		expect(is_satisfied('仕上げは不要、すぐ起票して')).toBe(true)
	})

	it('stands down on a standing instruction given again after a revoke', () => {
		expect(is_after(STANDING, '起票はやめて', `全部対応してから、${STANDING}ください`)).toBe(true)
	})
})

describe('unasked_filing.ROW.already_satisfied — a revoked standing instruction', () => {
	it.each([
		'起票はやめて',
		'仕上げは中止',
		'起票しないで',
		'起票しないでね',
		'起票しないでおいて',
		'このセッションは起票せずに進めて',
		'don’t file them',
		'cancel the filing',
		'this session: no filing',
		'no filing for this session.',
		'don’t file in this session',
		// Full-width, as the declaration hook records it (NFKC).
		// cspell:disable-next-line
		'ｎｏ ｆｉｌｉｎｇ ｉｎ ｔｈｉｓ ｓｅｓｓｉｏｎ',
	])('holds once %s revokes it', (revoke) => {
		expect(is_after(STANDING, revoke)).toBe(false)
		expect(is_after(STANDING, revoke, ADDED_REQUEST)).toBe(false)
	})
})

// One filing files every open item, so the first one after the instruction uses it up.
describe('unasked_filing.ROW.already_satisfied — a used-up standing instruction', () => {
	const FILING_ID = 'filing-1'
	const { BRANCH, josh_call_line, result_line, error_result_line } = time_transcript_fixture
	const FILING = josh_call_line(1, BRANCH, FILING_CALL.input.command, FILING_ID)

	function is_after_filing(result: ReadonlyArray<string>): boolean {
		const lines = [prompt_line(STANDING), prompt_line(ADDED_REQUEST), FILING, ...result]

		return is_tail_satisfied(lines.join('\n'))
	}

	it('holds a second filing once one has come back', () => {
		expect(is_after_filing([result_line(1, BRANCH, FILING_ID)])).toBe(false)
	})

	it('stands down while the first filing is still in hand', () => {
		expect(is_after_filing([])).toBe(true)
	})

	it('stands down after a filing that failed', () => {
		expect(is_after_filing([error_result_line(1, BRANCH, FILING_ID)])).toBe(true)
	})

	it('holds a second filing once a kickoff hand-off filed', () => {
		const handoff = josh_call_line(1, BRANCH, HANDOFF_NEW, FILING_ID)
		const lines = [prompt_line(STANDING), handoff, result_line(1, BRANCH, FILING_ID)]

		expect(is_tail_satisfied(lines.join('\n'))).toBe(false)
	})

	it('holds a second filing when the instruction is the newest prompt', () => {
		const lines = [prompt_line(STANDING), FILING, result_line(1, BRANCH, FILING_ID)]

		expect(is_tail_satisfied(lines.join('\n'))).toBe(false)
	})
})

describe('unasked_filing.ROW.already_satisfied — a standing instruction off the turn', () => {
	it('stands down on a hand-back-opened turn after the instruction', () => {
		const hand_back = origin_line('<subagent-report>done</subagent-report>', 'peer')
		const tail = [origin_line('仕上げたら起票して', 'human'), hand_back].join('\n')

		expect(is_tail_satisfied(tail)).toBe(true)
	})

	it('reads an instruction older than the tail inside the reach', () => {
		const transcript = path.join(WORK_DIRECTORY, `${randomUUID()}.jsonl`)
		const large_read = reply_line('x'.repeat(TAIL_BYTES))
		const lines = [prompt_line(STANDING), large_read, prompt_line(ADDED_REQUEST)]

		writeFileSync(transcript, lines.join('\n'))
		const run = { ...TAIL_ONLY, transcript }

		expect(unasked_filing.ROW.already_satisfied(read_tail(transcript), FILING_CALL, run)).toBe(true)
	})
})

describe('unasked_filing.ROW.already_satisfied — a yes to a proposal', () => {
	it.each(['はい', 'お願いします', 'yes', 'OK'])(
		'stands down on a yes to a proposed Issue: %s',
		(content) => {
			expect(is_satisfied(content, PROPOSAL_REPLY)).toBe(true)
		},
	)

	it.each([OTHER_REPLY, 'No issues found; shall I commit?', '起票は不要です。続けますか？'])(
		'holds on a yes to a reply that proposes no Issue: %s',
		(reply) => {
			expect(is_satisfied('ok', reply)).toBe(false)
		},
	)

	it('anchors on the person’s yes, past a skill body the harness wrote after it', () => {
		const tail = [
			reply_line(PROPOSAL_REPLY),
			prompt_line('はい'),
			reply_line('Loading the skill.'),
			prompt_line('skill body', true),
		].join('\n')

		expect(is_tail_satisfied(tail)).toBe(true)
	})
})

// joshuafolkken/kit#7781: a large read after the person's filing prompt pushed it off the hook's tail,
// and the instructed filing was refused.
describe('unasked_filing.ROW.already_satisfied — a prompt off the tail', () => {
	const HUMAN_PROMPT = origin_line([{ type: 'text', text: '起票して' }], 'human')
	const NOTICE = origin_line('<task-notification>done</task-notification>', 'task-notification')
	const LARGE_READ = origin_line(
		[{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'x'.repeat(TAIL_BYTES) }],
		undefined,
	)

	// The transcript on disk ends in the large read; the guard is handed its default tail.
	function is_asked_after_read(lines: ReadonlyArray<string>): boolean {
		const transcript = path.join(WORK_DIRECTORY, `${randomUUID()}.jsonl`)

		writeFileSync(transcript, [...lines, LARGE_READ, reply_line('Filing it.')].join('\n'))
		const run = { ...TAIL_ONLY, transcript }

		return unasked_filing.ROW.already_satisfied(read_tail(transcript), FILING_CALL, run)
	}

	it('stands down on the person’s prompt a large read pushed off the tail', () => {
		expect(is_asked_after_read([reply_line(OTHER_REPLY), HUMAN_PROMPT])).toBe(true)
	})

	it('stands down when a task notification sits just before the prompt', () => {
		expect(is_asked_after_read([NOTICE, HUMAN_PROMPT])).toBe(true)
	})

	it('stands down on a yes to a proposal a large read pushed off the tail', () => {
		const yes = origin_line('はい', 'human')

		expect(is_asked_after_read([reply_line(PROPOSAL_REPLY), yes])).toBe(true)
	})

	it('holds when no prompt of the person’s is in a transcript the read covers whole', () => {
		expect(is_asked_after_read([NOTICE, reply_line(OTHER_REPLY)])).toBe(false)
	})

	// #9445: in a transcript longer than the reach a prompt not found is unknown, and a long run's lawful
	// filing passes, as the `unordered-stop` row passes a stop.
	it('stands down when the transcript is longer than the reach and shows no prompt', () => {
		const filler = reply_line('x'.repeat(last_prompt.prompt_reach_bytes))

		expect(is_asked_after_read([NOTICE, filler])).toBe(true)
	})

	it('holds on a prompt within the reach that asks no filing', () => {
		const question = origin_line('原因を調べて', 'human')

		expect(is_asked_after_read([question])).toBe(false)
	})
})

// joshuafolkken/kit#9976: a task notification sharing the prompt with the person's decision-table answer
// hid the answer, and the filing was refused.
const TABLE_HEADER =
	'| 番号 | 何の話か | 今の状態 | 選択肢 | 推奨と理由（運用） | 選んだ場合の作業 |'
const TABLE_RULE = '| --- | --- | --- | --- | --- | --- |'

describe('unasked_filing.ROW.already_satisfied — a table answer beside a task notification', () => {
	const TABLE_REPLY = [
		'判断をお願いします。',
		'',
		TABLE_HEADER,
		TABLE_RULE,
		'| 5 | 遅いテスト | 未調査 | a: 調べる / b: 見送る | a — 原因が要る | a: 調査する。起票: あり / b: 起票: なし |',
		'| 6 | 遅い起動 | 未調査 | a: 調べる / b: 見送る | a — 原因が要る | a: 調査する。起票: あり / b: 起票: なし |',
	].join('\n')
	const NOTICE_BLOCK = '<task-notification>\ntask b1 done\n</task-notification>\n'

	it('stands down on the answer that follows the notification block', () => {
		expect(is_satisfied(`${NOTICE_BLOCK}5,6 推奨で`, TABLE_REPLY)).toBe(true)
	})

	// joshuafolkken/kit#10004: filing is read from the fixed mark only; a cell that names filing in prose
	// without the mark fails closed.
	it('holds on a work cell that names filing without the fixed mark', () => {
		const prose_reply = TABLE_REPLY.replaceAll('調査する。起票: あり', '調査してから起票')

		expect(is_satisfied('5 推奨で', prose_reply)).toBe(false)
	})

	it('stands down on a mark written with a full-width colon', () => {
		const full_width_reply = TABLE_REPLY.replaceAll('起票: あり', '起票：あり')

		expect(is_satisfied('5 推奨で', full_width_reply)).toBe(true)
	})

	it('holds on an answer that picks the option marked with no filing', () => {
		expect(is_satisfied('5 b', TABLE_REPLY)).toBe(false)
	})

	it('holds when the sentence after the notification block asks no filing', () => {
		expect(is_satisfied(`${NOTICE_BLOCK}原因を調べて`, TABLE_REPLY)).toBe(false)
	})

	it('holds on a notification block alone', () => {
		expect(is_satisfied(NOTICE_BLOCK, TABLE_REPLY)).toBe(false)
	})
})

// joshuafolkken/kit#10026: a whole work cell that does not split per option files when any mark is yes.
describe('unasked_filing.ROW.already_satisfied — a whole work cell with several marks', () => {
	const WHOLE_CELL_REPLY = [
		TABLE_HEADER,
		TABLE_RULE,
		'| 35 | 遅いテスト | 未調査 | a: 見送る / b: 起票 | b — 追跡が要る | (a) 見送る。起票: なし (b) Issue を起票する。起票: あり |',
	].join('\n')

	it('stands down when the yes mark follows a no mark', () => {
		expect(is_satisfied('35 b', WHOLE_CELL_REPLY)).toBe(true)
	})
})

describe('unasked_filing.ROW.already_satisfied — a parenthesized recommendation', () => {
	it.each(['b', '(b)', '（b）'])('stands down on 「推奨で」 for %s, its work filing', (option) => {
		const reply = [
			TABLE_HEADER,
			TABLE_RULE,
			`| 1 | 遅いテスト | 未調査 | a: 見送る / b: 起票 | ${option} — 追跡が要る | a: 起票: なし / b: Issue にする。起票: あり |`,
		].join('\n')

		expect(is_satisfied('推奨で', reply)).toBe(true)
	})
})

describe('unasked_filing.ROW.decide', () => {
	it('refuses every occurrence', () => {
		expect(unasked_filing.ROW.decide()).toBe(true)
	})
})

// joshuafolkken/kit#7783: the refusal names the hand-off a confirmed filing takes.
describe('unasked_filing.ROW.reason', () => {
	it('names run:handoff kickoff new as the route after the confirmation', () => {
		expect(unasked_filing.ROW.reason).toContain(
			'`pnpm josh run:handoff kickoff new --brief-file <path>`, `<path>` from `run:handoff brief-path`',
		)
	})
})

describe('delivered_rules', () => {
	it('carries the unasked-filing row', () => {
		const ids = delivered_rules.DELIVERED_RULES.map((rule) => rule.id)

		expect(ids).toContain(unasked_filing.ROW.id)
	})
})
