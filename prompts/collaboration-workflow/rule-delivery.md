# 引き金つき配送 — 規則を「効く瞬間」に届ける（joshuafolkken/kit#1524）

規則の届け方は**常駐**（`CLAUDE.md` に書き毎ターン読み込ませる）と**引き金つき配送**（効く瞬間にフックが本文を突きつける）の 2 つ。

## 機構 — 1 本だけ、新規に作らない

入口は `PreToolUse` の `pnpm josh pretool:guard`（バッチング ／ 調査 ／ 規則の 3 ガード）と Stop フックの `pnpm josh stop:guard` の 2 つ。**2 本目の配送経路を作るのは `CLAUDE.md` →「No clones」が禁じるクローン**である。開始時の配送（`SessionStart` / `SubagentStart` が同じ行の `about` を印字する、`scripts/rules/session-start-rules.ts`）はこの配送の一部である。`SubagentStart` は design-consultant には渡さない（読み取り専用でレーン向けの行が要らず、unit 内の呼び出しごとの cache write になる）。配送は呼び出しの書き換え（`updatedInput`）でもよい — 規則の結果そのものを機械的に作れる形に限る。書き換えは `pnpm josh rule:value` が `rewritten` として数える。既存の拒否を書き換えに変えるのは [`residency.md`](./residency.md) →「差し戻しの改善案を出すとき」の 3 の最終手段に限る。どのガードが書き換えるかは `scripts/rules/guard-remedy.ts` の分類表が単一ソース。

## 配送されている規則

一覧の単一ソースは `pnpm josh rule:list`（`scripts/rules/delivered-rules.ts`）。各規則の本文はその拒否文と参照先が持ち、`CLAUDE.md` は参照だけを持つ。フックが走らないエージェントはその出力を自己適用のチェックリストにする。下の項目は一覧に載らない配送だけを書く。

差し戻しの改善案を出す → [`residency.md`](./residency.md) →「差し戻しの改善案を出すとき」。

**引き金はシェルのコマンド文字列しか見えない**ので、node 内の REST のように引き金が掛からない経路を持つ規則は、常駐側にトリガ 1 行を残す。各項目の発火しない状態は「規則が守られている状態」と一致させ、一致が取れない規則は常駐に残す。

- 相談スコープのシェルが拒否される → `scripts/hooks/implementation-shell.ts`（拒否リストは `implementation-shell-deny.ts`）。それ以外の runtime 書き込みは、コマンドが名指すものを `scripts/hooks/bash-revert.ts` が戻す。
- 起票せずにの宣言中 → 締めの表示は毎ターンの `session:lang` 行が配り、`producer` の編集の許可は `scripts/hooks/implementation-authority.ts` が読む（`scripts/hooks/no-filing-declaration.ts`）。依存の追加は `.claude/agents/producer.md`。
- `curl` / `wget` は localhost 宛ても `.claude/settings.json` の deny list が理由を示さずに拒否する → この端末の HTTP の確認は egress 行の配送文（`scripts/rules/egress-guard.ts` の `EGRESS_REASON`）が名指す `pnpm josh http:local <url>`（ループバック宛ての GET のみ）を取る。served board の WebSocket の受信内容は、同じ配送文が名指す `pnpm josh ws:local <url>`（ループバック宛てのみ、送るのは `draw` だけ）で読む。

## stop-notify — 途中停止の通知（`confirmation`）

保持中のランが判断待ちで止まるとき、Stop フックの `pnpm josh stop:guard` が `confirmation` を送る — 理由を先頭に、末尾は `Recommended: <choice>`。フックが停止を拒否したときだけ自分で送る:

```bash
pnpm josh notify --task-type confirmation --issue-url "<url>" --body=$'<reason>' --recommended "<choice>" --alternative "<other>"
```

レーンの子の停止は通知せず、`Recommended:` 行も求めない — 人を待つ停止は `run:park`（`backlogrun-park.md` → "park and continue"）が受け持つ。

## 配送は 1 ラン 1 回

配送文はラン 1 回につき 1 度しか出ないので、**「同じ呼び出しをもう一度出せ」と明記する**。例外: 繰り返す行為を止める項目は毎回発火し（joshuafolkken/kit#1570）、前提の行為を求める項目は前提が末尾に現れるまで毎回拒否する（joshuafolkken/kit#2807）— その配送文にはそれぞれ「これは毎回発火する」「前提が末尾に現れるまで拒否する」と明記する。バッチングと調査の 2 ガードは違反が間隔分続けば再び発火する（joshuafolkken/kit#2164）。前提の証拠を読めないときは拒否する。

## trigger-plus-pointer line — 規則を文書に書き足す行の形

`rule-body` の拒否（「rule written into prose」）が出し直しに求める形。1 行に「引き金（状況・呼び出し）→ 動作」を書き、詳細は単一ソースへの参照を括弧で添える。経緯・理由の物語は書かない。フックは形を検査しない: `pnpm josh oracle:list` と `pnpm josh run:step`（`unknown` で終わってもよい）がトランスクリプトの末尾 256 KB（`transcript-tail.ts` の `TAIL_BYTES`）にあれば通す（`scripts/rules/rule-body-guard.ts`）。拒否されたら 2 つを走らせ直し、同じ編集を出し直す。通る例:

```text
- A blink or any on/off pattern → read every frame of its life, never a sparse sample (`.claude-theme/skills/board-theme-author/theme-video.md` → "Three passes").
```
