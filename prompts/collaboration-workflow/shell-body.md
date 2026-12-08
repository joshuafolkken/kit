## 本文をシェルの二重引用符に載せない（joshuafolkken/kit#1198）

防ぐのは本文の**テキストが実行されること**である。二重引用符の中の `` ` `` と `$` は実行前に評価される（`!` は評価されない）。

### 安全な書き方

**本文をファイルに書いて、パスで渡す。** `*-file` に渡す本文や計画メモ → `pnpm josh scratch:path <name>` が印字する `<path>` に書く（`scripts/scratch/scratch-path.ts`）。手順書の `<path>` はこの印字したパス。作業ツリー内で git-ignore されていない本文ファイル（`scratchpad/` など）は、`cli_body` で読む `*-file` が拒否する（`scripts/josh/cli-body.ts`）。

`run:handoff` の子 → プロンプトが名指す子ごとのディレクトリ（`scripts/run/handoff/run-handoff-launch.ts` → `scratch_directory`）。

```bash
pnpm josh scratch:path comment.md   # → <path>
pnpm josh issue:comment <N> --body-file <path>
pnpm josh issue:body <N> --body-file <path>
pnpm josh followup "<title> #<N>" --notify-message-file <path>
pnpm josh notify --task-type confirmation --issue-url "<url>" --body-file <path> --recommended "<choice>"
```

PR コメントも `pnpm josh issue:comment <N> --body-file <path>` で投稿する（REST では PR コメントは issue コメント）。`gh issue comment` / `gh pr comment` は使わない。

### コメント投稿は `pnpm josh issue:comment` の 1 綴りだけ（joshuafolkken/kit#2304）

自リポジトリへの `gh issue comment` / `gh api` コメント投稿 → `direct-issue-comment` 行が拒否する（`scripts/rules/direct-issue-comment.ts`）。

人の指示を Issue へ中継するコメント → `--from-user`（`scripts/issue/issue-watch-diff.ts` → `USER_MARKER`）。

`-f body=@<path>` は `@<path>` というリテラルを投稿する（ファイルを読むのは `-F body=@<path>`）。Issue 本文の書き換えは `pnpm josh issue:body`（エピック以外は `issue:lint` を通った本文だけ書く）。コンサルセッションは GET 以外の `gh api` を拒否するので、`gh api -X PATCH` では書けない。

`--body-file` / `--notify-message-file` は `-` で標準入力を読む（実装は `scripts/josh/cli-body.ts`）。`--body` と `--body-file` の同時指定は拒否される。

**`$'…'` も安全である。** ANSI-C クォートの中では置換も展開も起きないので、`CLAUDE.md` の `--body=$'…'` はそのまま使う。長い本文はファイルにする。

### 引き金つき配送

`shell-body` 行が強制する。引き金が見えない綴り（`-b`・`-f title=` など）でも規則は同じく拘束する。
