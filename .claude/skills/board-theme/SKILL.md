---
name: board-theme
description: Show a `run:board` look change on the live board's demo mode or as a printf; build add-on themes from the original measured on video. Read it unasked before proposing or filing a theme or board look change — not a fix restoring the look — and before proposing or changing how `run:board` is served to a remote client.
---

# Show and build run:board looks

A theme is an add-on package `@joshuafolkken/josh-theme-<name>` in its own repository, made with
`pnpm josh theme:new <name>`. kit holds only the theme host, the layout and the motion check. Writing
and publishing one: [`docs/board-theme-authoring.md`](../../../docs/board-theme-authoring.md) — the
single source; this skill copies none of it.

Steps 0, 1, 2 and 4 → the `josh-theme` plugin's [author skill](../../../.claude-theme/skills/board-theme-author/SKILL.md), plus the lines below.

| Read | When |
|---|---|
| [What a theme carries](../../../.claude-theme/skills/board-theme-author/theme-rules.md) | Deciding a theme's items, events, places, timing, names |
| [Motion](../../../.claude-theme/skills/board-theme-author/theme-motion.md), [check](theme-motion-check.md) | An effect's time, motion, period or pace; the frame rate |
| [Sound](../../../.claude-theme/skills/board-theme-author/theme-sound.md), [fit](../../../.claude-theme/skills/board-theme-author/theme-sound-fit.md), [check](../../../.claude-theme/skills/board-theme-author/theme-sound-check.md), [report](../../../.claude-theme/skills/board-theme-author/theme-sound-report.md) | Deciding and building its sounds |
| [From video](../../../.claude-theme/skills/board-theme-author/theme-video.md) | Finding and measuring the original's look and sound |
| [Fidelity](../../../.claude-theme/skills/board-theme-author/theme-fidelity.md) | The three stages; a scene; auditing; the closing list |
| [Finishing](../../../.claude-theme/skills/board-theme-author/theme-finish.md) | The finish stage: wording, reading time, placing, working |
| [Wiring](theme-wiring.md) | Placing the look by kit's layout and checking it; viewing from a work tree |
| [Split](theme-split.md), [render cost](render-cost.md) | Filing |
| [Export](theme-export.md), [add-on session](theme-export-addon.md), [pitfalls](theme-export-pitfalls.md), [add-on pitfalls](theme-export-addon-pitfalls.md) | Moving a kit built-in theme out to its own add-on package |
| [Serving](serve-design.md) | Serving the board to a remote client (browser, app) |

The order: the theme is built in its own repository → the live board's demo mode shows it (`/`, the theme's
key, `s` `a` `d` `w` `q` `e`) → bases of the real board's shape check it. No throwaway JS demo.

## 0. Show the change

- Also before filing a look change; the demo mode runs in the work tree that holds the change.

## 1. Pick the subject

- Candidates: #8384.
- No asset file and no recorded sound of the work in the repository: #8365.

## 2. Measure the original

- The study stage is stricter than `principles.md` → "reproduce-first".

## 3. Build it in the add-on repository

- A no-filing request → the `producer`: one request starts it; requests arriving while it builds go
  to the same unit, taken in turn; the work is kept on a working branch
  (`prompts/collaboration-workflow/no-filing.md`).
- An Issue → the usual lanes.
- Decide yourself how what you found maps to IDLE / PROGRESS / ROW / NOTICE / OPENING / ENDING and
  the ground look, and build. The user reviews the result, not a menu of options.
- Time, motion, periods and paces: [motion](../../../.claude-theme/skills/board-theme-author/theme-motion.md).
- Name each part's source in its code comment: [from video](../../../.claude-theme/skills/board-theme-author/theme-video.md) → "Catalogue".
- Start from `pnpm josh theme:new <name>`; place every part by kit's layout and check it on real
  bases: [wiring](theme-wiring.md).
- Sound: decide it by waveform values ([sound](../../../.claude-theme/skills/board-theme-author/theme-sound.md)).

## 4. Show it

- Every reply: the one view command alone in its code block, no trailing comment —
  `cd <theme repository> && pnpm build && pnpm josh run:board --theme <name>`; then `/`, the theme's
  key and `s` `a` `d` `w` `q` `e`.
- The view command names the repository holding the latest commit → the reply says when it changed
  from the last command given (the user's rule, 2026-12-07). A work tree's run and its served board:
  [wiring](theme-wiring.md) → "Viewing the add-on".
- Write "behavior checked, look unchecked"; for sounds, "unchecked by ear". You see neither color nor
  motion: check places on a text capture and say which parts you checked.
- Take fixes as "the theme's key and the event's key". When an instruction reads two ways, say how
  you read it and go on.
- Report every departure from the original or the brief and every value chosen to fill a
  measurement gap; list an addition already built apart.
- Before a change the user "may revert", keep a copy of the current version under another name.

## 5. File the Issue once the user decides

- Only after the finish stage, when the user says to file it (`kickoff new`, with `--wip <name>`:
  `docs/how-to/land-a-wip-branch.md` → "Hand the branch to a run"). The Issue describes
  the theme as it then is: an homage with the user's own design. Scope: the theme repository's
  finished branch taken in unchanged, a PR and the merge (`prompts/collaboration-workflow/no-filing.md` →
  "finish").
- Two cases:
  - The look exists only as a description or a demo, and a lane will build it → the bullets from
    "The brief carries the decided numbers" to "leaves the existing themes' look unchanged" and
    "Split into children" apply.
  - The theme is built and decided on a branch of its repository → the Issue only lands that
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
  the replace list ([finishing](../../../.claude-theme/skills/board-theme-author/theme-finish.md) → "Wording"), letter-spaced forms too → 0 hits. A
  name kept on the user's decision → list it with the reason.
- The Issue body and the PR body carry a correspondence table:
  - words replaced (original → now);
  - effects and sounds changed from the original;
  - words kept on the user's decision, each with its reason;
  - sounds ([sound](../../../.claude-theme/skills/board-theme-author/theme-sound.md) → "The original's sound"): a sound effect "synthesised from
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
- Publishing and releasing the package → [`docs/board-theme-authoring.md`](../../../docs/board-theme-authoring.md).
- Before a theme PR opens → the repository's `pnpm test` passes (mandatory; its `motion.test.ts` runs
  kit's `motion_suite`, the per-frame motion check). A change to kit's host or layout → `pnpm josh
  test:related scripts/run/board/run-board-motion-*x*.test.ts` too ([motion check](theme-motion-check.md)).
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
- A failure met while moving a theme out (kit or add-on session) → record it in
  [pitfalls](theme-export-pitfalls.md) and fix the step that prevents it, in the same work, unasked.
- A rule added to this skill → put it in the file it belongs to; a file at its byte ceiling →
  `prompts/collaboration-workflow/residency.md` → "at-ceiling" (a split-off file gets its row in
  the "Read | When" table); report which.

## Examples

Built from a JS demo, before themes were add-on packages:

- trace: epic #8357; demo code in its children's comments, #8352–#8370.
- wopr typing effect: epic #8377 (#8375, #8376); demo code:
  https://github.com/joshuafolkken/kit/issues/8376#issuecomment-7039783569
- Demo-vs-implementation comparison:
  https://github.com/joshuafolkken/kit/issues/8354#issuecomment-7039850496
