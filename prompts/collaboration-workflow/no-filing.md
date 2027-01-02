# 起票せずの作業

相談の主セッションが受けた「起票せずに〜して」等の依頼に適用する。相談と実行の区別は `principles.md` → "consult-vs-execute"。

## handoff — 渡し方

- 調査 → 計画 → 起票計画によらず実行する。調査は `investigator`、制作は `producer` サブエージェントに渡し、主セッションは編集しない。コミット・マージなど共有状態への書き込みは明示の指示があるときだけ（`operating-rules.md` → "git-rules"。`producer` のチェックポイントは除く）。マージは「マージして」でだけ。案内文は `scope_line`
- `producer` を渡す → `isolation: "worktree"`。編集先は `.claude/worktrees/<name>` だけ（`.claude/agents/producer.md`）。brief の定型部分 → `pnpm josh producer:brief <name>` の出力を使い、目的と調査の結論だけを足す。利用者の依頼の言葉は 1 つずつ `--request-quote "<言葉>"` で渡し（Q1, Q2, … と番号が付く）、`run:handoff` の brief の受け入れ条件は各 Qn を引く
- 依頼 → すぐ `producer` に渡す。仕上げ中のブランチには足さず、終わるまで待たせる（先端が動くと gate とレビューが無効）。ファイルが重ならない → 別の `producer` に同時でよい（同じ `wip/<name>`）。重なる・順序が要る → 同じ `wip/<name>` で来た順に、前の `producer` のチェックポイントの後に次を渡す。途中の依頼も同じ基準。brief は 1 体が読むファイルの塊 1 つに絞る。依頼・同じブランチの続き → 1 件ごとに新しい `producer`。引き継ぎはブランチとチェックポイント（文脈を短く保ち、自動圧縮に頼らない）。仕上げの各手順 → 仕上げる `producer` を SendMessage で続ける（検査・gate・レビューの印は worktree ごと）。ほかに SendMessage で返すのは作業中の `producer` へのその依頼の訂正だけ
- 依頼の指すもの（どの部品・どの値か）が一つに決まらない → 作る前に `investigator` にコードから候補を挙げさせ、決まらなければ利用者に番号で聞く
- 同時に動かす `producer` の数は利用者が決める。セッションで示されていない → 同時に 6 体から走っているバックログのレーンの数（`pnpm josh lane:limit` の `in use`）を引いた数まで。利用者が示した上限はこれに代わる。複数を同時に渡す前に数を返信で示し、上限を守る（マシンの CPU を共有する）
- 同じ `wip/<name>` に同時に複数 → 各 brief に書く（`producer:brief <name> --owns "<…>" --others "<…>"` が出す）: その `producer` が持つファイルとほかが持つファイル、ブランチが動いたら `pnpm josh git:checkpoint <name> "<what>"` が取り込むこと（`git merge` は自分で打たない）、持ち主の決まっていない共有ファイルに触る前に止めて報告すること、マシンを共有していること（実行は必要な分だけ）
- `producer` が自分のファイルの外の不具合を報告した → その場でそのファイルの持ち主の `producer`（いなければ新しい 1 体）に渡し、返信でそう示す。検査が食い違う → 原因を特定させる（「見えない」で済ませない）
- 「このセッションは起票せずに」「このセッションでは起票しない」・1 行だけの `no filing in this session` → 宣言（英語の言い方は `DECLARED`。「起票しない方がいい？」は宣言にならない）（`scripts/hooks/no-filing-declaration.ts`。進捗は `PROGRESS_RULE`）。宣言中 → 依頼ごとの「起票せずに」なしで `producer` に渡す。明示の起票の指示 → その起票を許し、`producer` の権限は残す。「起票せずにモードを終了」・resume・`/clear` → 宣言が終わる（英語は 1 行だけの `end no-filing mode`）。宣言中の返信 → 締めの注記「起票せずに宣言中 — 「<宣言の言葉>」」（`principles.md` → "concise-reply"）
- 宣言中に見つけた・提案する改善・修正・候補（相談で見つかった根本原因も） → 別の起票でなく、このセッションの作業にする: 推奨つきの表を出し、推奨が Tier A なら同じターンで `investigator` → 同じ `wip/<name>` の `producer` に渡す（進め方だけを決める行は列を「推奨と理由（運用）」にする）。OK を待つのは Tier B・Tier C の行だけ。利用者は後から番号で向きを変えられる。起票を勧める → このセッションで行わず起票した方がよいものだけ（ランのレーンが要る・別のリポジトリのもの・このセッションの作業と衝突する大きな範囲）。宣言の無いセッション・Issue のランで見つけた不具合 → `principles.md` → "consult-vs-execute"
- メインのチェックアウトに既存の変更（未追跡も） → `producer` を渡す前に変更ファイルを返信で示し、退避（コミット・移動・破棄）は利用者に頼む

## work-branches — 作業ブランチ

- すべてがリリースされる時刻が最も早い渡し方を選ぶ（作業の合計や run・指示の数ではない）。既定は 1 本の `wip/<name>`。重なる・順序が要る成果物は 1 本にまとめる。ファイルが重ならない成果物は別の `wip/<name>` で並行して作り、仕上げ前に 1 本へマージして（残す側の `producer` が `pnpm josh git:checkpoint <name> "<what>" --merge <other>` でほかを取り込む）仕上げと run を 1 回にする（ブランチごとに gate・レビュー・run・CI・マージがかかり、後のは main を取り込み直すため）。brief が名指すブランチは 1 本。許す操作は `scripts/hooks/producer-checkpoint.ts`
- 宣言中（"handoff"）→ セッションの成果物はすべて 1 本の `wip/<name>` に入れ、並行した別の `wip/<name>` は仕上げ前に必ずそこへマージする（時間と比べて選ぶ既定ではない）。仕上げは利用者の「仕上げ」で 1 回だけ（gate・レビュー・判定の記録が 1 回。ブランチごとに仕上げ・レビューしない）。利用者の「起票して」→ 取り込みの Issue を 1 件起票し（`run:handoff kickoff new --brief-file <path> --wip <name>`。`docs/how-to/land-a-wip-branch.md` → "Hand the branch to a run"）、取り込みは backlogrun に任せる。セッションのブランチに `fullrun` を打つよう利用者に頼まない。例外は 3 つだけ: 利用者が分けると言った・別の既存 Issue に結び付いたブランチ・すでに run に渡したブランチ
- 仕上げて起票する指示が立っている間に見つけた不具合 → 同じ `wip/<name>` に足し、別の観察・起票にしない。起票はこのセッションのブランチを 1 本にマージしてから 1 回（`scripts/rules/split-filing.ts`）
- `wip/<name>` の一部を Issue へ切り出す → 新しいブランチは作らない。producer はその側のファイルを手で戻してチェックポイントを積み、Issue は元のコミットと打ち消したコミットを挙げ、そのランがマージ後に `git revert <打ち消したコミット>` で戻す（マージコミットで入るので元のコミットは残る）
- チェックポイント（`WIP checkpoint:`）→ 仕上げではない。lefthook も仕上げのコミット前に通す（`scripts/git/git-checkpoint-tip.ts`）。コミットするファイルに競合マーカーが残る → コミットせず止まる（`scripts/git/git-checkpoint-markers.ts`）
- 成果の返信・`run:handoff` の brief → worktree・`wip/<name>`・最新コミットを書く

## finish — 仕上げ

- 既定 → 実装と動作確認まで。テスト・`pnpm josh gate`・コミット前レビューは仕上げに回す（省略ではない）。依頼に「テストと gate も」→ その場で実行する。実装・修正（不具合も）の後 → gate・レビューの前に完了を報告し（変更と動かすコマンドも。関連する変更は 1 か所に集め、1 つのコマンドでまとめて確かめられるようにする）、了承で始める。「仕上げまで」でも省かない。「確認不要」なら続ける
- 仕上げの了承を求める前 → 仕上げの手順でない残り（規則・文書の追記、根本原因の修正、了承済みの変更、メモリの整理）を済ませて完了を報告する。仕上げの提案に並べるのは仕上げの手順（テストとその成果物（golden・ハッシュ等）・gate・コミット前レビュー・`/verify-ui`・`wip` ブランチのマージ・PR・scratch の片付け。worktree はラン）だけ。「仕上げと一緒に」とは提案しない
- 仕上げの了承を求める前 → 同じ `wip/<name>` に作業を足しうる未決の判断を残らず洗い出し、仕上げの了承と一緒に聞く（仕上げは 1 回）
- 後回しのテストやその成果物（golden 等）が赤・実行不能 → 仕上げの項目として報告し、その場で直さない
- golden・スナップショットの赤 → 仕上げの前に全テストで洗い出す。同じブランチの意図した変更から直接決まる差 → 聞かずに更新し、`producer` が何がなぜ変わったかを報告とチェックポイントに書き、コミット前レビューが照合する。人が見た目・音・文面で判断する出力（ボード・テーマ・音・通知・報告の文面）→ 利用者の依頼の言葉を仕上げの brief に引用し、聞かない。依頼は対話の記録と `git log main..wip/<name>` のチェックポイントで探す（要約・メモリだけで判断しない）。引用できる言葉がない → まとめて一度だけ聞く。説明できない差 → 書き換えず原因を調べる
- 仕上げを始める前 → このセッションの未マージの `wip/<name>`（"work-branches" の例外を除く）を残す 1 本へマージしてから始める（"work-branches" → 宣言中）
- 「仕上げ」・コミットの指示・実装系キーワード → 引き渡し前に `producer` で仕上げる（brief は `producer:brief <name> --finish-quote "<言葉>"`）。仕上げは常に判定を運ぶ（"Hand the branch to a run"）: `pnpm josh wip:finish <name>`（install の後に。`main` の取り込み・増加の確認・関連チェック・チェックポイントを 1 回で。`main` の取り込みは規則なので確認しない。増加は理由付きで記録し報告に載せる。増加の了承は人に求めない）→ 報告と了承 → `wip:finish <name> --after-go` で `gate` と `review:selfcheck` が緑（手順 4）。各回は `pnpm josh wip:finish <name> [--after-go] [--round <n>]` だけ（`lint:related`・`test:related`・`gate` を別に走らせない）→ コミット前レビュー（`prompts/review.md`）の指摘を `producer` が直す（直したら了承を待たずに次の周へ進み（`--round 2`、以降 1 周ごとに `--round <n+1>`。上限の周が最後、`prompts/review.md` → "Review round cap"）、修正は後で報告する。ラン機構に触れる変更は干渉レビューも）→ `wip:verdict --record`。手順（全テストも）は `.claude/agents/producer.md`。`wip:finish --after-go` が出す `lane limit … · in use N` の行で `in use` が 1 以上 → その行を仕上げの報告に載せる（ランは止まらない。上限はいつでも利用者が下げられる）。記録の直後に run へ渡す。記録から取り込みまでに `main` が動くと run が gate とレビューをやり直すと伝える。worktree での承認が取り込み後も有効かは仕上げで確かめる
- 仕上げの残り → 人にしかできないことと利用者が先送りを決めたものだけ。返信で一覧にする
- brief の範囲 → 実装を変えない取り込み・PR・マージ（ランのゲートを含む）だけ。やり残しは書かない。相談中に見つけた未着手の項目（不具合・改善案・点検の残り）は brief に入れず、返信で一覧にして（宣言中は "handoff" の基準でこのセッションの作業か起票かを勧める）、起票するかは利用者が決める
- brief の「変えてはいけないこと」と受け入れ条件 → `docs/how-to/land-a-wip-branch.md` → "The hand-off brief"
