## 運用ルール

- 通知は CI チェック成功後に投稿する
- 通知投稿に失敗しても、実装完了の事実をログで確認できるようにする

### CI チェック失敗時の対応

`pnpm josh followup` は Required チェックだけを待つが、Workers Builds（Cloudflare デプロイ）など**非 Required チェックの失敗もユーザーに報告する**。

- 緑の `pnpm josh followup` → 一覧は `followup` が完了通知に書く（`docs/josh-commands-automation.md` → "`josh followup`"）。修正内容・原因は `--notify-message`
- 赤の run・マージ済み PR の再実行 → 印字された失敗を全件、修正内容か「名前・原因・未解決」で `--notify-message` に書く。読み直しは `pnpm josh checks:failed [<PR|sha>]`（非 Required を含む失敗を check runs と commit statuses から一覧。`gh pr checks` はクラウドで 403）。**完了コメントに失敗を隠してはならない**
- ユーザーへの報告でも失敗を「成功」として扱わない

### git-rules — コミット・共有状態・index・PR

`CLAUDE.md` → "Git Rules" の本文。フックが拒否・書き換えする（`pnpm josh rule:list` の `josh-git-bare`・`pr-merge` 行と `.claude/settings.json` の deny）。

- **コミットは指示されたときだけ。** マージ・ブランチ削除・force push などの共有状態の変更は、そのターンで指示されたときだけ。例外は `fullrun` / `backlogrun` の起動で、`pnpm josh followup` 経由のマージを認める（`prrun` は認めない）。起票なしの `producer` が自分の作業ブランチへ打つチェックポイントも例外 → `no-filing.md` → "work-branches"。ランがマージ後に、取り込んだ `wip` ブランチ（先端が `main` 入り）とそのマージで入ったコミット上の producer worktree を消すのも例外（`run-merge-cleanup.ts`。削除 push は pre-push 省略・lease 付き）。deny は規則より狭い — ツールが通したことを許可と読まない
- **git index は自分の判断で変えない** — 明示の指示か `pnpm josh git` 経由だけ（下記 "no-self-staging"）
- **コミットは `pnpm josh git`、PR は `pnpm josh pr`** — GitHub 操作は `gh api` — [`gh-rest.md`](./gh-rest.md)
- **作業ツリーの前提で動く前に `pnpm josh tree:status` をその場で実行する** — branch・status・stash list・hold を 1 回で読む

### pnpm-only — コマンドは pnpm で書く

- **実行するコマンドも利用者へ渡すコマンドも pnpm で書く（`pnpm pkg`・`pnpm exec`・`pnpm dlx`）。npm・npx は使わない** — `package.json` の `devEngines.packageManager` が npm を拒否する（`EBADDEVENGINES`）
- `npm trust` とそれに要る `npm login`・`npm whoami` → 例外で npm（pnpm に `npm trust` がない）。空の一時ディレクトリから実行: `docs/board-theme-authoring.md` → "Publish to npm"
- kit の公開 npm への手動初回公開（`npm login`・`npm whoami`・`npm publish`）→ 例外で npm（pnpm 12 は `--@joshuafolkken:registry` を受け付けず、`pnpm login` のログインは npm に見えない）
- 利用者へ npm ログインを渡す → `command pnpm login`（safe-chain の `pnpm` シェル関数は web ログインを終わらせない `ERR_PNPM_WEBAUTH_TIMEOUT`。ログインは何もインストールしないので検査は抜けない: `docs/board-theme-authoring.md` → "Publish to npm"）

### 指示されていない行動は取らない

上記 "git-rules" の細則。対象には共有ブランチへの push・外部通知の追加送信・リポジトリ設定の変更も含む。

- auto-merge の本文は [`followup.md`](../../.claude/skills/workflow-commands/followup.md)、`backlogrun` の子への継承は [`backlogrun-child.md`](../../.claude/skills/workflow-commands/backlogrun-child.md)
- `kickoff` / `pnpm josh followup` 単独実行は文書化されたスコープで終了する。PR が OPEN のまま完了したら状態を報告して停止する
- 「チェックが全部 green」は次へ進む承認ではない
- **deny と配送ガードは実装であって規則ではない。** `gh pr merge`・force push・ブランチ削除は `.claude/settings.json` の `permissions.deny` と `pnpm josh rule:list` の `git-force` 行が拒否する（一覧は [`rule-delivery.md`](./rule-delivery.md) →「配送されている規則」）が、規則より狭い。ツールが通したことを許可と読まない。`fullrun` の auto-merge は `pnpm josh followup` の内部から gh を起動するため影響を受けない
- 共有状態に影響する操作（Tier C）は、迷ったら確認する。可逆な実装・設計判断（Tier A）は下記 "decision-autonomy" に従う

### no-self-staging — git index を勝手に変更しない（自律 staging の禁止）

上記 "git-rules" の細則。index には履歴がなく、上書きされたステージ状態は復元できない。

- **調査目的の staging はしない。** 読み取り専用コマンドを使う: `pnpm josh tree:status`、`git diff` / `git diff --stat` / `git diff HEAD`、`git diff --staged`、未追跡ファイルは `git diff --no-index /dev/null <new-file>` か直接読む
- staging してよいのは次の 2 ケースだけ。それ以外は実行せずに確認する:
  1. ユーザーがそのターンで明示的にステージを指示した
  2. 承認済みのコミットフロー（`pnpm josh git`、`fullrun` / `backlogrun` のコミット手順。`halfrun` は含まない）
- レーンの中で競合を解決したあとの記録はケース 2（Tier A）。許可を求めず `pnpm josh git -y` で記録する。手順は `.claude/skills/workflow-commands/chain-rule.md` →「origin/main is merged in before the gate」（joshuafolkken/kit#2445）
- `git reset` / `git checkout -- <path>` / `git restore <path>` など index や作業ツリーを破壊的に書き換える操作も、自分の判断で実行しない
- **`git stash` を自動実行してよいのは次のフローだけ**。ほかの場面では実行せずに確認する:
  1. `fullrun new` / `halfrun new` の手順 5（`josh latest` 前の退避）
  2. `backlogrun` のラン開始時の `josh latest`
  3. 「別パッケージ起因の問題は割り込み Issue で対応する」
  4. `backlogrun` が epic の子を始める前の preflight（`pnpm josh run:hold <N>` が `reclaim` と答えたときの回収 — joshuafolkken/kit#926, joshuafolkken/kit#1965）

  1〜3 は直後に `pnpm josh stash:pop "<メッセージ>"` で復元する（位置指定の pop は `worktree-mutation` 行が拒否する）。4 は復元しない — 代わりに stash を子の Issue にコメントで記録する（`prerequisite.md` の stash と同じく、記録だけが後で pop させる手がかり）

- **既存の実装をランへ渡す「引き渡し用の stash」も `pnpm josh stash:pop "<メッセージ>"` で復元する。当てたあと stash は消える**。担当範囲は `principles.md` → "consult-vs-execute" に従う
  - 計画には復元手順としてこの 1 行だけを書く。`git stash apply` / `git stash pop` も「drop しない」という条件も書かない
  - 計画がガードの拒否する復元形を指していたら、実行側は `stash:pop` に読み替えて続行し、Issue コメントに残す（Tier A）。`needs-decision` では止まらない
  - stash を残すのは持ち主の判断だけ。持ち主が計画に理由を書き、ランはそこで止まって確認する
- staging・index の書き換え・`git commit` の直接実行は deny されており、deny には「そのターンでユーザーが明示指示した」という例外がない。ケース 1 はユーザー自身の端末で実行してもらう。コミットを指示されたら `pnpm josh git` を通す

### decision-autonomy — 意思決定の自律ポリシー（確認停止を減らす）

`CLAUDE.md` → "Decision autonomy" の境界の細則。

- **A と B の判定**: 確認するのは「差が僅差 かつ 後戻りしにくい／アーキテクチャに長く影響する」ときだけ。明確に優位な選択肢は自動で選び、僅差でも安価に巻き戻せる選択は決めて記録して進む
- **聞く（可逆でも Tier A ではない。Tier A は指示された作業の中の選択だけ）**: 指示そのものの変更、動いている・待っている作業を止める・範囲や並列数を変える、利用者が指示した順番の入れ替え、セッションの上限・設定・進め方の変更、決まりそのものの変更（`principles.md` → "consult-vs-execute"）
- **決めて報告（Tier A）**: 指示の目的を進める運用 → 尋ねず実行し、「Auto-decided: … over … because …」で報告して Issue に記録する。park 解除・再試行・順序などの運用の選択は行頭を `Auto-decided（運用）:` にし、設計の選択（行頭 `Auto-decided:`、設計相談の Stop フックが発火する）と分ける。止まったレーンの park 解除と再開、衝突・手戻りを避ける待ちの宣言（`backlog:triage --apply <N> --blocked-by <M>`、`--unblock` で戻る）、動作を変えない修正の許可、起票済み・未着手の Issue の計画の補足
- **起票せずの依頼・不具合修正への推奨（Tier A）**: 可逆で範囲内の推奨 → 表を出して実行し、OK を待たない（`no-filing.md` → "handoff"）。「起票せずに」の宣言中に `wip/<name>` で kit 自身の `CLAUDE.md`・`prompts/` を直すのも Tier A（上の「聞く」の例外）。検査・ガード・Tier C の境界を緩める変更は聞く。Tier C（マージ・ブランチ削除・force push・範囲外の作業・`devEngines` / overrides・テスト 0 件の承認・新しい依存・major bump）は止まる
- **例外 — いちばんシンプルな形以外は Tier A ではない**: 可逆でも、作る前に止まって聞く（`principles.md` → "quality-priority" の手順 3）
- **判定規則のある Issue**: 子ランは背景の `- 判定規則:` が参照する計測 Issue の本文・コメントを読み、条件を適用し、選択・計測値・理由を Issue コメントに記録する。自然言語の条件はこの自律判断で評価する。参照を読めない、または必要な値が無い場合は未判定として停止理由を記録する
- 起票した Issue の所属先は、候補が複数の epic に散っていても Tier A（`.claude/skills/epic-commands/epic-bundle.md`）
- 自己修正（自分が公開した成果物の事実誤りの訂正、同じセッションで自分が特定した自分の作業の抜けの穴埋め）は Tier A。承認済みの作業の完了・修復に限り、目標の表明や問いで動いてよい意味ではない（→ `principles.md` → "consult-vs-execute"）
- **Tier C との境界**: マージ・ブランチ削除・force push・スコープ外の変更は、自分が招いた問題でも Tier C（例外は "git-rules" に挙げたもの）。確認を外しても監査証跡は外さない
- 既に merge 済みの Issue の close → コマンドが決める（`issue-comments.md` → "When the work turns out to be already merged"、`followup.md`）
- blocked-by 関係の削除 → `pnpm josh backlog:triage --apply <N> --unblock <M> --reason <text>`。`--blocked-by` で戻せるので取り消し可能。生の `gh api -X DELETE …/dependencies/blocked_by/…` は `destructive-command` 行が拒否する（`scripts/rules/destructive-command.ts`）
- Issue 本文の修正 → `pnpm josh issue:body <N> --body-file <path>`（`issue:lint` で検証してから書く）。`gh issue view … | gh issue edit` のパイプをユーザーに渡さない
- stash の破棄（承認の後）→ `pnpm josh stash:drop "<message>"`。戻す行を出すので取り消し可能。生の `git stash drop` は `worktree-mutation` 行が拒否する（`scripts/rules/worktree-guard.ts`）
- **major のバージョン bump は Tier C**: `pnpm josh bump major` は自分の判断で実行も提案もしない。既定は minor / patch で、major はユーザーがそのターンで明示したときだけ（0.x の major は 1.0.0 になり戻せない）。`josh bump` が版を変えたら、変わった挙動の `docs/` をコミット前に更新する
- 自動判断を記録する Issue コメントは `pnpm josh issue:comment <N> --body-file <path>` で投稿する（`<path>` は `shell-body.md`）
