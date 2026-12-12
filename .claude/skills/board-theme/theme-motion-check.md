# Check and report a motion change

Read before reporting a motion change. The rules it checks: [motion](../../../.claude-theme/skills/board-theme-author/theme-motion.md).

## Compare by running

- `pnpm josh board:smooth-check --save <before.json>` before the change, `--against <before.json>`
  after (`docs/josh-commands.md`); `--theme`, `--scene` narrow it, `--cells` lists the cells.
- Smoothness off → `saved: off SAME` for every theme × scene.
- Smoothness on → only the intended effect's `on` is DIFF; its boundaries EQUAL.
- A period's step less than a frame before a tick delays that tick's frame by up to a frame:
  expected; list it, do not call those boundaries equal.
- A spinner or frozen ring shows only while the board has a running lane: check on a base with one.
- An intended `on` DIFF → record again: `docs/josh-commands.md` → "`josh board:smooth-check`".

- Smoothness check: run the real frame loop on a virtual clock; start the fake terminal from the
  base (`copy_of(cells)`), not empty (an empty start shows the 50 ms boundaries as mismatched).

## Report

- What you compared (`board:replay` goldens, `board:smooth-check`), for both modes.
- For each effect converted, its step before and after (cells or rows a step), and each coarse
  block left with why.
- A heavy motion: frames, bytes, CPU, frames over the frame time. A motion through idle: idle frames
  a second, bytes a second and CPU, smoothness on vs off.
- Something slow → its numbers and a proposal that makes one frame cheaper; never propose a lower
  frame rate.
- Time smooth frames with `pnpm josh board:bench --smooth`: a quiet machine, 3 runs in separate
  processes; a frame over the budget in one run of three is noise.
- Mark each number hand-computed or measured. Screen not seen → say so. Measured while other work
  shared the machine → say so; a single CPU spike is noise.
- A wall-time number → the load average beside it. Low-power mode or other load (over 100 was seen)
  gives no usable frame times: wait, or say the numbers are not usable.

## The table for the user

- One row per effect to look at. Columns: row number, sub-numbered from the item (`A14-1`) / item /
  demo key (scene) / seconds after the key press / how long it lasts / where on the board / movement
  per 50 ms (today → now) / frames off → on (measured) / frames over the frame time.
- Under it, the view command (`SKILL.md` → "4. Show it").
