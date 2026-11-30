import { read_unwrapped } from '#scripts/document/ai-document-fixture'
import { describe, expect, it } from 'vitest'

const PRINCIPLES = 'prompts/collaboration-workflow/principles.md'
const WORKFLOW = '.claude/skills/workflow-commands'
const PRODUCER = '.claude/agents/producer.md'

describe('consultation main-session responsibilities', () => {
	it.each([
		'相談の主セッションは相談・起票・運用を担当する',
		'主セッション自身で実装を開始しない',
		'「起票して」は起票を実行',
		'「対応してください」は合意した起票・Issue 更新・レーン操作',
		'既存の実装レーンへ引き渡す',
		'主セッションが実装する根拠には読み替えない',
		'`kickoff` は起票・計画で停止',
		'実装レーン内の Tier A 判断は再確認せず進める',
	])('defines the role boundary: %s', (requirement) => {
		expect(read_unwrapped(PRINCIPLES)).toContain(requirement)
	})

	it.each(['CLAUDE.md', `${WORKFLOW}/SKILL.md`, 'docs/how-to/run-issues.md'])(
		'%s routes to the shared role boundary',
		(document) => {
			expect(read_unwrapped(document)).toContain('consult-vs-execute')
		},
	)

	it('keeps legacy implementation handoff from authorizing consultation edits', () => {
		const text = read_unwrapped('prompts/collaboration-workflow/operating-rules.md')

		expect(text).not.toContain('会話で作った実装')
		expect(text).toContain('担当範囲は `principles.md` → "consult-vs-execute"')
	})

	it('preserves the kickoff stop and its read-only working tree', () => {
		const text = read_unwrapped(`${WORKFLOW}/kickoff.md`)

		expect(text).toContain('**stop** (do not implement)')
		expect(text).toContain('it touches GitHub, never the tree')
	})
})

// joshuafolkken/kit#8943: no-filing work defers tests, the gate and the review to the finish.
describe('no-filing finish', () => {
	it.each([
		'テスト・`pnpm josh gate`・コミット前レビューは仕上げに回す',
		'依頼に「テストと gate も」→ その場で実行する',
		'締めで「テストと gate は未実行」と毎回明記する',
		'後回しのテストやその成果物（golden 等）が赤・実行不能 → 仕上げの項目として報告し、その場で直さない',
		'brief の定型部分 → `pnpm josh producer:brief <name>` の出力を使い',
	])('defines the deferral in consult-vs-execute: %s', (requirement) => {
		expect(read_unwrapped(PRINCIPLES)).toContain(requirement)
	})

	// 2026-11-28: the main line opened a `wip/` branch per request, four in one session.
	it.each([
		'起票せずにの依頼は何件でも 1 本の `wip/<name>` に積む',
		'分けるのは利用者が指示したときだけで、主セッションの判断では分けない',
	])('keeps a no-filing session on one work branch: %s', (requirement) => {
		expect(read_unwrapped(PRINCIPLES)).toContain(requirement)
	})

	// 2026-11-28: the main line wrote its own wish to run the tests into a producer brief.
	it.each([
		"unless the brief quotes the user's own request for them now",
		'`pnpm josh producer:brief --tests-now-quote`',
		"the main line's own wish is not one",
	])('lets only the user’s quoted request lift the deferral for the producer: %s', (phrase) => {
		expect(read_unwrapped(PRODUCER)).toContain(phrase)
	})

	it.each([
		PRODUCER,
		'.claude/skills/board-theme/SKILL.md',
		'prompts/collaboration-workflow/report-format.md',
	])('%s defers to the shared no-filing finish', (document) => {
		expect(read_unwrapped(document)).toContain('"consult-vs-execute"')
	})
})

// 2026-11-30: producers on disjoint files share one `wip/<name>` at once to cut wall-clock time.
describe('parallel no-filing producers', () => {
	it.each([
		'ファイルが重ならない → 別の `producer` に同時でよい（同じ `wip/<name>`）',
		'重なる・順序が要る → 1 体に来た順。途中の依頼も同じ基準',
		'brief は 1 体が読むファイルの塊 1 つに絞る',
	])('lets disjoint requests run on parallel producers: %s', (requirement) => {
		expect(read_unwrapped(PRINCIPLES)).toContain(requirement)
	})

	it.each([
		'On a clean tree you may run `git merge wip/<name>` first (a no-op when you are alone on it)',
		'on a dirty one the checkpoint commits first and refuses if the branch moved on',
		're-run the related tests of the files the merge brought in, checkpoint',
		'Other producers may work the same `wip/<name>` at once on files disjoint from yours.',
	])('tells the producer to merge before each checkpoint: %s', (phrase) => {
		expect(read_unwrapped(PRODUCER)).toContain(phrase)
	})
})

// 2026-11-30: the user's policy — the finish is done in the session, the run only lands the branch.
describe('no-filing finish before the hand-off', () => {
	it.each([
		'「仕上げ」・コミットの指示・実装系キーワード → 引き渡し前に `producer` で仕上げる',
		'`producer:brief <name> --finish-quote "<言葉>"`',
		'`gate` 緑 → コミット前レビュー（`prompts/review.md`）の指摘を `producer` が直す',
		'worktree での承認が取り込み後も有効かは仕上げで確かめる',
		'仕上げの残り → 人にしかできないことと利用者が先送りを決めたものだけ',
		'brief の範囲 → 実装を変えない取り込み・PR・マージ（ランのゲートを含む）だけ。テストの未実行もやり残しも書かない',
	])('defines the finish in consult-vs-execute: %s', (requirement) => {
		expect(read_unwrapped(PRINCIPLES)).toContain(requirement)
	})

	it('tells the producer how a finish brief is run', () => {
		expect(read_unwrapped(PRODUCER)).toContain('`pnpm josh producer:brief --finish-quote`')
	})
})

// joshuafolkken/kit#9179: a handoff brief listed unstarted items and its Issue rebuilt the decided work.
describe('no-filing handoff brief', () => {
	it.each([
		'brief の範囲 → 実装を変えない取り込み・PR・マージ',
		'未着手の項目（不具合・改善案・点検の残り）は brief に入れず、返信で一覧にして',
		'ブランチの挙動（描画・音・文言・文書の文）は確定時のコミットのまま',
		'赤いテストはテストを実装に合わせ、挙動を変えないと通らない指摘は止めて人に聞く',
		'手を入れる前の出力（盤のテーマならゴールデンのリプレイ）を記録し、PR の時点でそれと一致する',
	])('keeps the brief to landing the branch unchanged: %s', (requirement) => {
		expect(read_unwrapped(PRINCIPLES)).toContain(requirement)
	})
})
