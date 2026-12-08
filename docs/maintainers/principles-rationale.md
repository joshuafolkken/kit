# Principles — rationale

Rationale behind `prompts/collaboration-workflow/principles.md`.

## Why AGENTS and GEMINI are pointers

`AGENTS.md`, `GEMINI.md` and `CLAUDE.md` used to be three near-identical copies of the same rules,
which meant one rule change had to be written three times and reviewed three times, and all three
sat within 1 KB of the resident ceiling (joshuafolkken/kit#963). That is the clone the rules
themselves prohibit — "No clones — single-source" in `CLAUDE.md` — so the document that wrote the
prohibition was violating it. The rules were single-sourced in `CLAUDE.md` and the other two became
pointers.

The two pointers once each carried a "Why this file is a pointer" section restating this paragraph,
beside the same statement at the top of `CLAUDE.md` and in `single-source-rules.md`. Four copies of
one explanation is the same clone at a smaller scale, so the pointers were cut to the pointer
sentence and the prohibition on copying rules back (joshuafolkken/kit#2894).

`scripts/document/ai-document-pointers.test.ts` keeps it that way mechanically: it fails when a rule
body reappears in a pointer, when the pointer sentence disappears, or when `CLAUDE.md` stops saying it
is the single source. The pointers carry only their tool-specific line; the shared reading for other
agents lives once, in `principles.md`'s section on agents other than Claude Code.

## The include line, and what has not been verified

`AGENTS.md` carries no include directive, only the sentence. `GEMINI.md` carries an `@CLAUDE.md`
line because Gemini CLI documents that import syntax, which pulls the file in rather than relying on
the agent to open it; it is written alongside the prose pointer rather than instead of it, so an
agent that does not understand the syntax still reads the sentence. The tools that read `AGENTS.md`
document no equivalent, so inventing one would put a line in that file no reader acts on.

**Neither form has been verified against Codex, Cursor or a live Gemini CLI.** Only Claude is in use
here, and that decision is recorded in joshuafolkken/kit#970 under `## Decisions`. When a tool that
does not follow the pointer comes into use, it is handled separately at that point.

## Why clone:scan exists

The no-clones trigger — "the moment you are about to replicate" — relied on self-awareness, with no
way to check that it held: `sonarjs/no-identical-functions` sees only within one file. `josh
clone:scan` was added as the measurement that rule lacked (joshuafolkken/kit#2217).

## An application of simplicity-first

joshuafolkken/kit#2329: a bare `#N` leaked into session-facing output, and the `Stop` hook made the
whole reply be reissued, which duplicated it. The naive answer was to strengthen the hook that
scolds; the elegant answer was to fix the printer that supplied the bare `#N`. With the material
gone, the scolding fires less often by itself.

## Why quality-priority puts simplicity above performance and cost

quality-priority used to hold complexity, duplication, performance and AI cost equal, and sent an
unresolvable conflict to the owner. On 2026-12-04 the owner set the order for production, in
their words translated: "The priority in production: simple implementation > performance > cost …
the most important thing in production. Do not make it complex." Simplicity matters most when building; complexity is what to avoid. Correctness stays above it — the
order is about how to build, not whether the result works. Duplication stays inside simplicity
because no-clones is part of keeping one implementation; the owner's words did not rank it
separately.

## Why a shape other than the simplest stops before it is built

On `wip/board-sound-ready` a builder met a failure case (the browser's sound worker script did not
arrive within 5 s) and, on its own, built a backup path: the page's main thread synthesized instead,
a second way to do the same job with a branch to switch between them. The main line then
recommended keeping it, although the owner had just set simplicity above performance and cost. The
simple shape was no second path: fail visibly (silent plus the failure mark) and try the worker
again at the next ask. On 2026-12-04 the owner said, in their words translated: "Do not implement a
wrong decision like this one on your own. Update the instructions. This needs confirmation."

Tier A let a reversible design choice proceed, and a fallback path looked reversible and
clearly better. quality-priority now names every non-simple shape as complexity that stops for the
owner before it is built, with the simple shape as the recommendation; decision-autonomy excepts it
from Tier A, and the human-stop registry lists it. An agreed requirement that forces a second path
(here, "never silence") goes back to the owner too, rather than being implemented.

## Why every wait shows a signal

The rule lives in `prompts/performance.md` → "待ちの印"; it is recorded here because it is a principle
for everything built, not a board detail. The owner asked repeatedly for a box on `run:board` while
the foreground waited for background work, and on 2026-12-04 made it general, in their words
translated: "I have insisted on a box whenever the foreground waits for background work; this policy
applies to everything, not only kit or the board." The form is free (a box, a spinner, a progress sign); a silent wait is the violation.

## Why concise-prose exists

Prose the agent wrote kept coming out long, and the owner trimmed it afterwards: 20 commits titled
`Shorten` / `Trim` / `Condense`, and 373 lines over 400 characters across the docs, prompts and skills
(joshuafolkken/kit#3865).

The "冗長さ" goal in quality-priority covers duplication only, so no rule said how to write. The
recurring patterns — a packed paragraph, history in the body, heavy bold, restatement and meta
sentences — each became one bullet of the rule.

## Why concise-reply exists

concise-prose covers what is written to files, not the chat reply. Replies reporting two filings ran
to about 1,100 characters — a table and four paragraphs — where the owner wanted the conclusion, the
points and the next step (joshuafolkken/kit#5328). A local memory note only reached the session that
loaded it and never a consumer, so `stop:guard` measures the reply instead.

Ordering alone left replies ending at uncertainty without an actionable next step
(joshuafolkken/kit#7480). The existing section now specifies an action, waiting conditions and a
verification method. Content judgment stays with the agent; the length guard, fixed-output exception
and consultation/implementation boundary keep their existing scope.

The section once also spelled out what the `Stop` hook already refuses, so the same rule lived in two
places and one of them drifted on each fix (joshuafolkken/kit#9520). Those items now live only in
the refusal each rule prints:

- The close line, and tables or lists placed after it — `reply-close`
  (`scripts/rules/reply-close.ts`).
- The owner of a recommended deferral (`#N`, a filing draft or the reason it is not tracked) and the
  start condition as a blocked-by declaration — `deferral-owner` (`scripts/rules/deferral-owner.ts`).
- The prose limit — `concise-reply` (`scripts/rules/concise-reply.ts` → `PROSE_LIMIT`).
- How to answer a refusal: send only the missing close, or the shortened reply once — the refusals
  of `reply-close` and `concise-reply`.

An item no hook refuses stays in the section.

## Why a remedy for defects never halts evolution

Asked about the number of defects, the agent proposed pausing new optimizations as the root fix
(joshuafolkken/kit#4492). The owner's policy is to keep evolving and to prevent defects without
stopping; when something is done is decided by priority. No prompt said so, so each new session made
the same proposal again.

The rule names the alternative — mechanisms that prevent defects while work
continues — so the agent has something to propose instead.

## Why no-filing work merges parallel branches and leaves the stash to the user

The no-filing procedure lives in `prompts/collaboration-workflow/no-filing.md`. Two of its
instructions carry a reason the agent needs in order to apply them to a case the text does not name:

- Parallel `wip/<name>` branches are merged into one before the finish. Each extra branch pays its
  own gate, review, run, CI and merge, and the one merged later takes `main` in again.
- Existing changes in the main checkout are shown to the user, who is asked to commit, move or
  discard them. Those changes belong to the user, who alone knows which of the three is right
  (joshuafolkken/kit#8973).

Both reasons were once dropped, along with the rule that only "merge it" authorizes a merge, when
`principles.md` sat at its byte ceiling and sentences were trimmed to make room for new ones
(joshuafolkken/kit#9305). The procedure moved to its own document, the three points came back, and
the at-ceiling rule (`residency.md` → "at-ceiling") now forbids trimming to fit.
