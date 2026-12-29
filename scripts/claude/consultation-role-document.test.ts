import { read_unwrapped } from '#scripts/document/ai-document-fixture'
import { describe, expect, it } from 'vitest'

const PRINCIPLES = 'prompts/collaboration-workflow/principles.md'
const OPERATING_RULES = 'prompts/collaboration-workflow/operating-rules.md'
const WORKFLOW = '.claude/skills/workflow-commands'
const PRODUCER = '.claude/agents/producer.md'
const LAND_WIP = 'docs/how-to/land-a-wip-branch.md'
const NO_FILING = 'prompts/collaboration-workflow/no-filing.md'
const RESIDENCY = 'prompts/collaboration-workflow/residency.md'
const BOARD_THEME = '.claude/skills/board-theme/SKILL.md'
const REPORT_FORMAT = 'prompts/collaboration-workflow/report-format.md'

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
		const text = read_unwrapped(OPERATING_RULES)

		expect(text).not.toContain('会話で作った実装')
		expect(text).toContain('担当範囲は `principles.md` → "consult-vs-execute"')
	})

	it('preserves the kickoff stop and its read-only working tree', () => {
		const text = read_unwrapped(`${WORKFLOW}/kickoff.md`)

		expect(text).toContain('**stop** (do not implement)')
		expect(text).toContain('it touches GitHub, never the tree')
	})
})

// A question about how the session runs changes nothing the user set in motion until they order it.
describe('question about running work', () => {
	it.each([
		'走っている作業やセッションの変更もしない',
		'「X を制限できる？」「多すぎない？」「なぜ Y している？」',
		'答える（できるか・代償・選択肢・推奨）だけで、何も変えない',
		'利用者がそう指示してから変える',
		'急ぐべきに見えても、そう伝えて推奨し、待つ',
		// 2026-12-05 (F23): the stop itself is refused by a hook unless the person ordered it.
		'指示のない停止はフックが拒否: `scripts/rules/unordered-stop.ts`',
		'作る物の前提を変える相談が始まった（進め方・負荷への問いは除く）',
		'自分では止めず、走っている作業の前提が問われていると伝えて停止を推奨し、利用者の指示を待つ',
		'止める指示 → その `producer` をまとまりのよい所で止めて状態を報告させ',
	])('answers without acting: %s', (requirement) => {
		expect(read_unwrapped(PRINCIPLES)).toContain(requirement)
	})

	// 2026-12-05 (F22): a premise-changing consultation stopped a running producer without the user's order.
	it('leaves no unordered stop of a running producer', () => {
		expect(read_unwrapped(PRINCIPLES)).not.toContain(
			'（進め方・負荷への問いは除く）→ その `producer` をまとまりのよい所で止めて',
		)
	})

	it('keeps reversible decision autonomy inside the ordered work', () => {
		const text = read_unwrapped(OPERATING_RULES)

		expect(text).toContain('可逆でも Tier A ではない。Tier A は指示された作業の中の選択だけ')
	})

	// 2026-12-19: a bug found mid-work is fixed in that work when it bears on it, else filed.
	it('routes a bug found mid-work by how much it bears on the work', () => {
		expect(read_unwrapped(PRINCIPLES)).toContain('今の作業に響く・妨げる → その作業の中で直す')
	})
})

// 2026-12-19: a Tier A recommendation in no-filing or bug-fix work waited for the user's OK.
describe('Tier A recommendation in no-filing and bug-fix work', () => {
	it.each([
		'Tier A の件も表に載せ、「今の状態」を「進行中」にして実行する',
		'Issue のワークフローの `Auto-decided:` の Issue コメントはそのまま',
		'「今の状態」が「進行中」の Tier A の行（上の層の判定の例外）は OK を待たない',
		'直し・改善を求める問い（「改善策を考えて」「直して」「どうすればいい」）が推奨 1 つに絞れた',
		'変更を求めない説明の問い（なぜ・どう動く）は下の「セッションの動き方への問い」の行のまま',
	])('proceeds on a Tier A recommendation in principles.md: %s', (requirement) => {
		expect(read_unwrapped(PRINCIPLES)).toContain(requirement)
	})

	it('proceeds on a Tier A recommendation in operating-rules.md', () => {
		expect(read_unwrapped(OPERATING_RULES)).toContain(
			'可逆で範囲内の推奨 → 表を出して実行し、OK を待たない',
		)
	})
})

// 2026-12-05: re-shown tables dropped columns, and unanswered proposals fell out of progress reports.
describe('decisions and re-shown tables', () => {
	it.each([
		'列も前の表を全部残して足す',
		'ユーザーが選ぶ・指す・確かめる一覧 → 1 件ごとに番号を振る',
		'表は左端の列、下の表は枝番 `A11-1`',
		'ユーザーは番号で答えられる（1 行だけの確認・質問も）',
		'続く列は「何の話か／今の状態／選択肢／推奨と理由／選んだ場合の作業」。作業の列は選択肢ごとに `起票: あり` か `起票: なし`（運用の表は除く。詳細は `report-format.md` の印の規則）',
		'（進捗報告・自動通知のターンでも）',
	])('states it in principles.md: %s', (requirement) => {
		expect(read_unwrapped(PRINCIPLES)).toContain(requirement)
	})

	it.each([
		'答える・見送ると言うまで、毎回 F の表に載せる（1 件でも表）',
		'推奨と理由を必ず埋める',
		'「あとでまとめて答える」は確認ではなく、どれも外さない',
		'見て・動かして確かめる A は、載せるたびに確かめる材料を添える',
		'演出は作業を報告したときの確認用の表（行に枝番、列を落とさない。',
		'状態の数語だけでは足りない',
	])('keeps unanswered items in the progress report: %s', (requirement) => {
		expect(read_unwrapped(REPORT_FORMAT)).toContain(requirement)
	})
})

describe('decisions written down as they happen', () => {
	it.each([
		'決まったその場で前項のとおり書きに回す。ユーザーに求められるまで溜めない',
		'書くべきか本当に判断がつかない件だけをユーザーに問う → 毎回の締めに推奨を添えて挙げる',
		'未決の規則（"durable-rules"）',
	])('has principles.md write it down at once: %s', (requirement) => {
		expect(read_unwrapped(PRINCIPLES)).toContain(requirement)
	})
})

// joshuafolkken/kit#9300: a workflow keyword that arrives mid-work is confirmed, then handed over in the reply turn.
describe('workflow keyword during in-flight work', () => {
	it.each([
		'同じブランチの作業の進行中に届いた',
		'「今すぐ中断」か「手順を終えてから」かを',
		'代償（判定なしで渡すと run がやり直す）と推奨つきで確認し',
		'選んだ返事のターンで渡す（再入力は要らない）',
		'頼まれていない次の手順の前に報告する',
	])('asks before interrupting: %s', (requirement) => {
		expect(read_unwrapped(PRINCIPLES)).toContain(requirement)
	})
})

// joshuafolkken/kit#8943: no-filing work defers tests, the gate and the review to the finish.
describe('no-filing finish', () => {
	it.each([
		'テスト・`pnpm josh gate`・コミット前レビューは仕上げに回す',
		'依頼に「テストと gate も」→ その場で実行する',
		'後回しのテストやその成果物（golden 等）が赤・実行不能 → 仕上げの項目として報告し、その場で直さない',
		'brief の定型部分 → `pnpm josh producer:brief <name>` の出力を使い',
	])('defines the deferral in no-filing.md: %s', (requirement) => {
		expect(read_unwrapped(NO_FILING)).toContain(requirement)
	})

	// 2026-11-28: the main line opened a `wip/` branch per request, four in one session.
	// 2026-12-02: the user's measure is the time until everything is released, so parallel branches
	// merge into one before a single finish and run.
	it.each([
		'すべてがリリースされる時刻が最も早い渡し方を選ぶ（作業の合計や run・指示の数ではない）',
		'既定は 1 本の `wip/<name>`。重なる・順序が要る成果物は 1 本にまとめる',
		'ファイルが重ならない成果物は別の `wip/<name>` で並行して作り、仕上げ前に 1 本へマージして（残す側の `producer` が `pnpm josh git:checkpoint <name> "<what>" --merge <other>` でほかを取り込む）仕上げと run を 1 回にする',
		'ブランチごとに gate・レビュー・run・CI・マージがかかり、後のは main を取り込み直すため',
		'brief が名指すブランチは 1 本',
	])('picks the branches by the time everything is released: %s', (requirement) => {
		expect(read_unwrapped(NO_FILING)).toContain(requirement)
	})

	// 2026-11-28: the main line wrote its own wish to run the tests into a producer brief.
	it.each([
		"unless the brief quotes the user's own request for them now",
		'`pnpm josh producer:brief --tests-now-quote`',
		"the main line's own wish is not one",
	])('lets only the user’s quoted request lift the deferral for the producer: %s', (phrase) => {
		expect(read_unwrapped(PRODUCER)).toContain(phrase)
	})

	it.each([PRODUCER, BOARD_THEME, REPORT_FORMAT])(
		'%s defers to the shared no-filing finish',
		(document) => {
			expect(read_unwrapped(document)).toContain('no-filing.md')
		},
	)
})

// 2026-11-30: producers on disjoint files share one `wip/<name>` at once to cut wall-clock time.
describe('parallel no-filing producers', () => {
	it.each([
		'ファイルが重ならない → 別の `producer` に同時でよい（同じ `wip/<name>`）',
		'重なる・順序が要る → 同じ `wip/<name>` で来た順に、前の `producer` のチェックポイントの後に次を渡す。途中の依頼も同じ基準',
		'brief は 1 体が読むファイルの塊 1 つに絞る',
	])('lets disjoint requests run on parallel producers: %s', (requirement) => {
		expect(read_unwrapped(NO_FILING)).toContain(requirement)
	})

	// 2026-12-05: producers on one branch misread a request, crossed files and loaded the CPU.
	it.each([
		'依頼の指すもの（どの部品・どの値か）が一つに決まらない → 作る前に `investigator` にコードから候補を挙げさせ',
		'同時に動かす `producer` の数は利用者が決める',
		// 2026-12-05 (F26): the user set the default to six; 2026-12-15: less the running backlog lanes.
		'セッションで示されていない → 同時に 6 体から走っているバックログのレーンの数（`pnpm josh lane:limit` の `in use`）を引いた数まで。利用者が示した上限はこれに代わる',
		'複数を同時に渡す前に数を返信で示し、上限を守る',
		'その `producer` が持つファイルとほかが持つファイル、ブランチが動いたら `pnpm josh git:checkpoint <name> "<what>"` が取り込むこと（`git merge` は自分で打たない）',
		// 2026-12-05 (F28): the brief prints these lines instead of the main line hand-writing them.
		'各 brief に書く（`producer:brief <name> --owns "<…>" --others "<…>"` が出す）',
		'共有ファイルに触る前に止めて報告すること、マシンを共有していること',
		'その場でそのファイルの持ち主の `producer`（いなければ新しい 1 体）に渡し、返信でそう示す',
		'検査が食い違う → 原因を特定させる',
	])('coordinates parallel producers: %s', (requirement) => {
		expect(read_unwrapped(NO_FILING)).toContain(requirement)
	})

	it.each([
		// 2026-12-09: the auto-mode classifier refused a producer's bare `git merge wip/<name>`.
		'takes `wip/<name>` in (a fast-forward where it can, else a merge)',
		'Never run `git merge wip/<name>` yourself',
		'`pnpm josh git:checkpoint <name> "start"` on the clean tree',
		're-run the related tests of the files it brought in',
		'resolve the conflicted files, checkpoint again',
		'Other producers may work the same `wip/<name>` at once on files disjoint from yours.',
	])('tells the producer the checkpoint takes the branch in: %s', (phrase) => {
		expect(read_unwrapped(PRODUCER)).toContain(phrase)
	})
})

// 2026-11-30: the user's policy — the finish is done in the session, the run only lands the branch.
describe('no-filing finish before the hand-off', () => {
	it.each([
		'「仕上げ」・コミットの指示・実装系キーワード → 引き渡し前に `producer` で仕上げる',
		'`producer:brief <name> --finish-quote "<言葉>"`',
		'`wip:finish <name> --after-go` で `gate` と `review:selfcheck` が緑（手順 4）',
		'コミット前レビュー（`prompts/review.md`）の指摘を `producer` が直す（直したら了承を待たずに次の周へ進み（`--round 2`、以降 1 周ごとに `--round <n+1>`。上限の周が最後、`prompts/review.md` → "Review round cap"）、修正は後で報告する',
		'worktree での承認が取り込み後も有効かは仕上げで確かめる',
		'仕上げの残り → 人にしかできないことと利用者が先送りを決めたものだけ',
		'brief の範囲 → 実装を変えない取り込み・PR・マージ（ランのゲートを含む）だけ。やり残しは書かない',
		// 2026-12-15: a decision left open past the finish go added work and a second finish.
		'同じ `wip/<name>` に作業を足しうる未決の判断を残らず洗い出し、仕上げの了承と一緒に聞く（仕上げは 1 回）',
		// 2026-12-15: a root cause found in a declared session was proposed as a separate filing.
		// 2026-12-17: generalized to any found or proposed item; filing is recommended only where it fits better.
		'宣言中に見つけた・提案する改善・修正・候補（相談で見つかった根本原因も） → 別の起票でなく、このセッションの作業にする',
		// 2026-12-19: a Tier A recommendation waited for the user's OK after the table.
		'推奨が Tier A なら同じターンで `investigator` → 同じ `wip/<name>` の `producer` に渡す',
		'起票を勧める → このセッションで行わず起票した方がよいものだけ',
	])('defines the finish in no-filing.md: %s', (requirement) => {
		expect(read_unwrapped(NO_FILING)).toContain(requirement)
	})

	it('tells the producer how a finish brief is run', () => {
		expect(read_unwrapped(PRODUCER)).toContain('`pnpm josh producer:brief --finish-quote`')
	})

	// 2026-12-02: the owner checks the running result before the gate and the review.
	it.each([
		'実装・修正（不具合も）の後 → gate・レビューの前に完了を報告し（変更と動かすコマンドも。関連する変更は 1 か所に集め、1 つのコマンドでまとめて確かめられるようにする）、了承で始める。「仕上げまで」でも省かない',
		'→ 報告と了承 → `wip:finish <name> --after-go` で `gate` と `review:selfcheck` が緑',
	])('reports a finished build before the gate and the review: %s', (requirement) => {
		expect(read_unwrapped(NO_FILING)).toContain(requirement)
	})

	it('tells the producer to report before any gate or review step', () => {
		expect(read_unwrapped(PRODUCER)).toContain(
			'Checkpoint and report a finished build or fix before any gate or review step, in a finish too',
		)
	})
})

// 2026-12-01: the verification of a finish ran twice and took over an hour for a 4-file change.
// 2026-12-02 (#9296): a depth measured before the finish handed a large branch over unverified; every
// finish now carries its verdict.
describe('no-filing finish depth, follow-ups, late requests and load', () => {
	const RETIRED: ReadonlyArray<string> = ['検証せず渡', 'unverified', '--carry', 'split:assess']

	it.each([
		'仕上げは常に判定を運ぶ（"Hand the branch to a run"）: `pnpm josh wip:finish <name>`（install の後に。`main` の取り込み・増加の確認・関連チェック・チェックポイントを 1 回で。`main` の取り込みは規則なので確認しない。増加は理由付きで記録し報告に載せる。増加の了承は人に求めない）',
		'記録の直後に run へ渡す',
		'記録から取り込みまでに `main` が動くと run が gate とレビューをやり直すと伝える',
		'依頼・同じブランチの続き → 1 件ごとに新しい `producer`',
		'仕上げ中のブランチには足さず、終わるまで待たせる',
		'`wip:finish --after-go` が出す `lane limit … · in use N` の行で `in use` が 1 以上 → その行を仕上げの報告に載せる（ランは止まらない。上限はいつでも利用者が下げられる）',
	])('states it in no-filing.md: %s', (requirement) => {
		expect(read_unwrapped(NO_FILING)).toContain(requirement)
	})

	it.each(['finish (carry)', 'Never run the full unit suite in a finish'])(
		'tells the producer how the finish is run: %s',
		(phrase) => {
			expect(read_unwrapped(PRODUCER)).toContain(phrase)
		},
	)

	it.each([
		'Every finish makes that record',
		'is recorded on the branch (step 2) and carries',
		"run it in the one that holds the branch (the producer's work tree, `HEAD` at the tip of `wip/<name>`)",
		'do not use a result from an unchanged `main`',
		'Hand the branch to the run right after the record',
	])('names when the run may reuse the verdict and where it is checked: %s', (phrase) => {
		expect(read_unwrapped(LAND_WIP)).toContain(phrase)
	})

	it.each(
		[PRINCIPLES, NO_FILING, PRODUCER, LAND_WIP].flatMap((path) =>
			RETIRED.map((word) => [path, word]),
		),
	)('leaves no depth switch in %s: %s', (path, word) => {
		expect(read_unwrapped(path)).not.toContain(word)
	})
})

// 2026-12-09: a producer run had a median of 96 API calls against a lane's 20; a fresh producer per
// request keeps each context short instead of leaning on auto-compaction, which drops detail.
describe('a fresh producer per request', () => {
	it.each([
		'前の `producer` のチェックポイントの後に次を渡す',
		'引き継ぎはブランチとチェックポイント（文脈を短く保ち、自動圧縮に頼らない）',
		'ほかに SendMessage で返すのは作業中の `producer` へのその依頼の訂正だけ',
		// 2026-12-15: the stamps are kept per worktree, so a fresh producer per finish step re-ran them.
		'仕上げの各手順 → 仕上げる `producer` を SendMessage で続ける（検査・gate・レビューの印は worktree ごと）',
	])('routes each request to a fresh producer in no-filing.md: %s', (requirement) => {
		expect(read_unwrapped(NO_FILING)).toContain(requirement)
	})

	it.each([
		"You carry one request: the brief's request, or the finish",
		'goes to a fresh producer that starts from your checkpoint (`pnpm josh git:checkpoint <name> "start"`)',
		'The finish stays with you to its end',
		'Otherwise only a correction to the request you are building comes to you (SendMessage)',
		'the main line runs the review and sends its findings back to you to fix',
	])('tells the producer it carries one request: %s', (phrase) => {
		expect(read_unwrapped(PRODUCER)).toContain(phrase)
	})

	it.each(['同じ `producer` に SendMessage', '文脈が尽きかけたとき'])(
		'retires the long-running producer route from no-filing.md: %s',
		(word) => {
			expect(read_unwrapped(NO_FILING)).not.toContain(word)
		},
	)

	it.each(['joins your queue', 'come back to you (SendMessage)'])(
		'retires the long-running producer route from producer.md: %s',
		(word) => {
			expect(read_unwrapped(PRODUCER)).not.toContain(word)
		},
	)
})

// joshuafolkken/kit#9179: a handoff brief listed unstarted items and its Issue rebuilt the decided work.
describe('no-filing handoff brief', () => {
	it.each([
		'brief の範囲 → 実装を変えない取り込み・PR・マージ',
		'未着手の項目（不具合・改善案・点検の残り）は brief に入れず、返信で一覧にして',
		'brief の「変えてはいけないこと」と受け入れ条件 → `docs/how-to/land-a-wip-branch.md` → "The hand-off brief"',
	])('keeps the brief to landing the branch unchanged: %s', (requirement) => {
		expect(read_unwrapped(NO_FILING)).toContain(requirement)
	})

	it.each([
		"the branch's behavior (rendering, sound, wording, document sentences) stays as the finished commit has it",
		'The run makes them without asking and logs them on the Issue. A red test is fitted to the implementation.',
		'those that follow a `main` merge or a dependency update too',
		'The run hands back to a person only for a fix that changes the taken-in behavior (rendering, sound, wording, output), a hand edit of a protected pin (`overrides`, `devEngines`), a version pinned back, or a check weakened or skipped.',
		'Things to fix later go in neither the acceptance nor "What must not change"',
		'before any edit, record the output (for a board theme, the golden replay); at the pull request it still matches',
	])('keeps what must not change in the hand-off brief: %s', (requirement) => {
		expect(read_unwrapped(LAND_WIP)).toContain(requirement)
	})
})

// joshuafolkken/kit#9444: a finish skipped the run's first verification stage and the take-in stopped on it.
describe('review:selfcheck in the finish', () => {
	it.each([
		'run `pnpm josh wip:finish <name> --after-go`: `pnpm josh lane:limit`, `pnpm josh gate --whole-tree`, `pnpm josh review:selfcheck`',
		'A red selfcheck does not go on to step 6',
		'A q2 false positive → `pnpm josh review:selfcheck --dismiss <path>:<line>=<reason>`, then rerun',
	])('states it once in land-a-wip-branch.md: %s', (requirement) => {
		expect(read_unwrapped(LAND_WIP)).toContain(requirement)
	})

	it('points the producer at that step', () => {
		expect(read_unwrapped(PRODUCER)).toContain(
			'`pnpm josh review:selfcheck`, `review:brief`; its step 4',
		)
	})
})

describe('leftovers table at the end of a user turn', () => {
	it.each([
		'ユーザーのメッセージで始まった作業を終える返信（完了通知のターンを含む）→ 聞かれなくても締めの段落の上にやり残しの表',
		'hand-back の未検証・先送りの行と、ユーザーが先送りした件',
		'列は 番号・やり残し・種類（未検証 / 先送り / 未確認）・持ち主・始める条件',
		'同じ返信の判断の表・本文・「次の一手:」にある件は載せない',
		'無い、かつ待ち作業が無い → `やり残し: なし`',
		'先送りの行だけ → `次の一手: なし` でよい',
		'作業が残る通知・待ちの返信には `やり残し:` を書かない',
	])('states it once in principles.md: %s', (requirement) => {
		expect(read_unwrapped(PRINCIPLES)).toContain(requirement)
	})

	it('points the completion report at that rule', () => {
		expect(read_unwrapped(REPORT_FORMAT)).toContain(
			'残課題: やり残しの表（`principles.md` → "concise-reply"）',
		)
	})

	it('has the producer end its final report with that table', () => {
		expect(read_unwrapped(PRODUCER)).toContain(
			'The final report lists each unchecked and deferred item one per line',
		)
	})
})

// joshuafolkken/kit#9305: trimming principles.md to its byte ceiling dropped three no-filing points.
describe('no-filing procedure in its own document', () => {
	it('leaves principles.md one condition and its pointer', () => {
		const text = read_unwrapped(PRINCIPLES)

		expect(text).toContain('手順は `no-filing.md`')
		expect(text).not.toContain('producer:brief')
	})

	it.each([
		'マージは「マージして」でだけ',
		'退避（コミット・移動・破棄）は利用者に頼む',
		'後のは main を取り込み直すため',
	])('restores the trimmed point: %s', (requirement) => {
		expect(read_unwrapped(NO_FILING)).toContain(requirement)
	})

	it.each(['Each extra branch pays its own gate', 'alone knows which of the three is right'])(
		'keeps the reason in the rationale: %s',
		(phrase) => {
			expect(read_unwrapped('docs/maintainers/overview-rationale.md')).toContain(phrase)
		},
	)

	it('forbids trimming a document at its ceiling to make room', () => {
		const text = read_unwrapped(RESIDENCY)

		expect(text).toContain('at-ceiling')
		expect(text).toContain('既存の文を削ったり統合したりして場所を空けない')
	})

	it('points the board theme skill to the at-ceiling rule instead of a dated permission', () => {
		const text = read_unwrapped(BOARD_THEME)

		expect(text).not.toContain("the user's standing permission (2026-11-29)")
		expect(text).toContain('residency.md` → "at-ceiling"')
	})
})
