# Sound report

Read from [check](theme-sound-check.md): the checks run before a fitted cue is handed back and the
report that hands it over, a producer's or investigator's reply too. Each item is a redo the user
had to ask for (the user, 2026-12-10: 「今後は指摘されないように1回で作成できるように」).

## Pre-hand-back checklist

Run every item on each new or changed cue before handing it back, the producer's hand-back to the
main line too; state the result in the reply: `checklist: all pass`, or each failing item by number
with what it measured. A failing item goes back to fitting, never to the user.

1. Slots differ → each new or changed slot differs from every other slot, S1 included, by >2× JND
   ([check](theme-sound-check.md) → "Stop on audibility") in at least one band, measured on solo
   renders at equal level; else hand back one candidate and say so (「S2,S3 同じにしか聞こえない」).
2. High lines → the top 5 lines above 4 kHz of the clip, S1 and the render listed in the reply; a
   clip or S1 line missing from the render flagged (「S1 の方が原音に近い」「S1だけ高い音」).
3. Masking → an added texture or noise layer compared with the lines in the same band and window,
   never with the floor; it does not mask them (8 ALERT's grit).
4. Noise → noise-to-tone ratio per stage ≤ the clip's and ≤ the approved sibling cues'; the
   upload's own recording noise (wind, radio chatter, a low-quality upload's hiss) never copied; the
   reference line states URL, segment and what else plays in it (「ノイズ乗せすぎ」
   「YouTubeの低音質を拾ってない？」).
5. Sync → a cue tied to an on-screen event (an end sound against the typed end, a cue against a
   blink, the opening) measured against that event's frame in ms, onset and end, and stated; an end
   before the event's end or a gap over 10 ms → refit the timing (「打刻が終わる前に」「同期していない」).
6. Clip comparison → each listed difference from the clip states what the clip does there and what
   the render does (「原音聞きましたか？」).
7. S1 → untouched unless the user ordered that change in words; never set automatically
   (「勝手に S1 にセットしない」).
8. Table → the reply's lists follow "Table rules" and "Table template" below, checked row by row.
9. Whole sound → the render through the clip's own analysis (same rate, window, hop and bands, each
   in dB re its loudest cell, aligned on the onset at 1% of peak), compared over the whole length
   (「作った音を原音と同じ方法で解析し直し、音全体を重ねて比べる」); each line's numbers stated:
   - map → Bark × 10 ms cells over −50 dB in either: the share over 6 dB apart and the worst
     regions (ms, band); a region over 6 dB for ≥30 ms flagged;
   - pitch → the main line per 10 ms: start and end pitch, glide or steps; a jump over 50 cents
     between frames in one only, or a difference over 10 cents held ≥50 ms, flagged;
   - gaps → a drop over 10 dB for over 10 ms (a gap, a re-trigger) in one only flagged;
   - envelope → attack, sustain, decay, end; attack over 20 ms, sustain over 2 dB, or end over
     40 ms or 20% of the length apart flagged.

   A flagged region → refit it, or list it as a numbered difference in the table (scratch
   `c48/bark.ts` map, `c48/glide.ts` pitch, on `c48/lib.ts`, the 8 ALERT check 「8-7」; set the
   clip path and segment). Why: features not extracted are never compared (13 TRILL's glide).
10. Voice size → a synthesised voice: its voice-only data size stated; it can shrink with no audible
    loss → the reduction proposed, with the size before and after.

## Table rules

- Lists in this order: 1. 未確認リスト (built, awaiting the ear, nothing else; なし when empty), 2.
  作成中・作成予定リスト (in work or planned; a cue with no built S2/S3 goes here, never in 1), 3.
  確認済みリスト.
- Columns → lists 1 and 2 `No. | 名前 | S1 | S2 | S3`; list 3 `No. | 名前 | 採用した音`, one sound
  in every slot.
- Each cue takes 4 rows, No. on the first only; never `<br>`, never `—`.
- 名前 rows → 1 the bold name (the user's: CALL, ALERT, …); 2 the trigger key and the play time in
  seconds from it; 3 the source type (PS1 SPU, MSX PSG, …); 4 the clip's full YouTube URL with
  `&t=<s>s` and its segment. Unknown → search the session history, these documents and the palette
  code first; still unknown → わからない.
- Slot rows (each slot, or 採用した音) → 1 progress; 2 the change the ear hears against S1 or the
  version before, in plain words; 3 each difference from the clip as `<No.>-<n>`, clip against
  render; 4 人に分かるか (分かる / 分かるかもしれない / ほぼ分からない / わからない). All filled, a
  confirmed cue too.
- Prose rows → no code identifier, constant or chip name (`SELECT_RIP_CHIP`): say what is heard.
- Numbering → each changed cue numbered; it stays on every later list until the user confirms it
  (確認済み).
- Handing a measured sound over → the clip's time link; you cannot hear: the user listens and
  corrects.
- Listen command → alone in a fenced `sh` block, copy-paste ready, run from the worktree holding the
  change (an older worktree plays an older set) with the slot's variable; key hints on a separate
  line after the block.

## Table template

1. 未確認リスト

| No. | 名前 | S1 | S2 | S3 |
| --- | --- | --- | --- | --- |
| 1 | **CONFIRM** | 確認済みの音 | 作成済み・確認待ち | 作成済み・確認待ち |
|  | Enter、押してから 0.0〜0.4 秒 | 変更なし | S1 より高音が明るい | S2 より余韻が短い |
|  | PS1 SPU | 1-1 余韻が 30 ms 長い | 1-2 高音の線が 2 dB 弱い | 1-3 立ち上がりが 5 ms 遅い |
|  | https://www.youtube.com/watch?v=VIDEO_ID&t=95s 1:35.2〜1:35.6 | ほぼ分からない | 分かるかもしれない | 分かる |

2. 作成中・作成予定リスト: same columns and rows; a slot not built yet says 未作成 on its progress
   row and わからない below it.

3. 確認済みリスト

| No. | 名前 | 採用した音 |
| --- | --- | --- |
| 1 | **TICK** | 確認済み (S3) |
|  | 文字の入力ごと、0.0〜0.05 秒 | S2 より軽い |
|  | PS1 SPU | 1-1 差なし |
|  | https://www.youtube.com/watch?v=VIDEO_ID&t=12s 0:12.0〜0:12.1 | ほぼ分からない |

```sh
cd <worktree> && JOSH_BOARD_CODEC_SOUND=2 pnpm josh run:board --theme codec
```

V でサウンドデモ、1〜3 または ↑ ↓ でスロット切替。
