# Check and report a motion change

Read from [motion](theme-motion.md) → "Check and report" before reporting a motion change.

## Compare by running

- Run the real frame loop on a virtual clock; hash every write with smoothness on and off, and
  compare the screen at every 50 ms boundary.
- Start the emulated terminal from the base (`copy_of(cells)`, as `run-board-motion-fixture.ts`
  does): a blank start leaves never-written cells and shows false boundary differences (trace).
- Smoothness off → every theme's output identical to before the change.
- Smoothness on → only the intended effect differs; its boundaries equal.
- A period's step less than a frame before a tick delays that tick's frame by up to a frame:
  expected; list it, do not call those boundaries equal.
- A spinner or frozen ring shows only while the board has a running lane: check on a base with one.

## Report

- What you compared (`board:replay` goldens, a replay's hashes), for both modes.
- For each effect converted, its step before and after (cells or rows a step), and each coarse
  block left with why.
- A heavy motion: frames, bytes, CPU, frames over the frame time. A motion through idle: idle frames
  a second, bytes a second and CPU, smoothness on vs off.
- Mark each number hand-computed or measured. Screen not seen → say so. Measured while other work
  shared the machine → say so; a single CPU spike is noise.

## The table for the user

- One row per effect to look at. Columns: row number, sub-numbered from the item (`A14-1`) / item /
  demo key (scene) / seconds after the key press / how long it lasts / where on the board / movement
  per 50 ms (today → now) / frames off → on (measured) / frames over the frame time.
- Under it, the view command (`SKILL.md` → "4. Show it").
