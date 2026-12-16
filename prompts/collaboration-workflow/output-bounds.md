# コマンド出力が文脈へ持ち込む量の上限（joshuafolkken/kit#1173）

配布される `.claude/settings.json` の `env` ブロックが `BASH_MAX_OUTPUT_LENGTH` を宣言し、Bash ツールの出力がこの文字数を超えると真ん中が省略される。

```json
"env": {
	"BASH_MAX_OUTPUT_LENGTH": "8000"
}
```

**8,000 文字**（harness の既定は 30,000、最大は 150,000）。効くのは Bash ツールだけで、`Read` と `Agent` の結果には効かない。

## 切り詰められたときにどうするか

**情報を落とすのではなく、必要な範囲に合わせて読み直す。** 再実行ではなく絞り込む:

- ファイルは範囲を指定する（宣言 1 つは `pnpm josh code:symbol <file> <name>`、他は `sed -n '120,180p' <file>` か `Read` の `offset` / `limit`）
- 一覧は件数を絞る（`--limit`、`| head -30`）、JSON は必要な項目だけ取り出す（`gh api … --jq '…'`）
- 全量が要るときは、ファイルへ落として（`> <file>`）から範囲を読む
- 退避された `tool-results/<id>.txt` → `grep -n` ／ `sed -n` で読む。レーン子の範囲なし `Read` には hook が `limit` を足す（`lane-spilled-read` 行、`pnpm josh rule:list`）

## 切り詰められた出力を、完全な出力として読まない

**検証ゲートと差分は、切り詰められた結果で判断しない。**

- 検証コマンド（`gate` ／ `check:related` ／ `lint:related` ／ `test:related`）の末尾を読む → 失敗と次のコマンド、`full output: <path>`（`lint:related` には無い）、最終行の合否の順（`scripts/gate/verification-tail.ts`）。内訳が切れたら `full output:` のファイルを読む（joshuafolkken/kit#1227）
- `pnpm josh test:related` ／ `test:unit` が失敗した → 最後の `failed tests:` 一覧と `full output: <path>` を読む。読むための再実行はしない。直したら、引数なしの `pnpm josh test:related` を回す → 失敗したのが引数なしの `test:related` なら、失敗したファイルとその後に動いたファイルだけを読み、緑なら全到達（レーン子は `--touched`）の緑として記録される（`scripts/test/test-related-red.ts`）。`rerun failed:` 行は失敗したファイルだけを回すが、緑の記録は残さない（`scripts/test/vitest-failure-summary.ts`）
- 差分には判定行が無い → `pnpm josh diff:summary [<base>]` の表で範囲を決め、最終行の `full output:` を範囲で読む

## 検証コマンドをパイプに繋がない（joshuafolkken/kit#1556）

**パイプラインの終了コードは最後のコマンドのものである。** `pnpm josh gate 2>&1 | tail -40` は赤いゲートを成功として返す。**これは `josh gate` の欠陥ではない。** **既定はパイプなしで実行する。** 避けられないなら `set -o pipefail` を前置する。どの形でも、印字された判定行を読む。`piped-verification` 行（`rule-delivery.md`）が強制する。

境界は判定が残るかどうか: 入力を最後まで読むフィルタ（`tail` ／ `grep` ／ `cut` ／ `sort` ／ `uniq` ／ `wc` ／ `tee`、`exit` も外部コマンドも `<`・`>`・`&`（比較を含む）も使わない `awk`、`p`・`d`・`s///` だけの `sed`）だけのパイプは `;` 鎖の中でも `pipefail` 付きに書き換えて通り、`head`・先頭一致で止まる `grep`・`2>/dev/null` などのリダイレクトを伴う形は拒否される（`scripts/rules/piped-verification.ts`）。

対象は結果が合否を意味するコマンドだけ — `gate` ／ `check*` ／ `lint*` ／ `cspell*` ／ `test*` ／ `eval`。**`git log | head` や `gh issue list | head` は対象外であり、意図的にそうしている。** `latest:scope` ／ `review:brief` も、判定ではなく答えを印字するので `$(...)` で受けてよい。

## 記録ファイルと使い捨てスクリプト

- 記録ファイル（`/tmp/review-N-*.md` など）を書く・直す → Write、次に Edit（`file-edits.md`）
- 使い捨てスクリプト（解析・計測、相談で作る画像・図など） → TypeScript で `.josh/tmp/scratch/` に書き、`pnpm josh scratch:run <path>` で回す（`scripts/scratch/scratch-run-cli.ts`）。一時的な Python スクリプトは作らない
- ネットワークか子プロセスが要る確認（レジストリの読み取り、`execa`）→ `scratch:run` では回さない（どちらも許されず、出力は根拠にならない）。読み取りをモックした単体テストか、実際のコマンドで確かめる
- ネットワークのデータが要る計測（CI のログ・所要時間を `gh` で読むなど）→ 取得と解析に分ける。取得は producer が自分の worktree の `.josh/tmp/scratch/` へ書くか、investigator が標準出力へ印字する。解析は取得したファイルを読むオフラインのスクリプトを `scratch:run` で回す
- scratch の解析で得た数値を Issue・PR・報告に書く → 出所に取得コマンドと `pnpm josh scratch:run <path>` を添える。読み手が別のセッション（Issue）→ 解析スクリプトの本文を Issue に折りたたみで載せるか、次の項目どおり再利用できる形にして、数値を測り直せるようにする
- 再利用するコード → scratch に残さない。kit が配布する `scripts/`（`package.json` → `files`）に置き、`josh` コマンドとして登録し（`scripts/josh/josh-commands-*.ts`）、テストを付ける

## 検査

`scripts/lib/bash-output-cap.test.ts` が、配布設定の上限がこの文書の値と一致し、既定より小さく最大を超えないことを固定する。
