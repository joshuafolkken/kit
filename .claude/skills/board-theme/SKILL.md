---
name: board-theme
description: Show a `run:board` look change on the live board's demo mode or as a printf; build themes and effects directly in kit from the original measured on video. Read it unasked before proposing or filing a theme or board look change — not a fix restoring the look — and before proposing or changing how `run:board` is served to a remote client.
---

# Show and build run:board looks

Kit-only. A theme is a row in `scripts/run/board/run-board-theme-defs.ts` (`THEME_DEFS`: board name,
opening line, typing voice, typed end, sound score) and a module the theme host draws
(`run-board-theme-registry.ts`, `run-board-theme-<value>-*.ts`).

| Read | When |
|---|---|
| [What a theme carries](theme-rules.md) | Deciding a theme's items, events, places, timing, names |
| [Motion](theme-motion.md), [check](theme-motion-check.md) | An effect's time, motion, period or pace; the frame rate |
| [Sound](theme-sound.md) | Deciding and building its sounds |
| [From video](theme-video.md) | Finding and measuring the original's look and sound |
| [Fidelity](theme-fidelity.md) | The three stages; a scene; auditing; the closing list |
| [Finishing](theme-finish.md) | The finish stage: wording, reading time, placing, working |
| [Wiring](theme-wiring.md) | Placing the look by kit's layout and checking it |
| [Split](theme-split.md), [render cost](render-cost.md) | Filing |
| [Serving](serve-design.md) | Serving the board to a remote client (browser, app) |

The order: the theme is built directly in kit → the live board's demo mode shows it (`/`, the theme's
key, `s` `a` `d` `w` `q` `e`) → bases of the real board's shape check it. No throwaway JS demo.

## 0. Show the change

- Before proposing or filing a look change, unasked:
  - It moves → the live board's demo mode, in the work tree that holds the change (step 4).
  - It does not move → a `printf` command in the reply that prints the frame before and after the
    change, for the user to paste into a terminal — you cannot see the screen.
- Base the `printf` on a real colored frame, taken afresh for each proposal, never a hand-drawn board:
  `FORCE_COLOR=3 pnpm josh run:board --once --theme <theme> > .josh/tmp/scratch/<theme>-frame.ans`.
- Skip it for a fix that only restores the existing look.

## 1. Pick the subject

- Candidates: #8384.
- Decide every item of [what a theme carries](theme-rules.md) → "Checklist" before asking for approval.
- Names of the work as text on the board → [finishing](theme-finish.md) → "Wording". No asset
  file and no recorded sound of the work in the repository (#8365, [sound](theme-sound.md)).
- A logo: an exact copy of the work's logo in the repository is the user's call per theme — ask. A
  plain mark drawn in characters needs no asking.

## 2. Measure the original

- The study stage ([fidelity](theme-fidelity.md) → "Three stages"): reproduce the original
  faithfully, stricter than `principles.md` → "reproduce-first": invent no element, shape, motion,
  value or sound. A degraded copy is not acceptable ([fidelity](theme-fidelity.md) → "Inspired by
  the original").
- An addition of our own → none: such touches are the user's, in the finish stage.
- Find and read the original yourself from video: [from video](theme-video.md). Do not ask the user
  for timestamps or screenshots.
- Write down colors (hex), characters, speeds and the order of motion. Keep only the numbers.
- What you could not confirm on a frame is written "unconfirmed", never filled from memory.
- Copy the text, order, colors and layout an image shows as they are. Report what you filled in from
  memory or invention.
- A terminal draws no true curve: line characters are smooth but thin, blocks bold but square — let
  the user compare both.

## 3. Build it in kit

- A no-filing request → the `producer`: one request starts it; requests arriving while it builds go
  to the same unit, taken in turn; the work is kept on a working branch
  (`prompts/collaboration-workflow/no-filing.md`).
- An Issue → the usual lanes.
- Decide yourself how what you found maps to IDLE / PROGRESS / ROW / NOTICE / OPENING / ENDING and
  the ground look, and build. The user reviews the result, not a menu of options.
- Time, motion, periods and paces: [motion](theme-motion.md).
- Name each part's source in its code comment: [from video](theme-video.md) → "Catalogue".
- Place every part by kit's layout and check it on real bases: [wiring](theme-wiring.md).
- Sound: decide it by waveform values ([sound](theme-sound.md)).

## 4. Show it

- Every reply: the one view command alone in its code block, no trailing comment —
  `cd <work tree> && pnpm josh run:board --theme <value>`; then `/`, the theme's key and
  `s` `a` `d` `w` `q` `e`.
- Run from a work tree → `pnpm josh` resolves its dependencies from the checkout's `node_modules`,
  and `run:board --theme <value>` shows the running runs (measured 2026-11-26).
- Handing the served board's start command (`pnpm josh run:board --serve <port>`) → it needs the work
  tree's own built bundle; quote `pnpm josh worktree:seed`'s last line (`.claude/agents/producer.md`), and
  give the terminal board's (`pnpm josh run:board`) from the same work tree beside it, so the two compare.
- Write "behavior checked, look unchecked"; for sounds, "unchecked by ear". You see neither color nor
  motion: check places on a text capture and say which parts you checked.
- Take fixes as "the theme's key and the event's key". When an instruction reads two ways, say how
  you read it and go on.
- Report every departure from the original or the brief and every value chosen to fill a
  measurement gap; list an addition already built apart.
- Before a change the user "may revert", keep a copy of the current version under another name.

## 5. File the Issue once the user decides

- Only after the finish stage, when the user says to file it (`kickoff new`). The Issue describes
  the theme as it then is: an homage with the user's own design. Scope: the finished branch taken
  in unchanged, a PR and the merge (`prompts/collaboration-workflow/no-filing.md` →
  "finish").
- Two cases:
  - The look exists only as a description or a demo, and a lane will build it → the bullets from
    "The brief carries the decided numbers" to "leaves the existing themes' look unchanged" and
    "Split into children" apply.
  - The theme is built and decided on a work branch (`wip/<name>`) → the Issue only lands that
    branch: "Landing" below applies, and those detailed-body bullets (functions to read, color
    assignment, rejected variants, numbers) are not written.
- Landing — the body is short and holds only:
  - the branch and the commit to take in;
  - this sentence: "Look, sound and wording are whatever that commit's code does. Nothing in this
    body or in the comments is a reason to change an effect. What may change, and the acceptance:
    `prompts/collaboration-workflow/no-filing.md` → "finish"." (There: tests; lint,
    type and quality-limit reshaping with no behavior change; merging main. The output recorded
    right after taking the branch in equals the output at the PR.)
  - the correspondence table below.
- Not written in a landing body: an explanation of the implementation, expected results, per-effect
  acceptance criteria — the code carries them.
- An Issue that carries stale plans or refusals for the same branch → close it and file a new one,
  never rewrite it. Closing is the user's instruction to give.
- Both cases: the 0-hit search, the correspondence table, the golden replay and the motion test
  below.
- Before handing the branch over → search the theme's sources, tests and goldens for every name on
  the replace list ([finishing](theme-finish.md) → "Wording"), letter-spaced forms too → 0 hits. A
  name kept on the user's decision → list it with the reason.
- The Issue body and the PR body carry a correspondence table:
  - words replaced (original → now);
  - effects and sounds changed from the original;
  - words kept on the user's decision, each with its reason;
  - sounds ([sound](theme-sound.md) → "The original's sound"): a sound effect "synthesised from
    measured values, no recording"; a tune "original's note sequence → arranged".
- Found but not started in the session → out of the brief; list it in the reply for the user.
- The brief carries the decided numbers and the existing behavior that must not change, and lists
  the items kept as in the original apart from the items changed on purpose.
- **The Issue body names the work tree or commit that holds the look**, never a later comment — #8354
  started implementing before a comment was read. Write: colors, characters, speeds and odds follow
  that code; what it lacks (disable conditions, simultaneous typing, existing behavior) follows the
  body.
- Write the render-cost conditions in the body and the acceptance criteria — a light look on one
  base proves nothing: [render cost](render-cost.md) → "When filing".
- The body names the functions to read, the rejected variants (not implemented), the built look's
  shortcuts (the real behavior wins), and which element takes which color (rules, text inside the
  rules, the waiting mark, gauges) — numbers without the assignment caused #8354's two misses (#8390).
- **Write in the body and the acceptance criteria that the new effect leaves the existing themes'
  look unchanged** (#8376).
- A look approved or changed → record its golden replay in that PR: `docs/josh-commands-board.md` →
  "`josh board:compare`".
- Before a theme PR opens → `pnpm josh test:related scripts/run/board/run-board-motion-*x*.test.ts`
  passes (mandatory; the per-frame motion check over every theme, size and scene).
- Split into children: a seam child, then parallel effect children ([split](theme-split.md)); each
  takes the look's drawing in unchanged and places it by kit's layout ([wiring](theme-wiring.md)).

## 6. After the first merge

- **Compare the implementation's commit with the work tree or commit the Issue named**, comment the
  matches and the differences on the Issue, and file each difference as a fix Issue — #8354's
  comparison caught three (#8390, #8391).
- Comment the real board's `--timing` values on the Issue once every effect child has merged:
  [render cost](render-cost.md) → "After every effect child has merged".

## Working rules

- Gather the points the user finds by eye and hand them over as one piece of work, in one brief that
  holds everything. Record on the Issue only the decisions that stay as the spec.
- Keep investigation and implementation in separate pieces of work; finish the implementation first.
- Never let two pieces of work touch the same file at once; files apart may go in parallel. The agent
  that built a theme also takes its fixes.
- While the look is being tuned, tests and the gate wait for the finish:
  `prompts/collaboration-workflow/no-filing.md` → "finish".
- Two defects of one shape → stop fixing one at a time; find that shape in every theme's code.
- Read a request no wider than it is: fixing a value shown as `--` changes no effect.
- A request on look, effects or sound that holds for every theme → write it into this skill in the
  same work, unasked; say in the reply what was added.
- A proposal holds as themes grow; one whose cost grows with their number (preloading all) comes
  with that cost at a larger count.
- A request for one theme, clearly a rule for all → the same. Ask only where it collides with a
  rule of the user's or may not be general.
- A rule added to this skill → put it in the file it belongs to; a file at its byte ceiling →
  `prompts/collaboration-workflow/residency.md` → "at-ceiling" (a split-off file gets its row in
  the "Read | When" table); report which.

## Examples

Built from a JS demo, before themes were built in kit directly:

- trace: epic #8357; demo code in its children's comments, #8352–#8370.
- wopr typing effect: epic #8377 (#8375, #8376); demo code:
  https://github.com/joshuafolkken/kit/issues/8376#issuecomment-7039783569
- Demo-vs-implementation comparison:
  https://github.com/joshuafolkken/kit/issues/8354#issuecomment-7039850496
