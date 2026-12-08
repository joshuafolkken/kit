# run:board テーマの作り方

`run:board` のテーマを kit の外で作る人向け（第三者を含む）。入れて使う側の手順は [board-theme-install.md](./board-theme-install.md)。

「未実装（S…）」と書いた項目はまだ動かない。括弧内はそれを作る段階。

## パッケージ

- 1 テーマ = 1 npm パッケージ = 1 リポジトリ。
- 名前は `josh-theme-<name>` か `@<scope>/josh-theme-<name>`。
- テーマの値は `<name>`。kit はパッケージ名から `<name>` を読んでテーマを見つける — 未実装（S4c）。
- kit は `peerDependency` と `devDependency` の両方に入れる — 未実装（S4b/S6）。
- 公開するのはビルド済みの JS。`node_modules` の中の `.ts` は Node が型を剥がさないため — 未実装（S4b/S6）。
- テンプレートリポジトリ — 未実装（S8）。

## `ADDON` を export する

パッケージは型 `ThemeAddon` の名前付き export `ADDON` を一つ出す。手本は ghost（`scripts/run/board/theme/ghost/run-board-theme-ghost-addon.ts`）。

```ts
const ADDON: ThemeAddon<'ghost'> = {
	api: 1,
	value: 'ghost',
	aliases: ['gits', 'shell'],
	def: {
		name: 'josh-ghost',
		intro: { line: ASSEMBLE.line, letter_ms: ASSEMBLE.letter_ms },
		sound: { palette: GHOST, letter: GHOST_LETTER, end: GHOST_END },
	},
	factory: run_board_theme_ghost.theme,
}
```

| フィールド          | 内容                                                                                                                                                                                               |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api`               | この契約の版。今は `1` だけ（下の「API の版」）。                                                                                                                                                  |
| `value`             | テーマの値（ボード名の `josh-` の後）。パッケージ名の `<name>` と同じにする。                                                                                                                      |
| `aliases`           | `--theme` が同じテーマとして受け付ける別名。                                                                                                                                                       |
| `def.name`          | ヘッダーと「ランなし」の行で `josh-board` の代わりに出るボード名。                                                                                                                                 |
| `def.intro`         | オープニングの行（`IntroDefinition`）: `line` と、音の間隔になる 1 文字あたりの `letter_ms`。任意で `from_ms`（行が打たれ始めるまでの ms）と `leads`（前に打つ行: `lines`、`hold_ms`、`gap_ms`）。 |
| `def.sound.palette` | `Palette`: NOTICE・ROW・PROGRESS の終わり・出現・消滅の音。名前（`palette.name`）付き。                                                                                                            |
| `def.sound.letter`  | 1 文字打つ音（`Sound`）。kit がタイピングのループ WAV にする。                                                                                                                                     |
| `def.sound.end`     | 行を打ち終えた音（`Sound`）。kit が打ち終わりの WAV にする。                                                                                                                                       |
| `factory`           | `ThemeFactory`: `(api: ThemeApi) => ThemeModule`。ホストのレイアウトと補助関数（`api`）を受け、描くテーマ（`colors`、`draw`、任意で `opening` `ending` `moving` `next_change` など）を返す。       |

- モジュールの読み込みに副作用を持たせない。
- 音はデータだけ。WAV は kit が書く（`scripts/run/board/theme/run-board-theme-addons.ts` → `definition_of`）。音の部品は API エントリの `beep` `hiss` `rest` `one` で作る（`run-board-theme-ghost-sound.ts`）。

## kit を import する範囲

- ソース: API エントリだけ。今のリポジトリ内のパスは `scripts/run/board/theme/addon/run-board-theme-addon-api.ts`（`run_board_theme_addon_api` と型 `ThemeAddon` ほか）。
- テスト: API エントリとテストエントリ `scripts/run/board/theme/addon/run-board-theme-addon-testing.ts`（`run_board_theme_addon_testing`）。
- ほかに import してよいのは自分のファイル、`vitest`、Node の組み込みモジュールだけ。
- 公開パッケージのサブパスとしての二つのエントリ — 未実装（S4b）。
- API エントリにあるのは状態を持たない補助関数と定数だけ。状態を持つものは `factory` に渡る `api` から使う。

## API の版

- `api: 1` を書く。
- kit は対応していない `api` のアドオンを警告して飛ばす — 未実装（S4c）。
- `api` は kit 自体のバージョンとは別に数える。

## テスト

- 動きの検査は 1 行。7 つのボードサイズ × 全シーン（`opening` `ending` `idle` `a` `i` `n` `p` `r`）を実際のフレームループで再生し、全フレームが動きの規則を守ることを確かめる。

```ts
import { run_board_theme_addon_testing } from '#scripts/run/board/theme/addon/run-board-theme-addon-testing'
import { run_board_theme_ghost_addon } from './run-board-theme-ghost-addon'

run_board_theme_addon_testing.motion_suite(run_board_theme_ghost_addon.ADDON)
```

- 今の `motion_suite` は kit のテーマ定義にある値しか受けない。外のパッケージの値を受けるのは 未実装（S4c）。
- 境界テストを置く: 自分のソースが API エントリと自分のディレクトリだけ、テストがそれにテストエントリ・`vitest`・`node:fs`・`node:path` を足した範囲だけを import していることを確かめる。手本は `scripts/run/board/theme/ghost/run-board-theme-ghost-boundary.test.ts`。
- フレームを 1 枚描くテストには、テストエントリの `HOST` `fresh_grid` `state_at` `draw_at` `row_text` と `PEAK_TICKS` を使う。

## 性能

- フレームの上限は 125 fps（`scripts/run/board/run-board-frame-pace.ts`）。1 フレーム約 8 ms を、テーマだけでなくボード全体で使う。
- `run:board --timing` で実測する。テーマのリポジトリで動かすのは 未実装（S4c, S6）。
- 動きの規則は `motion_suite` が検査する: 1 フレームは同期ブロック 1 回で書く、変わったセル分より多く書かない、変わるセルが増えないのに書く量を増やし続けない、予定から 1 リフレッシュ以上ずれない。

## テーマのリポジトリでの開発ループ

すべて 未実装（S4c, S6）。

1. `pnpm josh run:board --theme <name>` で描く。
2. `/` でデモモードに入り、テーマのキー（`0`-`9`・`y` の、テーマの並び順の位置）で選ぶ。
3. `s` `a` `d` `w` で IDLE・PROGRESS・ROW・NOTICE、`q` `e` でオープニング・エンディングを再生する。
4. `board:compare` のゴールデンで見た目を比べる。
5. `--timing` でフレームの時間を測る。

## 失敗したとき

すべて 未実装（S4c）。

| 場合                         | kit の動き                                                                 |
| ---------------------------- | -------------------------------------------------------------------------- |
| 読み込みでエラー             | 警告してそのテーマを飛ばす。                                               |
| 対応していない `api`         | 警告して飛ばす。                                                           |
| `value` が他と衝突           | 警告して飛ばす。kit 自身のテーマが勝ち、次に先に見つけたパッケージが勝つ。 |
| 描画中にテーマが例外を投げる | ボードはテーマなしに切り替わって動き続ける。                               |

## 信頼

入れたテーマは、ほかの npm パッケージと同じ権限で動く。サンドボックスはない。
