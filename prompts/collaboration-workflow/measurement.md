# 所要時間は記録から測る

**CI と gate の所要時間は記録から読む。計測のために全ツリーのツールを手元で再実行しない。**

再実行はコア予算の外で走り、並走する lane と重なる。`timed-rerun` 行（`rule-delivery.md`）が配送する。

## 記録の読み方

- CI のジョブとステップ: `pnpm josh ci:timing <pr|branch|run-id>`（最新コミットの各 run の job・step ごとの秒と結論、`--json` も可、`docs/josh-commands.md`）。

- 手元の gate とチェックごとの所要時間: `pnpm josh lane:stats --period <days>`（gate の記録、`docs/josh-commands-lane.md`）。

- 読むコマンドが無く、ネットワークのデータを解析する計測: 取得と解析に分ける（`output-bounds.md` →「記録ファイルと使い捨てスクリプト」）。

## 効果を測る後続 Issue

PR の効果を測る後続 Issue の起票:

- 開始条件は日数でなく標本数で書く: `## 背景` に `- 実施可能条件: #<PR> のマージ後 <K> マージ`（`issue-template.md`）。`#<PR>` は元の PR の番号で、Issue の番号は `issue:file` が refuse する。元の PR がまだ無い → `- 実施可能条件: #<Issue> を閉じる PR のマージ後 <K> マージ` と書く。`#<Issue>` を閉じたマージ済み PR から数える。`- 計測宣言:` のある Issue と、見積もりが 0 ファイルで受け入れ条件が `#<N>` の後・以降か記録（`lane:stats` 等）を読む Issue に条件が無いときも、`issue:file` が refuse する。
- 判定は既定で `## 背景` の `- 計測宣言:` に書く（`issue-template.md`）。`lane:stats` の表の 1 セル → `pnpm josh lane:value cell`（`docs/josh-commands-lane.md` → "`josh lane:value`"）。1 コマンドで出せない値 → `- 計測宣言なし: <理由>`。どちらも無いか同じ宣言の open Issue があれば `issue:file` が refuse する（後者は `issue:comment <N>` で合流）。
- K は値の種類で決め、迷ったら 10（30 超は `issue:file` が refuse）:
  - 事象の回数の率（停止・再利用など）: K ≥ 10 ÷ 変更前の率、30 まで。超える見込み → 率でなく件数を宣言するか `- 計測宣言なし: <理由>`。
  - 連続値の平均・差（所要時間など）: 5〜10。
  - 最大値・裾: 20 まで。
- 計測宣言のある本文の `- 実施可能日:` → 起票から 7 日以内、`- 実施可能条件:` と併記しない（`issue:file` が refuse）。
- 受け入れ条件の集計は固定日数でなく `pnpm josh lane:stats --period <days>`、`<days>` は元 PR のマージからの経過日数（小数可）。

計測を記録し終えた → `pnpm josh issue:measured <N> --evidence-file <path>`（`shell-body.md`）。`.claude/skills/workflow-commands/issue-comments.md` →「A measurement-only Issue」。

## 常設の週次計測 Issue

- 規則（hook・ガード）を変える PR の効果 → 計測 Issue を起票せず、ラベル `measure:weekly` の常設 Issue に `pnpm josh issue:comment <N>` で ``- 見込み: `<hook:ledger の規則>` <減る|0> <説明> (#<PR>)`` を 1 行（`scripts/measure/measure-weekly.ts`）。
- 週次の実施 → `pnpm josh measure:weekly <N>`。前週比較と「見込みどおり減らなかった規則」を 1 コメントし、閉じずに `- 実施可能日:` を 7 日後へ移す（`scripts/measure/measure-weekly-cli.ts`）。
- 役割別の差し戻し（kit のみ）→ `pnpm josh role:rules`（週次の実施が続けて回す。相談セッションでユーザーが指示したときも同じ）。規則ファイルが古いと出たら、`pnpm josh role:rules --write` を回す Issue を 1 件起票（`scripts/rules/role-rules-cli.ts`）。

## 期待効果に届かなかったとき

- 計測が期待効果に届かなかった → 同じ `issue:measured` に `--unmet` を足す。
- 届かなかった機構の撤去候補を起票する → `pnpm josh effect:audit --draft <元 Issue>`（元 Issue が 30 日より前に閉じたときは `--days <N>` を足す）、表示された `issue:file` の行で起票する（重複は scout が止める）。
- 時間短縮 Issue の効果を一覧する → `pnpm josh effect:audit [--days <N>]`。

## 手元で再実行してよいとき

記録で答えられない問い（記録の無い変更前後の比較など）に限る。

- 1 回だけ実行する。lane 子は `pnpm josh reserved-run <weight> -- <command>` で包み、コア予算に数えさせる。ESLint は `--concurrency off` で走らせ、並列度の計測はレーン外で行う（`lane-direct-tool`）。
- 1 ルールをリポジトリ全体に当てる → `pnpm josh lint:rule <rule>`（コアを自ら予約するので `reserved-run` で包まない）、違反は出力ファイルを読み直す（`docs/josh-commands.md` → "`josh lint:rule`"）。ルールや設定を直しながらの確認は `--paths <path>...` で数ファイルに絞り、全体実行は最後に 1 回。
- 結果を Issue のコメントに残し、以後はそれを使い回す。

## loop-cost — ワークフローの改善は kit の製品作業。ループの損失は手戻り・過大なテスト・AI に回した手順

- kit の成果物は Issue 駆動ワークフローそのもの（レーン・`backlogrun`・`run:chain`・レビュー・gate・フック・ルール）。kit は自分にまず適用し、そこでの性能が利用者の受け取る性能になる → ワークフローの改善をオーバーヘッドや「メタ作業」として数えない・削る案に出さない
- ループの費用は実装時間ではない。損失は次の 3 つ。速度の提案はこの 3 つを狙い、手戻り・不具合の率を上げない
  1. **手戻り** — マージ後の不具合修正・再実行・拒否後のやり直し
  2. **過大なテストと長いテスト時間** — 毎回全範囲を走らせなくてよい
  3. **決定的なスクリプトにできる手順や AI 呼び出し**（`principles.md` → "automate-first"）
- エージェント自身の振る舞いの無駄も損失に数える
  - **指示を越えて動く** — 「記録して」で起票しない。起票は「起票」等の明示語か確認への「はい」だけ（`unasked-filing` が `issue:file` と `run:handoff <keyword> new` を止める）。`issue:comment --from-user` の本文は利用者の言葉を「」か `> ` 行でそのまま引用する（`from-user-quote`）
  - **決まった判断を聞き直さない** — 利用者がこのセッションで答えた項目（「D1 起票」）を判断表や `次の一手:` に再掲せず、その答えで進める（Stop フックの `answered-decision`）
  - **人に渡すコマンドを減らす** — エージェントが実行できる手順は自分で実行する。利用者に渡すのは人にしかできない操作だけ
