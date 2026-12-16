# オープン Issue の WIP 上限

常駐も配送もされず（joshuafolkken/kit#1524）、起票コマンドが守らせる（直接起票は `direct-filing` が拒否する）。保留文は `scripts/issue/issue-wip.ts` の `HELD_MESSAGE`。

## 規則

**オープン Issue が上限を超えている状態で新しく起票するときは、先に 1 件閉じる。**

**件数は `pnpm josh issue:file` が起票の前に数える**（joshuafolkken/kit#3181、`docs/josh-commands-backlog.md` → "`josh issue:file`"）。手や記憶で数えない。

- **上限は既定 30。** 一次情報は `scripts/issue/issue-wip.ts` の `DEFAULT_WIP_CAP`（他の文書にこの数字を書かない）。env `JOSH_WIP_CAP` が正の整数なら上限をその値に、`off` なら上限を無効にする。それ以外の値は既定に戻さず、起票を拒否する（`docs/environment-variables.md`）。
- コマンドは起票先（`--repo` 指定時はそのリポジトリ）のオープン Issue を epic 込みで数えて `wip:` 行に印字し、超過して免除が無ければ何も送らずに保留し、免除の問いを印字する。
- 免除の宣言: `--route interrupt`（下の 3 条件）、`--route split` / `--route tier-a`（実行が詰まる起票）はルート自体が宣言になる。利用者が `new` と打った入口は、手順書の起票コマンドが最初から `--over-cap` を付ける。そのほかのルートの無い実行が詰まる起票と再現済みの d0 欠陥（下）は `--over-cap` を付けて出し直す。裁量起票（`--route review-cap` を含む）に `--over-cap` を付けてはならない。

## 超過時の手順

起票の種類で分岐する。**上限が効くのは裁量側だけである。**

**判定するのは「起票 1 件」ではなく「起票のひとまとまり」である。** 分割の子と epic、割り込みと上流バックリンク、`epic:bundle` が `create_epic` と答えた epic は、先頭で 1 回だけ判定し、通ったら全体を作り切る。

### 裁量起票 — 上限が効く側

レビュー上限の branch 2 と、改善や気付きの記録（再現済みの d0 欠陥を除く） — 起票しなくても現在の実行が完了するもの。

1. まず 1 件閉じる（終わった・重複・取って代わられた・不要のものだけ。クローズコメントにどれかを 1 行書く）。
2. **正直に閉じられるものが無いなら、起票しない。** 場所を空けるために、まだ意味のある Issue を閉じてはならない。
3. 起票しない指摘は起票以外の出口を取る。レビュー指摘なら branch 3（PR 本文に 1 行残して落とす）で、これは既定の出口であり上限に阻まれたときの代替ではない。観察なら深さ 1 以上を台帳に記録する（`.claude/skills/workflow-commands/observation-filing.md` → "The filing ceilings still apply"）。

### 実行が詰まる起票 — 上限が効かない側

前提 Issue（`prerequisite.md`）、別パッケージ起因の割り込み Issue、ユーザーが `new` と打った入口、`issue:scout` が重複無しと答えた新規作業、そして分割判定が作る子 Issue と epic。

- 再現済みの d0 欠陥（証拠が `file:line` かコマンド出力、深さは `pnpm josh observation:depth <path>` → d0）→ `--over-cap` で起票する。`--route interrupt` は付けない（割り込みは次に実行される側）。改善案・好み・未検証の疑いは裁量側に残る。
- **上限を理由に止めない。**
- **分割の子がここに入る理由**: 分割を検出した `fullrun` / `halfrun` は「子と epic を起票して STOP」と定められており（`fullrun.md` / `halfrun.md`）、分割するかは分割判定の側が決める。
- 超過した事実は本文か完了報告に 1 行書く（例: 「オープン 34 件で起票した」）。

### 割り込み起票 — 上限が効かない側（3 条件で機械的に決める）

重大な欠陥の発見は、ランを止めていなくても捨てない。対象はこのリポジトリの欠陥で、発見したランをブロックしていないもの（別パッケージ起因は `upstream-interrupt.md`、実行が詰まる側）。

#### 3 条件 — 該当するかは判断ではない

次のいずれかを満たすかだけで決める。

1. **検証が誤った答えを返す** — 緑であってはならないものが緑になる、または無実の変更が赤にされる
2. **文書化された作業手順が完了できなくなる** — 並列レーン、`josh propagate` など、ドキュメントの手順が現状のコードでは通らない
3. **データが失われる、またはリポジトリの外に書き込む**

**3 つのいずれにも当たらない発見は、従来どおり裁量側の出口を取る。** 改善案、設計上の好み、未検証の疑い、「あとで直したい」がこれに当たる。

**深刻さの自己申告は条件ではない。**

#### 該当したときの手順

1. **上限に関係なく起票する。** 1 件閉じることを条件にしない。本文の検査、分類ラベルの付与、重複探し、`epic:bundle` はコマンドが行う（`docs/josh-commands-backlog.md` → `josh issue:file`）。

   ```bash
   pnpm josh scratch:path issue.md   # → <path>
   pnpm josh issue:file "<title>" --body-file <path> --route interrupt
   ```

   `--blocks-finder` は付けない。発見したランを塞がない割り込みに起票元の `blocked-by` を書くと、偽の依存関係になる。

2. 超過している事実と当たった条件の番号を、両方とも本文に 1 行書く（例:「オープン 37 件で起票。3 条件のうち 2（文書化された手順が完了できない）に該当」）。
3. 次に実行されるものとして挿入する。epic の下なら `pnpm josh epic --add <E> <N>` で**位置を指定せずに**追加する（`<E>` が epic、`<N>` が割り込み）。**`--before` / `--after` を使ってはならない。** それらは `blocked-by` を書き込み、**偽の依存関係**になる。**順序は実行側が持つ** — 先に提示させたいときは行だけを動かす `--order-before <M>` を使う。**epic の下に無いなら挿入先そのものが無い**ので、4 だけを行う。`--blocks-finder` の割り込みを追加したら → `pnpm josh epic --reconcile <E>`（`docs/josh-commands-backlog.md` → `josh issue:file` の `--blocks-finder`）。
4. 着手は既にある承認の内側でのみ、指示を待たずに行う。`backlogrun` の中なら次の子として着手してよい。バッチの外では `CLAUDE.md` →「Explicit invocation required」が効き、起票と挿入まで済ませて打つべきコマンド（`fullrun #<N>`）を報告して止まる（打つものが無い Issue の判定は `docs/labels-and-run-states.md` →「What to type to start an Issue」）。**割り込みは上限の例外であって、明示起動規則の例外ではない。**

起票と、実行されるようにするところまでが 1 つのまとまりである — epic の下で追加しなければ `epic:next` は候補に出さない。**epic の外にある割り込みでは、まとまりの後半は 4 の報告そのもの**である。

割り込みを単独で走らせるか並列レーンで走らせるかは `.claude/skills/workflow-commands/backlogrun-lanes.md` → "A solo run" に従う。
