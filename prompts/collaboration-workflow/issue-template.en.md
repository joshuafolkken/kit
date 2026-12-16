## Step 1: Issue template (en)

The `en` column of `issue-template.md`'s template; its rules and label table → `issue-template.md`. Keys, fixed values and headings → `scripts/issue/issue-body-keys.ts`, mirrored in the table below. The parentheses `（）`, the minute unit `分` and the `## Expected effect` labels stay as `issue:lint` reads them.

````md
## Summary

<for the person deciding whether to act or wait — the order, style rules and model are `issue-template.md`'s `## 概要` section>

## Background

<`- Type: defect` for a defect, else `- Type: non-defect`; rework of merged work → `issue-template.md` → "種別の分け方">
<for a non-defect citing a merged PR or closed Issue: `- New goal: <when it was set, and what it is>`>
<for a defect `- Cause: #<PR>`, or `- Cause: unknown（<reason>）` when it cannot be traced>
<for a defect `- Escape reason: <why the existing tests missed it>`; tests close it → `issue-template.md` → "種別の分け方">
<`- Human judgement: not needed` or `- Human judgement: needed（<policy decision / external account>）`; the criterion is `issue-template.md` → "人の判断の選び方">
<for a display change looked at after the merge, with `Human judgement: not needed`: `- Post-merge check: <where to look>`; the completion gate's handling → `.claude/skills/verify-ui/SKILL.md` → "When there is no screenshot command">
<a visual check that cannot be fixed after the merge: `- Pre-merge visual reason: <why>`; the check → `scripts/issue/visual-check-lint.ts`>
<when a measurement picks: `- Decision rule: <condition> then <A>, else <B>（#<measurement Issue>）`, with `Human judgement: not needed`>
<for a cause that lengthened a lane: `- Cause lane: <minutes> 分（#<N>）`; the minutes from `pnpm josh lane:net <N>`>
<the minutes this Issue's cause could save: `- Cause loss: <minutes> 分`, one line per recurrence>
<for a security finding: `- Security: <the bypassed gate, guard or permission>`>
<for a run-machinery defect that parked an Issue or stopped a run: `- Cause park: #<N>`, one line per number, same repository only>
<for a behavior change: `- Enforcement: <the hook, lint or gate that stops it>` (none: `- Enforcement: measurement only`)>
<for a behavior change: `- Measurement: <the number that shows a violation (command name)>`>
<optional: `- Priority: critical（condition <1-3>）`, `- Priority: high（<basis>）` or `- Priority: normal`>
<the diff estimate: `- Size estimate: about <N> files / <M> lines (including tests)`, counting test changes, docs, snapshots and command listings>
<one Issue past guide, cap or bar: `- No-split reason: <reason>`; a folded serial chain: `- No-split reason: <kind> — <reason>` (kinds: `split-assessment.md` → "The question")>
<each figure a decision used: ``- Premise: `<command>` <comparison> <figure>`` (one figure per line)>
<carrying a `wip/` branch: `- Adopt branch: wip/<name> @ <sha>` → `scripts/issue/issue-body-adopt-branch.ts`>
<waiting on another Issue, a date, merges or a release: `blocked-by`, `- Not before: <UTC>`, `- Sample gate: #<PR> のマージ後 <K> マージ` or `- Release gate: #<PR>`; a prose `待ち:` line is not a wait, so `scripts/issue/issue-not-before.ts` rejects it in the background section (outside fences)>

<why it is needed>

## Symptom

<the current problem>

## Expected result

<what done looks like>

## Acceptance criteria

- [ ] Criterion 1
- [ ] Criterion 2

## Trigger

<only for an Issue that changes AI behavior: the one tool call first made when the rule breaks (`Bash` / `Edit` / `Read` / `Write` / `Agent`; `Stop` for a rule judging the reply)>

## Baseline

<only for an Issue that changes AI behavior: a command and its value>

- `<measurement command>` → <current value>

## Reproduction

<only for an Issue that changes AI behavior, or a defect with `- Cause: unknown（<reason>）`: a command and its actual output, fenced (``` or ~~~)>

- `<reproduction command>`

```
<actual output>
```

## Expected effect

<only for `- Purpose: time saving`; the source is a command and its value>

- 効く率: <hit rate>
- 1 回あたりの得: <gain per hit>
- 外れたときの損: <loss per miss>
- 出典: <`pnpm josh lane:stats` → value>
- 内訳と原因: <the measuring command in backticks → the largest cost and its cause>

## Origin

<only when filed from another repository's session: the originating Issue as `owner/repo#N`; omit the section otherwise>
````

### Correspondence table

| Kind    | ja                   | en                             |
| ------- | -------------------- | ------------------------------ |
| key     | 種別                 | Type                           |
| key     | 目的                 | Purpose                        |
| key     | 互換性               | Compatibility                  |
| key     | リリース分類         | Release classification         |
| key     | 人の判断             | Human judgement                |
| key     | マージ後の確認       | Post-merge check               |
| key     | マージ前の目視の理由 | Pre-merge visual reason        |
| key     | 判定規則             | Decision rule                  |
| key     | 中止条件             | Close condition                |
| key     | 優先度               | Priority                       |
| key     | セキュリティ         | Security                       |
| key     | 原因の park          | Cause park                     |
| key     | 原因のレーン         | Cause lane                     |
| key     | 原因の損失           | Cause loss                     |
| key     | 実施順               | Order                          |
| key     | 原因                 | Cause                          |
| key     | 検出漏れの理由       | Escape reason                  |
| key     | 新しい目標           | New goal                       |
| key     | 規模見積もり         | Size estimate                  |
| key     | 分割しない理由       | No-split reason                |
| key     | 行を増やさない       | No added lines                 |
| key     | 先行リファクタ       | Refactor first                 |
| key     | 強制                 | Enforcement                    |
| key     | 計測                 | Measurement                    |
| key     | 計測宣言             | Measure declaration            |
| key     | 前提                 | Premise                        |
| key     | 計測宣言なし         | No measure declaration         |
| key     | 実施可能条件         | Sample gate                    |
| key     | 実施可能リリース     | Release gate                   |
| key     | 実施可能日           | Not before                     |
| key     | 出どころ             | Source                         |
| key     | 出所                 | Constraint source              |
| key     | 参照                 | Constraint reference           |
| key     | 指示                 | Constraint instruction         |
| key     | 取り込むブランチ     | Adopt branch                   |
| value   | 不具合               | defect                         |
| value   | 非不具合             | non-defect                     |
| value   | 振る舞い変更         | behavior change                |
| value   | 機能追加             | feature                        |
| value   | 機能改善             | improvement                    |
| value   | 時間短縮             | time saving                    |
| value   | 不具合修正           | bug fix                        |
| value   | 破壊的変更           | breaking change                |
| value   | 不要                 | not needed                     |
| value   | 要                   | needed                         |
| value   | 通常                 | normal                         |
| value   | 高                   | high                           |
| value   | 緊急                 | critical                       |
| value   | 最後                 | last                           |
| value   | 不明                 | unknown                        |
| value   | なし                 | none                           |
| value   | 分けられない         | cannot split                   |
| value   | 分けない方が良い     | better not split               |
| value   | 全体が遅くなる       | slower overall                 |
| value   | 1 パスで検証できない | unverifiable in one pass       |
| value   | 別の待ちがある       | waits on another               |
| heading | 概要                 | Summary                        |
| heading | 背景                 | Background                     |
| heading | 現象                 | Symptom                        |
| heading | 期待結果             | Expected result                |
| heading | 受け入れ条件         | Acceptance criteria            |
| heading | 発火点               | Trigger                        |
| heading | ベースライン         | Baseline                       |
| heading | 再現                 | Reproduction                   |
| heading | 期待効果             | Expected effect                |
| heading | 自動実行の制約       | Automatic execution constraint |
