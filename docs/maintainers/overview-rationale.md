# Collaboration workflow — rationale

Rationale behind `prompts/collaboration-workflow/overview.md` and the topic files beside it, one section per topic; the Issue history of each rule is on its Issue.

## Workflow overview

Rationale behind `prompts/collaboration-workflow/overview.md`.

### Why the session language defaults the way it does

- Dialogue defaults to `ja` when `JOSH_SESSION_LANG` is unset, empty or has no `.env`: a one-word
  prompt gives no language to detect, and the session drifts toward the surrounding English.
- Issue and PR titles stay English to keep the Issue list scannable and the branch names
  `pnpm josh git` derives from them ASCII.
- Code comments, test titles and commit messages follow the repository's code conventions, an axis
  separate from a developer's personal language.
- A script's standard output and fixed Telegram labels are not text the agent writes, so they stay
  English. A comment a script posts is read by the developer, so its prose follows
  `JOSH_SESSION_LANG` through `session_language` (`scripts/josh/session-language.ts`); only the
  headings, markers, ledger lines and decision phrases other code matches stay English.
- A Telegram body a script composes (the idle, shortfall, park and strand notices) is read by the
  developer too, so its sentences follow `JOSH_SESSION_LANG`. The event stream keeps the English
  text of the same notice, like other script output, and so does the stderr `Recovery:` line.
- `JOSH_SESSION_LANG` is a personal setting, so it lives in the gitignored `.env`; it differs per
  consumer and per developer, and `josh sync` never overwrites it.
- The `UserPromptSubmit` hook injects the value once per turn whenever the variable is set — an
  explicit `ja` included — so the agent never has to read `.env`; it prints nothing only when the
  variable is unset, empty or has no `.env`, because the resident `CLAUDE.md` line already names the
  `ja` default (joshuafolkken/kit#3398). It was removed from `SessionStart` because the first turn
  resolved it twice. Scripts read the variable only to choose the language of prose they write;
  `session:lang` displays it.

## Principles

Rationale behind `prompts/collaboration-workflow/principles.md`.

### Why AGENTS and GEMINI are pointers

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

### The include line, and what has not been verified

`AGENTS.md` carries no include directive, only the sentence. `GEMINI.md` carries an `@CLAUDE.md`
line because Gemini CLI documents that import syntax, which pulls the file in rather than relying on
the agent to open it; it is written alongside the prose pointer rather than instead of it, so an
agent that does not understand the syntax still reads the sentence. The tools that read `AGENTS.md`
document no equivalent, so inventing one would put a line in that file no reader acts on.

**Neither form has been verified against Codex, Cursor or a live Gemini CLI.** Only Claude is in use
here, and that decision is recorded in joshuafolkken/kit#970 under `## Decisions`. When a tool that
does not follow the pointer comes into use, it is handled separately at that point.

### Why clone:scan exists

The no-clones trigger — "the moment you are about to replicate" — relied on self-awareness, with no
way to check that it held: `sonarjs/no-identical-functions` sees only within one file. `josh
clone:scan` was added as the measurement that rule lacked (joshuafolkken/kit#2217).

### An application of simplicity-first

joshuafolkken/kit#2329: a bare `#N` leaked into session-facing output, and the `Stop` hook made the
whole reply be reissued, which duplicated it. The naive answer was to strengthen the hook that
scolds; the elegant answer was to fix the printer that supplied the bare `#N`. With the material
gone, the scolding fires less often by itself.

### Why quality-priority puts simplicity above performance and cost

quality-priority used to hold complexity, duplication, performance and AI cost equal, and sent an
unresolvable conflict to the owner. On 2026-12-04 the owner set the order for production, in
their words translated: "The priority in production: simple implementation > performance > cost …
the most important thing in production. Do not make it complex." Simplicity matters most when building; complexity is what to avoid. Correctness stays above it — the
order is about how to build, not whether the result works. Duplication stays inside simplicity
because no-clones is part of keeping one implementation; the owner's words did not rank it
separately.

### Why a shape other than the simplest stops before it is built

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

### Why every wait shows a signal

The rule lives in `prompts/performance.md` → "待ちの印"; it is recorded here because it is a principle
for everything built, not a board detail. The owner asked repeatedly for a box on `run:board` while
the foreground waited for background work, and on 2026-12-04 made it general, in their words
translated: "I have insisted on a box whenever the foreground waits for background work; this policy
applies to everything, not only kit or the board." The form is free (a box, a spinner, a progress sign); a silent wait is the violation.

### Why concise-prose exists

Prose the agent wrote kept coming out long, and the owner trimmed it afterwards: 20 commits titled
`Shorten` / `Trim` / `Condense`, and 373 lines over 400 characters across the docs, prompts and skills
(joshuafolkken/kit#3865).

The "冗長さ" goal in quality-priority covers duplication only, so no rule said how to write. The
recurring patterns — a packed paragraph, history in the body, heavy bold, restatement and meta
sentences — each became one bullet of the rule.

### Why concise-reply exists

concise-prose covers what is written to files, not the chat reply. Replies reporting two filings ran
to about 1,100 characters — a table and four paragraphs — where the owner wanted the conclusion, the
points and the next step (joshuafolkken/kit#5328). A local memory note only reached the session that
loaded it and never a consumer, so `stop:guard` measured the reply instead. That length guard was
removed: a guard checks facts of a tool call, not the prose shape of a reply, and its refusal only added
a rewrite round trip (`residency.md` → 第 1 問). The rule stays in the section.

Ordering alone left replies ending at uncertainty without an actionable next step
(joshuafolkken/kit#7480). The existing section now specifies an action, waiting conditions and a
verification method. Content judgment stays with the agent; the fixed-output exception and
consultation/implementation boundary keep their existing scope.

The section once also spelled out what the `Stop` hook already refuses, so the same rule lived in two
places and one of them drifted on each fix (joshuafolkken/kit#9520). Those items now live only in
the refusal each rule prints:

- The close line, and tables or lists placed after it — `reply-close`
  (`scripts/rules/reply-close.ts`).
- The owner of a recommended deferral (`#N`, a filing draft or the reason it is not tracked) and the
  start condition as a blocked-by declaration — `deferral-owner` (`scripts/rules/deferral-owner.ts`).
- How to answer a refusal: send only the missing close, with no resend of the shown reply — the
  refusal of `reply-close`.

An item no hook refuses stays in the section.

### Why a remedy for defects never halts evolution

Asked about the number of defects, the agent proposed pausing new optimizations as the root fix
(joshuafolkken/kit#4492). The owner's policy is to keep evolving and to prevent defects without
stopping; when something is done is decided by priority. No prompt said so, so each new session made
the same proposal again.

The rule names the alternative — mechanisms that prevent defects while work
continues — so the agent has something to propose instead.

### Why no-filing work merges parallel branches and leaves the stash to the user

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

## Operating rules

Rationale behind `prompts/collaboration-workflow/operating-rules.md`.

### Rules that moved to their single source

`operating-rules.md` used to restate, in Japanese and in full, rules whose single source lives
elsewhere. Each restatement was cut to a one-line pointer in joshuafolkken/kit#2893, so a rule
addition or wording fix is written once:

- **Auto-merge and the `completion` notification** were two full sections here ("Auto-merge (default
  for `fullrun`)" and "`completion` notifications only via `pnpm josh followup`") until
  joshuafolkken/kit#1187 single-sourced them into `.claude/skills/workflow-commands/followup.md`.
  That `fullrun` itself approves the merge, that an unresolved AI review finding blocks the merge even
  on an all-green CI, the post-merge `pnpm josh ms`, never sending the `completion` Telegram by hand,
  and running `pnpm josh followup` in the foreground all live there.
- **Explicit invocation** was the fourth copy, beside `CLAUDE.md`, the workflow skill's §0 and
  `backlogrun.md`. `CLAUDE.md` keeps it resident because it has to bind on a turn where no skill
  was loaded; §0 is the skill-side single source. The session-cut reading likewise has one source,
  `backlogrun-steps.md` → "The session cut is inside the invocation".
- **The `confirmation` stop notification** was a near-verbatim copy of the `CLAUDE.md` section.
- **The working-tree hold** was restated here so its trigger sat where a turn with no keyword would
  read it, together with why `kickoff` is exempt (joshuafolkken/kit#1799), why a release names its
  run (joshuafolkken/kit#1799) and why the unit is the working tree rather than the repository
  (joshuafolkken/kit#1091). All three are in `working-tree-hold.md`, and the trigger is resident in
  the workflow skill's `working-tree-hold.md`.
- **The overrides protection** was a near-verbatim copy of `.claude/skills/dependency-update/SKILL.md`
  §1–§2, which is now its single source.

Where each one lives now:

- **Auto-merge and `completion`** — `.claude/skills/workflow-commands/followup.md` → "`auto-merge` —
  Default `fullrun` behavior" and → "Completion notifications: always via `pnpm josh followup`"
- **Explicit invocation** — `CLAUDE.md` → "Explicit invocation required (MANDATORY)" (resident) and
  `.claude/skills/workflow-commands/SKILL.md` → "0. The rule that fires before any of them — explicit
  invocation" (the skill-side single source)
- **The `confirmation` stop notification** — `prompts/collaboration-workflow/rule-delivery.md` →
  "stop-notify"
- **The working-tree hold (`josh run:hold`)** — `.claude/skills/workflow-commands/working-tree-hold.md`
  → "The working-tree hold — one run per tree"
- **The overrides protection** — `.claude/skills/dependency-update/SKILL.md` → "1. Effective overrides
  live in the workspace — inspect both files"

### Why the index is the user's

A user sometimes stages on purpose, to keep a baseline snapshot to diff later changes against;
`git add` / `git add -A` / `git rm --cached` / `git restore --staged` overwrite it, and the index has
no history, so the overwritten state cannot be restored. Staging "to get a diff stat" or "to see an
untracked file as a diff" once destroyed exactly such a deliberate snapshot, which is why
investigation is read-only.

The prohibition is enforced by the distributed `.claude/settings.json` deny list. That list has no
"the user asked this turn" exception, so even an explicitly requested stage cannot be run by the
agent — the user runs it in their own terminal. A permanent mechanical guarantee was judged worth more
than an exception one command could route around (joshuafolkken/kit#850).

`Bash(git commit*)` is not a staging operation but sits on the same list. An agent refused `git add`
reaches next for `git commit -a` (stage every tracked file and commit), and refused that, for a bare
`git commit -m`; blocking flag by flag always left the last escape route open, so
joshuafolkken/kit#1075 widened the deny to the whole subcommand. An approved commit goes through
`pnpm josh git`, which spawns git from inside a node script and so is not matched.

### Why a handed-over stash is popped

An implementation written in conversation is sometimes stashed and handed to a run. The plan comment
on joshuafolkken/kit#3630 restored that stash with `git stash apply` and added "the executing side
does not drop it". The working-tree guard refuses `apply`, and the one authorized route,
`pnpm josh stash:pop "<message>"`, drops the stash after applying it — so the lane could satisfy
neither line, parked as `needs-decision`, and asked the owner how to apply it.

The owner's answer was to pop it: the applied content lands in the working tree and is committed from
there, so a kept stash has no use. That answer does not vary by Issue, so joshuafolkken/kit#3648
wrote it down once — the stash rule names the route, the plan-comment rule keeps the refused forms out
of a plan, and the guard's refusal tells a run that meets one to substitute `stash:pop` and record it
(Tier A). Keeping the stash remains possible, but only as the owner's decision, stated with its reason
in the plan.

## Upstream interrupt

Rationale behind `prompts/collaboration-workflow/upstream-interrupt.md`.

### Why there is no blocking test

The procedure has no "does this block the current work?" question, and its trigger is discovery
rather than the moment a defect starts to block.

- A blocking judgement is made under pressure to keep the work moving, so it tips toward "does not
  block" exactly when a workaround is most attractive.
- The line between blocking and non-blocking does not exist yet at discovery. A defect that looked
  harmless often bites first at the completion gate, after the work has already bent around it.
  Removing the judgement makes the rule fire before a stopgap enters the tree.
- Filing without asking is Tier A because filing is the action the rule already prescribes; a
  confirmation adds nothing.
- Some redundancy is an accepted cost. Stopping on a discovery the user would have waved through costs
  one round trip; waving through one that should have stopped lands a workaround in a repository
  distributed to every consumer. A rule applied every time beats a judgement that occasionally misses.
- Inside `backlogrun` only the reach of the stop narrows, to the one child. Filing and the workaround
  ban are unchanged, and those two are what keep a workaround out of the tree.

The `## Origin` backlink matters because the upstream Issue carries the defect while the originating
Issue carries the evidence; without the link the upstream Issue cannot be read later.

### Why third-party writes are Tier C

Filing without asking rests on the tracker being ours: a duplicate costs one backlog line, and a
filing, a stash and an Issue comment are all reversible and cheap. None of that holds for a repository
we do not own.

- A third-party Issue is published under the user's GitHub account, notifies watchers and is indexed
  by search. Closing it later undoes none of that, and it spends maintainer time nobody offered.
- The first-party flow gains no new friction from this split.
- The `third-party-write` row in `scripts/rules/delivered-rules.ts` uses the same computation as
  `pnpm josh repo:party` to refuse a third-party `gh api` or `gh … -R` write, and any GraphQL
  mutation, whose target it cannot read; reads pass. The session owner is pinned at session start.

### Why a correct diagnosis is not authorization

In sveltejs/kit#16623 the finding itself was correct and verifiable against the upstream source, yet
publishing it without explicit instruction was still the wrong procedure. The correctness of a finding
exempts nothing in the third-party section.

## Issue citation

Rationale behind `prompts/collaboration-workflow/issue-citation.md`.

### Why the rule exists

A running `backlogrun` reported progress as a list of bare numbers, and the owner pointed out that a
number alone says nothing about what the work is (joshuafolkken/kit#1758). The distributed documents
fixed Issue and PR **titles** in English but said nothing about how session output mentions an Issue,
so a bare number broke no rule.

Mentions before the work starts are covered too. "About to run", "waiting" and "out of scope" lists are
exactly where the reader meets numbers they have no context for; covering only after-the-fact reports
would fix half the complaint.

### Why issue:cite prints the line

The correct form needs a round trip to fetch each title, which is why mentions fell back to a bare
`#N`. `pnpm josh issue:cite` makes the cheap path and the correct path the same command.

### Why josh prints the citation form itself

A run copies josh's own output — a warning, a progress line, a refusal — into its reply verbatim, so a
bare `#N` printed by josh became a bare `#N` in the reply (joshuafolkken/kit#3424). An Issue
number therefore reaches a string only through `issue_cite`: `session_cite.issue` links it for what a
session reads, using a title only when the caller already holds one and the repository from the work
tree's `origin` rather than a `gh` call, and `issue_cite.plain_for` keeps `#N` for what GitHub renders
or a program parses. A line built from `plain_for` by a helper that also feeds GitHub or a parser is
linked where it is printed, through `session_cite.text`. `scripts/issue/session-cite-scan.test.ts`
refuses a bare `#${…}` assembled anywhere else. `plain_for` takes the reason its text is not printed
to the session as it is — `github`, `telegram`, `program`, `terminal` or `linked` — as a required
argument, and the reasonless form is not exported, so a call that does not state its justification
does not compile ([#6810](https://github.com/joshuafolkken/kit/issues/6810)).

Not every line josh prints is linked: a commit message, a PR body, a run event line or a Telegram body
keeps the plain `#N` its reader needs. A session copying one of those into a reply still cites it.

### Why the trigger is resident in CLAUDE.md

The rule fires the moment session output is about to name an Issue number, which happens on turns where
no workflow skill has been loaded. So the trigger and the format stay in `CLAUDE.md`'s Communication
section, short, and the body lives in the topic file.

### Why the Stop hook does not enforce it

The `Stop` hook once printed the citation lines for a bare `#N` in the reply (joshuafolkken/kit#3919),
and before that sent the reply back (joshuafolkken/kit#2247). The owner judged that output unwanted:
it repeated what the reply already said, and the chat renders the reply's own links correctly
(joshuafolkken/kit#4626). The rule is carried by the resident trigger and by josh printing the citation
form itself; the hook adds nothing.

## `gh` in REST

Rationale behind `prompts/collaboration-workflow/gh-rest.md`.

### Why GraphQL reads came back, behind a switch

The rule began as "REST only, avoid GraphQL" because a cloud session's egress answered GraphQL `403`
(joshuafolkken/kit#1022, joshuafolkken/kit#1024). The 5,000-per-hour REST core budget then became
the limit on parallel runs (joshuafolkken/kit#6718), and GraphQL is metered apart from it. The
2026-11-08 decision (joshuafolkken/kit#6784): remote sessions are not used for now, local reads use
GraphQL to spend less REST core, and a session GraphQL refuses reads through REST. So the refusal is
handled once, per session, in `scripts/gh/git-gh-transport.ts`, not by avoiding GraphQL everywhere.
The subcommand ban stays for a reason of its own: a subcommand bypasses the `scripts/gh/` exec
layer — the ETag reads, the request tally and the transport. GraphQL merge mutations stay blocked
(`rule-delivery-rationale.md`, `sync-rationale.md`); only reads moved.

### Why the document guard scans fences only

`scripts/gh/gh-document-guard.test.ts` scans fenced code blocks and nothing else. Extending it to
prose was measured: of 41 prose occurrences, 39 were either a quoted prohibition ("do not use
`gh issue create`") or a record of what a subcommand supports, so the guard would have needed an
allowlist of 25 entries — an allowlist that protects nothing (joshuafolkken/kit#1505). The guard stays
on fences, and the prose side is held by the rule's instruction-versus-quotation distinction in
`gh-rest.md` and that suite's marker tests.

## File edits do not carry the file's text in a command

Rationale behind `prompts/collaboration-workflow/file-edits.md`.

### Measured cost of whole-file rewrites

Measured on the joshuafolkken/kit#1251 run (joshuafolkken/kit#1260):

| Turn                   | Output tokens | What it was                                                     |
| ---------------------- | ------------- | --------------------------------------------------------------- |
| Fixing review findings | 11,104        | Whole-file rewrites of two files; the run's largest single turn |
| Another turn, same run | 3,282         | A whole-file rewrite                                            |

At an effective generation rate of about 87 tokens per second, **this one run spent about 2 minutes
45 seconds retyping lines that already existed.**

### Measured breakdown of command text

The breakdown measured from the transcript of the joshuafolkken/kit#1144 run
(joshuafolkken/kit#1150):

| Kind                  | Share     |
| --------------------- | --------- |
| tool_result           | 37.7%     |
| **Bash command text** | **30.2%** |
| thinking              | 24.9%     |
| text                  | 4.7%      |

The 97,042 tokens of Bash command text over 427 calls broke down as:

| Kind                             | Calls | Tokens     | Share     |
| -------------------------------- | ----- | ---------- | --------- |
| File edits as `python3 - <<'PY'` | 145   | **79,317** | **81.7%** |
| git / gh / pnpm                  | 140   | 12,716     | 13.1%     |
| Reads and searches               | 110   | 3,215      | 3.3%      |
| Other                            | 32    | 1,794      | 1.8%      |

**The edit scripts alone took about a fifth of the whole session's context.** They averaged 547
tokens a call, the largest 1,200–1,800. What costs most is not the total but that each one is counted
twice and stays in the context for the rest of the run: a write-back carries the body in both the
command and the file, and the command is re-read on every later request.

Re-measuring after the rule took effect is joshuafolkken/kit#1159.

### Why it is resident

The residency criterion (`residency.md`) comes down to one question:

> **Must the rule fire on a turn where no skill was loaded?**

Yes. File edits happen on turns where no workflow keyword was typed, and **no skill is loaded just
before an edit.** With the body in a skill, the rule would never fire — the same behavior as writing
the rule and then deleting it.

Even so, the resident side holds **only the trigger and the pointer**. These three points are what it
keeps, and they are enough to behave correctly:

1. Make a region-scoped edit with Edit; never write a region back through an interpreter or a heredoc
2. **Never widen Edit itself to the whole file** (joshuafolkken/kit#1260)
3. The criterion is whether the call carries the text wholesale, not which tool it is (a short
   `sed -i` is allowed)

The measurements, the allowed/refused table, the three conditions
under which a whole-file rewrite is allowed, and **the concrete interpreter forms**
(`python3 - <<'PY'` / `node -e` / `cat > file <<'EOF'`) live in `file-edits.md` and are left out of
the resident side: they are the kind of text an agent behaves correctly without, and is more
convinced with. **Moving the concrete forms to the pointer target is a move, not a deletion** — the
resident "an interpreter or a heredoc" carries the prohibited category, and `file-edits.md`'s table
carries the individual forms.

### Marker tests for `file-edits.md`

No suite pins the list below any more. joshuafolkken/kit#1260 added it as
`scripts/inline-edit-rule.test.ts`, and joshuafolkken/kit#1923 deleted that suite when phrase-pinning
tests gave way to structural document checks; `scripts/document/document-markers.test.ts`, which
replaced them, does not cover this rule. What is pinned today is the hook, not the wording:
`scripts/rules/file-body.test.ts` pins which commands carry a file body and that the refusal names
`file-edits.md`, and `scripts/rules/shell-body-rule.test.ts` pins that the `CLAUDE.md` file-edit line
is present. The list is kept as the record of what the deleted suite held (_the procedure_ in the list is
`file-edits.md`):

- The rule's trigger sentence and its criterion sentence are resident in `CLAUDE.md`
- The ban on whole-file rewrites ("never widen Edit to the whole file") is resident in `CLAUDE.md`
- The resident side points at the procedure
- The procedure holds the criterion, the allowed/refused table, the four `sed -i` conditions and the
  three conditions for a whole-file rewrite
- The three concrete interpreter forms (`python3 - <<'PY'` / `node -e` / `cat > file <<'EOF'`) are on
  neither the resident side nor the residency list, and are in the procedure
- The measurements (79,317 / 81.7% / 30.2% / 11,104 / 3,282) have not been pasted back onto the
  resident side or the residency list
- The residency lists (`.claude/skills/workflow-commands/SKILL.md` and
  `prompts/collaboration-workflow/residency.md`) name this rule

## Never put a body in shell double quotes

Rationale behind `prompts/collaboration-workflow/shell-body.md`.

### The incidents — two kinds of damage, one cause

A backtick and a `$` inside double quotes are evaluated before the command runs. In the
joshuafolkken/kit#1535 run late on 2026-09-07, this call ran `pnpm josh ms` and embedded its output
in the body:

```bash
gh api repos/{owner}/{repo}/issues/1535/comments -f body="… `pnpm josh ms` は …"
```

It **switched the lane's work tree to `main` and stopped the run**. Recovery was manual.

The same root reaches a second mouth. A backticked word (`` `owner/repo#` ``) in a body passed to
`pnpm josh followup --notify-message "…"` was replaced by an empty string, and the word vanished from
the first line of the Telegram notice (joshuafolkken/kit#1182, a child of joshuafolkken/kit#1176).
**Only the severity differs; the cause is the same.**

### Why `!` is not a trigger

Measured in this repository's execution environment (non-interactive zsh), inside double quotes:

| Character       | Fires?                                             |
| --------------- | -------------------------------------------------- |
| `` ` ``         | **Yes** (command substitution)                     |
| `$`             | **Yes** (variable expansion)                       |
| `!`             | No (history expansion is off when non-interactive) |
| `\$` / `` \` `` | No (the preceding backslash makes it literal)      |

A comment on joshuafolkken/kit#1198 said `!` fires too, but **it does not fire in this environment** (measured in
non-interactive zsh). It is not a trigger either — bodies containing "!" are everyday, and a hook
that refused on them would be exactly
["a hook that fires on the wrong turn"](../../prompts/collaboration-workflow/rule-delivery.md).

### Why no `gh` subcommand is written in an executable block

`gh issue comment` / `gh pr comment` have `--body-file` too, but this repository's distributed
documents do not put `gh` subcommands in executable blocks (`prompts/collaboration-workflow/gh-rest.md`,
`scripts/gh/gh-document-guard.test.ts`).

### The comments lost to `-f body=@`

`-f` and `-F` differ by one character, and `gh` exits 0 for either. In joshuafolkken/kit#2304 two park
comments were lost this way, and nobody knew they were broken until a person later looked at the Issue. That is why posting a
comment was narrowed to the single spelling `pnpm josh issue:comment`.

### Why `--body` and `--body-file` together are refused

Choosing a precedence would let a call meant to pass a file send the very inline string it was
avoiding. So passing both is refused rather than resolved in favor of either.

### Why it is a triggered delivery

**That writing a rule down is not enough to have it followed has been measured repeatedly in this
repository** ([`rule-delivery.md`](../../prompts/collaboration-workflow/rule-delivery.md)). So this rule
rides as one row of the joshuafolkken/kit#1524 mechanism, and the `shell-body` row of `pnpm josh rule:list` refuses the matching `Bash` call and
puts the rule in front of the run. The enumeration's row is `shell-body` in
`scripts/rules/delivered-rules.ts`, and the trigger it reads — which spellings carry a body inline and
what the shell does to that value — is in `scripts/rules/shell-body-trigger.ts`.

Some spellings are invisible to the trigger, so the resident line in `CLAUDE.md` stays. Delivery
reaches Claude Code alone (Codex / Gemini / Cursor run no hooks), and the rule must not shrink to the
spellings the pattern knows.

#### What the trigger cannot see

- **A path that posts over REST from inside node** (`pnpm josh propagate` and the like) never appears in
  a shell string
- **`gh api --input <file>`** keeps the body in a file, so it is safe to begin with
- **`-b` (the GitHub CLI's short `--body`) is not covered** — the same spelling is a branch name in
  `git checkout -b`, and refusing there would fire on the wrong turn
- **`-f title="…"`** is not covered: a title is a short phrase normalized to English, and no workflow
  puts a backtick in one

### Why the trigger reads the body, not the flag

Every example in this repository's prompts passes a placeholder (`-f body="<plan>"`), which is
harmless. A flag trigger would refuse on those turns too, where the rule is already followed. Only the
moment a body that actually holds a backtick or `$` lands in double quotes is a call whose text gets
executed.

### Marker tests for `shell-body.md`

- `scripts/josh/cli-body.test.ts` — a body holding backticks or `$` passes through a file unchanged,
  `-` reads stdin, readable non-regular paths (`/dev/stdin`, process substitution) open, and passing
  inline and file together is refused
- `scripts/rules/shell-body-trigger.test.ts` — it fires on the dangerous spellings and is silent on a
  placeholder, the `@file` form and an escaped `\$`. Firing and non-firing pairs pin that it fires
  whichever side of `body=` the quote sits on, that wrapping in `$( … )` does not exempt a backtick,
  and that a quote inside `$( … )` does not cut the capture short
- `scripts/rules/delivered-rules.test.ts` — the triggers above are wired to the enumeration's row, and
  it is silent for non-`Bash` tools
- `scripts/rules/shell-body-rule.test.ts` — the resident line points at the procedure, and the message
  carries the damage, the safe spelling and the reissue instruction. **It pins this list too** — the
  list once credited a suite with a case it did not have (stdin `-`), a line that read as coverage and
  was not. The list moved here from the procedure in joshuafolkken/kit#3179

## Independent calls go in the same turn

Rationale behind `prompts/collaboration-workflow/turn-batching.md`.

### Why the number of turns is the cost

**The cost is in the round trips, not in the amount of work.** Measured on the joshuafolkken/kit#1295
run (1,471 seconds / 153 turns):

| Kind                                                                 | Count | Total tool time |
| -------------------------------------------------------------------- | ----: | --------------: |
| `Edit`                                                               |    34 |            48 s |
| Small read-only `Bash` (`grep` 12 / `sed` 11 / `cat` 4 and the rest) |    32 |             6 s |

**The tools themselves ran for about 54 seconds in total.** The same 66 round trips cost
66 × 9–13 seconds ≈ 600–850 seconds of wall clock, an order of magnitude more. The wall clock per turn
sits in a narrow 9–13 second band, so **the number of turns sets the floor of a run.**

That is why the children of epic #1262 (#1256–#1260) cut the gate from 133 seconds to a 5-second
median and the whole run shrank by only 5%: what they cut was not what set the wall clock.

The largest single item measured was the 34 `Edit` calls because that was where the rule was kept
least — which is why the procedure says `Edit` is covered exactly as reads are.

### Rejected mechanisms

- **A PreToolUse hook that "looks at one call and decides whether it is independent".** Not
  adoptable. **The independence of a call cannot be observed from that one call.** The hook sees only
  the call about to run; whether it depends on the previous result is not in its input. It would stop
  legitimate dependent sequences (`grep` → `sed -n`, the read before an `Edit`), and the side it stops
  could not explain why. It is the same shape `output-bounds.md` rejected as "telling by shape misses
  on real data".

  **What was rejected is that way of judging, not the `PreToolUse` mechanism itself.**
  joshuafolkken/kit#1390 implemented the batching guard **as exactly a `PreToolUse` hook**, shipped
  in `.claude/settings.json`. It judges from **closed history** — the sequence of turns whose results
  have come back — rather than from the one call in hand. Two single-call turns in a row are invisible
  from one call and visible from the history. Each concern above is avoided by design: dependence is
  read through **shared targets**, so `grep` → `sed -n` is not stopped; **writes are refused on exactly
  the same criterion as reads** (joshuafolkken/kit#1762); and **the refusal is withdrawn when the call in
  hand shares a target with the preceding run** (write-to-write included). The limitation that
  remained open at the time is joshuafolkken/kit#1509, described under "How the guard's scope grew".

- **Assume a tool that bundles several edits into one call.** Not adoptable: the harnesses this
  repository targets do not always have one, and on the side without it the rule never fires.
  `pnpm josh` exists on every harness, so writes are folded by the composite `pnpm josh edit:files`
  ("The composite commands" below).
- **Impose a minimum number of calls per turn.** Rejected. Through a run of dependent calls one per turn
  is the right answer, and a minimum punishes correct behavior. Neither a maximum nor a minimum is
  right; **a measurement after the fact stands in its place.**

The harness's general instruction ("issue calls with no dependency in the same block") **already
existed and did not fire in measurement** — 1.13 / 1.04 / 1.03 / 1.00 calls per round trip over four
runs. A general statement alone moves nothing, so the procedure replaced it with three things: **one
fixed question as the criterion, naming the concrete shapes that were not being kept, and making the
result visible as a number** — the same three that moved output tokens in `file-edits.md`.

### How the guard's scope grew

**The refusal window.** A refusal fires **once** per run of single-call turns. A run that continues past
the window the hook reads gets one per window, since its start leaves the window — details in
`docs/josh-commands-automation.md` → "The batching guard".

**Delivery to forks (joshuafolkken/kit#1424).** Since joshuafolkken/kit#1424 the judgement and the
"once only" record key on **the fork's own transcript**, not the parent's.
`time_hook_transcript.transcript_of` (`scripts/time-runtime/time-hook-transcript.ts`), resolving from
the hook input's `agent_id`, is the single source, and the guard reaches it through
`scripts/josh/hook-decision.ts`. A delegated child or review agent does not share the parent's record.

**Writes joined the scope (joshuafolkken/kit#1762).** There had been two limits, both with the same
result — the guard never reached a write. joshuafolkken/kit#1509 found that across consecutive edits to
the same file the shared-target judgement discarded and recounted the sequence every time, so it never
reached the two calls a refusal needs (fixed as the write→write exception in `time-bundles.ts`); and
**the wiring was `Bash` only, so a run of `Edit`s never called the hook at all**. Over 19 measured runs,
of 261 recoverable round trips **184 (70.5%) were writes**, 158 (60.5%) `Edit` alone — the largest
contributor had always been structurally out of reach. **What had been rejected was "widen only the
matcher", not "make writes refusable".** Widening the matcher while the predicate always returned
`false` for writes would add one process per edit that can only ever answer "allow" — that cost
argument was right and still holds. joshuafolkken/kit#1762 **widened the predicate first** and then
wired `Bash|Edit`, so the matcher reaches a question with an answer. **The safety concern "a refused
edit lets its siblings apply and is itself lost" is closed by narrowing the dependence check, not by an
exclusion**: the harm comes only from an edit naming a file being rewritten right now, so a shared
target withdraws the refusal; what remains is an edit to a file the sequence never touched, whose
reissue meets exactly the text it was written against.

**The interrupted turn and the `Write` exclusion.** Every refusable write positions itself by its text,
so a reissued edit never lands in the wrong place. The cost is normally one round trip — here, one
edit redone — the same size as the false-positive cost the read side already accepts. Not refusing
`Write` is what makes that bound hold: a turn that `Write`s a file and then `Edit`s it is a real shape,
so `Write` is excluded by tool name rather than as an exception. A shell overwrite with `>` has the same
nature, but colliding needs two writes to one path in one turn, and that shape does not occur.

**Reads joined the scope (joshuafolkken/kit#1798).** The predicate (`is_guarded_call`) had treated
`Read` as a candidate from the start — the wiring stayed `Bash|Edit`, so the hook was simply never
called. On `fullrun #1783`, of 76 main-line requests **46 were single** and there were **7** runs of three
or more, yet the refusal fired only **twice**; four of the seven contained `Read` / `Write` / `Agent`, all
outside the wiring. **The counting was right** — `is_bundleable` decides whether a single-call turn
extends a run, and `Read` / `Glob` / `Grep` / `Write` all extend it. So only the wiring changed, to
`Bash|Edit|Read`.

**Administrative commands joined the scope (joshuafolkken/kit#1875).** `is_bundleable` judges by a
leading-word allow-list (`READ_COMMANDS`) and a mutation deny-list, so **every `pnpm josh …` starting
with `pnpm` was non-bundleable** — the `pnpm` that kept out writing josh commands (`gate` / `followup` /
`git`) also dropped read-only ones such as `issue:state` / `release:scope`. Administrative round trips
never appeared in `Bundling:`'s recoverable count or in the batching guard's judgement, and the largest
administrative category, in the most expensive late part of a run, was always out of reach. **The
judgement was fixed, not the rule** (that Issue's acceptance condition). What stays off the allow-list
follows the module's consistent asymmetry: a miss costs a floor, a wrong inclusion a claim. **It
strengthens the guard by reaching calls it could not see, rather than weakening it.**

### Reading the round-trip measurement

`Round trips:` in the timing report counts a round trip as one batch of calls a turn issued, so
batching lowers round trips without lowering calls — the number shows directly whether cost fell
without the work falling. The 1.50 calls-per-round-trip floor detects **not batching** rather than
grading how much. A report reads, for example:

```
Round trips:
  tool calls                    104   over 153 turn(s)
  round trips                   104   1.00 calls per round trip
  ⚠ independent calls are going out one per turn (floor 1.50 calls per round trip)
```

The `tool-less turns` line (`turn_count − round_trips`, joshuafolkken/kit#1875) exists because
the batching guard cannot refuse a speech-only turn — with no tool call, `PreToolUse` never fires — and
`Bundling:` structurally cannot see one. Measured: run #1864 had 149 turns with calls out of 177, and
**28 with no tool at all**.

### The composite commands

**`read:files` (joshuafolkken/kit#2202).** The batching guard (the refusal) moved density on the
main line, but in a lane child (headless `claude -p`) a refusal ends the turn and kills the child, so
it could not fire (#2138); the notice that replaced it did not move the numbers (#2164), so #2178 set
the guard to `off` in children. What remained was the 9-turn sequence of alternating `Read` → `Edit`
across separate files (#2178's measurement); the edit set was not a fixed shape known in advance, so no
existing composite command could fold it. Only composite commands had a record of moving density —
#2165 / #2162 — while advice, presentation and notices moved nothing, so placing `read:files` at the
Step 0 seam is not "saying it again". **What #2164 / #2178 achieved does not regress** — neither the
batching guard nor the lane guard policy is touched, so a child is not killed by a refusal and does not
pay every turn for advice that does not work. De-interleaving is the lever: #2178's `Read A` /
`Edit A` / `Read B` / `Edit B` … **9 turns** become `read:files A B C D` → four `Edit`s, **2 turns**.

**`edit:files` (joshuafolkken/kit#2366).** #2202 placed no command to fold the edits themselves,
preferring native multi-edit (the first rejected mechanism above). joshuafolkken/kit#2366 refuted that
preference by measurement — 230 of 230 turns across the latest six lanes were single (density 1.000);
native multi-edit never happened once. What was rejected was assuming a _harness_ tool; `pnpm josh`
exists on every harness, so writes are folded by a composite command for the same reason only
composite commands moved density. #2493 made it accept `-` (stdin) and refuse a dependent edit as
`dependent`.

**Handing the composite command out when the guard fires (joshuafolkken/kit#2311).** **#2276 had the
notice name the concrete calls just issued one at a time, and density did not move (1.084 measured,
below the 1.147 baseline).** Naming them still asked the model to "reissue them together in one turn",
which is a request for parallel `tool_use` blocks — the very thing the model is structurally weak at.
Composite commands were the only lever with a record (#2165 / #2162), so the notice carries a ready-to-paste
one. It is implemented in `scripts/time-runtime/time-batch-guard.ts`'s `recent_candidates`
(`read_fold_directive`, and `write_fold_directive` for edits since #2366), the single point every
notice passes through; density is measured in lane children (`notice` mode), so this is where the
measurement surface is. It widens #2202's fold at the Step 0 seam to the point mid-implementation where
the guard fires — not another "say it again".

### Why it left residency (joshuafolkken/kit#1524)

**The prose lost on the move was not working in the first place.** Measured with the resident general
instruction in place, runs issued 1.13 / 1.04 / 1.03 / 1.00 calls per round trip — the rule was not kept
throughout its residency. What moved the numbers was joshuafolkken/kit#1390's hook. So **leaving
residency loses only sentences that were being skipped**, and the path that actually worked remains.

**It does not contradict the first rejected mechanism.** That rejected judging independence from one
call; joshuafolkken/kit#1390 judges from **closed history**. Three single-call turns in a row are
invisible from one call and visible from the history.

The delivered text (`scripts/time-runtime/time-batch-guard.ts`'s `REASON`, and `time-density.ts`'s
runtime line) carries the same two points the resident copy carried, uncut: a call that does not depend
on another call's result goes in the same turn; and the criterion is dependence, not the kind of call
(reads and edits alike), while fewer round trips never means less work. **On a turn where the trigger
does not fire nothing happens, and that is correct** — not firing means calls per round trip are above
the 1.50 floor, which is the state of the rule being kept.

### Where the guard cannot see

`prompts/collaboration-workflow/turn-batching.md` → "ガードが見えないところ". The guard judges from the
closed history (the sequence of turns whose results have returned) and treats calls sharing a target as
dependent, so it does not stop them. The mechanism is `docs/josh-commands-automation.md` →
"The batching guard".

- **The turn in progress is invisible.** Only the head of the same turn's edits may be refused; it
  fails rather than breaks — a reissue either matches the body or reports the mismatch
- **A whole-file `Write` is never refused**, because a reissue could overwrite a sibling edit
- **Only the read-only `pnpm josh …` allow-list (`READ_JOSH_SUBCOMMANDS`) is bundleable** — a writing
  or sending subcommand and a chained line (`&&` / `|` / `>`) fall to the ordinary judgement
- **A tool-less turn, and a lane child whose guard is `off`** — the round-trip measurement and the
  composite commands cover them; the lane child's one refusal left is a chain of single-call searches
  (the `search-batching` row, joshuafolkken/kit#5342). In a lane child nothing stops an alternating `Read` → `Edit` sequence,
  which is why the composite commands were added (joshuafolkken/kit#2202, `edit:files`
  joshuafolkken/kit#2366); since joshuafolkken/kit#2311 the guard's notice hands over the
  `read:files` / `edit:files` call that folds the singles it fired on (the plan body is still the
  model's to write)

### What the marker test pins

`scripts/rules/turn-batching-rule.test.ts` pins:

- that the delivered text carries the rule's trigger sentence and its criterion
- that the delivered text points at the procedure document, not `CLAUDE.md` (with the rule no longer
  resident, a reference to `CLAUDE.md` points at nothing)
- that the procedure document carries the criterion, the condition never to weaken a gate, and how the
  measurement is read; and that this file carries the rejected mechanisms and the measurements
- that the measurements (`600–850`, `1.13`) have not been pasted back into the resident documents or
  the residency list
- that the delivered-rule enumeration (`rule-delivery.md`) and the residency list
  (`docs/maintainers/residency-rationale.md` → "The resident-rule list") name this rule

## Output bounds

Rationale behind `prompts/collaboration-workflow/output-bounds.md`.

### Why 8,000

**The default 30,000 never bound.** Across the latest 25 sessions, 2,333 tool_results were measured.
**Bash output was 87.5% of tool_result tokens (1,848 results, 1,241,642 tokens)**, and of those 1,848
**none exceeded 30,000 characters** — the default cap had never once acted in this project. A cap that
exists but is never reached is the same as no cap. The harness accepts at most 150,000 (`default:30000,
upperLimit:150000` in the `claude` binary).

Bash output length distribution (characters): p50 = 570 / p75 = 1,920 / p90 = 4,421 / p95 = 8,342 /
p99 = 15,989 / max = 28,908.

What eliding the middle would cut at each cap:

| Cap (characters) | Calls affected | Share of all tool_results cut |
| ---------------- | -------------- | ----------------------------- |
| 4,000            | 218 (11.8%)    | 26.6%                         |
| 6,000            | 124 (6.7%)     | 18.2%                         |
| **8,000**        | **95 (5.1%)**  | **12.7%**                     |
| 10,000           | 69 (3.7%)      | 8.7%                          |
| 15,000           | 22 (1.2%)      | 2.5%                          |
| 30,000 (default) | 0              | 0%                            |

**8,000 was chosen because it is the p95.** Nineteen calls in twenty change nothing, and the twentieth
becomes a ranged re-read. 4,000 cuts twice as much but truncates one call in eight, and the re-read
round trips eat back what the cap saved.

**Rejected alternatives for the cap itself:**

- **A PreToolUse guard that refuses unbounded commands.** Refuted by measurement. The top tool_results
  include `cd` (5.4%) and `for` (4.4%), whose leading word says nothing — the command is inside
  `cd <dir> && …` or `for n in …; do …; done`. The second-ranked `sed` (16.6%) is exactly the ranged form
  the Issue recommends, syntactically bounded yet carrying 8,000 tokens a block (`sed -n '30,400p'`).
  **Telling by shape misses on real data**; cutting by size has no such weakness.
- **Truncating through a shared wrapper (a `josh` subcommand or the like).** Whether to go through the
  wrapper becomes the caller's judgement, leaving the very structure the Issue objected to. It fails
  the requirement that the cap be a mechanism.

**What the cap does not reach.** `BASH_MAX_OUTPUT_LENGTH` applies to the Bash tool alone. Measured,
`Read` was 10.6% of tool_results (largest single result 18,991 tokens) and `Agent` 2.3%; both are
outside this cap and are a separate quantity. When the gate reuses a recorded green and skips, it
prints only `✔ this tree is already green …` — two lines, never truncated, and only ever green
(joshuafolkken/kit#1328).

### Why the pipe rule is delivered by a trigger

**The incident.** It happened during joshuafolkken/kit#1546: the second gate printed
`✗ verification gate failed` while the pipeline returned 0. The failure was real (a Prettier format
and one marker test), and **it was caught because the child that ran it read the output**. Reading the exit code alone
would have committed a red tree.

**Rejected alternatives:**

- **Rewrite the worked examples in the procedures.** Rejected: **there is no example to rewrite**.
  Searching every document, prompt and skill found one piped
  verification example — in `docs/josh-commands.md` — and it was the description of this very defect.
  The pipe is not copied from a model; **it is invented fresh every turn**.
- **Write it as a calling convention** ("never pipe the gate", "prefix `set -o pipefail`"). Rejected:
  **the same idea was already rejected**.
  `scripts/time-runtime/time-reported-failure.ts` turned it down because "a convention is either kept or
  not, and what the chart must capture is what was actually done, not what should have been", and
  placed a detector instead. joshuafolkken/kit#1344 and joshuafolkken/kit#1460 also measured prose that
  moved no number.

**Triggered delivery was adopted** (`rule-delivery.md`): the `piped-verification` row of `pnpm josh rule:list` refuses, on the spot, a
`Bash` call where a pass/fail josh check stands before a pipe. **A refusal cannot be skimmed past.**

**The commonest shape is rewritten instead of refused** (joshuafolkken/kit#3570). Almost every
refusal was a check narrowed with `| tail` or `| grep`, and each one cost a round trip only to arrive at
the call `set -o pipefail;` in front would have made — `pipefail` _is_ the rule's outcome. So each check
pipeline whose filters all read their input to the end is wrapped in `(set -o pipefail; …)`, the hook
returns that call as `updatedInput`, and attaches a note. **The rest of the line runs as typed**
(joshuafolkken/kit#3875): most refusals left after the first rewrite were a check chained beside other
work (`vitest …; pnpm josh lint:related | tail -5; git status`), and wrapping only the check keeps a
listing beside it (`git log | head`) out of a `pipefail` it was not written for. **The rewrite carries
no `permissionDecision`**, so a command chained beside the check (`&& rm -r dist`) meets its own
permission prompt exactly as the typed call would have. **An early-exit filter stays refused**: `head`,
or a `grep` that stops at its first match (`-q` / `-m` / `-l` / `-L`), closes the pipe on a check still
writing, and under `pipefail` the check's SIGPIPE turns a passing run into exit 141 — and `head` also
cuts the verdict line josh prints last. So does a check pipeline carrying `&`, a redirection or a
command substitution beyond its own `2>&1`, and any line with a heredoc, whose body lines the cut would
read as commands. The Codex adapter cannot apply a
rewritten input, so it keeps refusing. Every other guard judges the rewritten call, so another rule's
refusal still wins and the piped-verification row spends no delivery on a call it rewrote.

A resident trigger clause was added after all (joshuafolkken/kit#5252). Without the hook, an agent
asked for only the gate's tail piped it in 3 of 3 `piped-verification` eval runs.

One clause on `CLAUDE.md`'s gate step — never piped, its last lines carry the verdict — held in 3 of 3.
It is a trigger beside the step that runs the gate; the body stays in `output-bounds.md`, the reasoning here.

**The detector stays**. `scripts/time-runtime/time-reported-failure.ts` reads the gate's
own `✗ verification gate failed:` line on top of `is_error`. A hook reaches Claude Code alone — not a
session with the stop switch set, not another harness — so the detector covers the outside and is **the
only path that can measure afterwards whether the rule was kept**. Delivery and detection are not
alternatives: the first prevents, the second counts.

**The boundary is deliberate.** Narrowing a listing with `| head` is the right way to read one, and a
hook refusing it would fire on the commonest shape in the transcript. **Widening a rule makes it
ignored, and an ignored rule is worse than none** — a hook that fires on the wrong turn is worse than
no hook (`rule-delivery.md` → "配送されている規則"). The hook also stays silent on two shapes: a pipeline prefixed with
`set -o pipefail` carries the check's status, and a command string inside quotes (an Issue body such
as `--body "cd x && pnpm josh gate | tail"`) is text, not a call. **Both keep a compliant call from being
refused** — delivery is once per run, so spending it on a compliant call would let a genuinely
swallowing call through later. Silent failure of command substitution itself is a separate rule
(`docs/josh-commands.md` → "`VAR=$(...) && cmd`").

### What the tests pin

- `scripts/lib/bash-output-cap.test.ts` pins that the distributed settings declare the cap, that the
  value is below the harness default 30,000 (so it actually binds), that it does not exceed the
  accepted maximum 150,000, and that the procedure states the same number as the settings. **"Declared"
  alone is not enough** — a cap set back to 30,000 or more is declared and never acts, which is why the
  document was written.
- `scripts/rules/piped-verification-rule.test.ts` pins that the delivered text carries the mechanism,
  the escape hatch and the boundary; that the procedure holds the rule and this file the rejected
  alternatives; and that `rule-delivery.md`'s enumeration has the row. Firing and non-firing are pinned
  both ways by `scripts/rules/delivered-rules.test.ts`.

## The open-Issue WIP cap (default 30)

Rationale behind `prompts/collaboration-workflow/wip-cap.md`.

### Tests that pin the wording

`scripts/backlog/backlog-manufacturing-rule.test.ts` pins what the hold message `HELD_MESSAGE`
(`scripts/issue/issue-wip.ts`) carries. Since joshuafolkken/kit#3423 there is no delivered row: the
command counts and holds on the first call, so a refusal ahead of it was a pure round trip.

`scripts/gh/gh-document-guard.test.ts` pins why `gh issue list` is not used: the only `gh` a
distributed document may put in an executable block is `gh api`, and `gh issue list` is a subcommand
(`prompts/collaboration-workflow/gh-rest.md`).

### Why a cap is needed — the measurement

In the 7 days up to 2026-09-06, 257 Issues were filed and 163 closed — **+13.4 a day**. Over the
latest 14 days, filings outran closures on every single day. Meanwhile `fullrun` took a median of
about 10 minutes from PR creation to merge, so **throughput was not the problem**. Arrivals kept
outrunning processing, and with no cap on the open count the growth piled up where nobody saw it.

**The cap is an enforcement device that makes growth visible**, not a goal of fewer Issues. Its only
job is to make a filing over the cap ask once whether this one Issue is worth adding.

### Why a filing a run is blocked by is not stopped

Stopping it because of the cap would let a rule meant to reduce production stop execution, leaving
things "worse than now".

The same holds for a split's children. Stopping their filing and carrying on as one Issue breaks the
stop rule "file the children and the epic, then **STOP**", widening one Issue's approval to N — a
heavier harm than the one the cap exists to prevent.

### Where the interrupt category comes from

joshuafolkken/kit#1517 was a defect that made parallel runs impossible, but it did not block the run
that found it at that moment, so it fell on the discretionary side and survived **only inside a
comment on another Issue**. Had the user not happened to read that comment, it would have been lost.

Reading an interrupt caused by another package (file upstream and stop) and an interrupt from a
defect in this repository that does not block the run as the same thing is exactly the path by which
joshuafolkken/kit#1517 was dropped.

### Why self-reported severity is not a condition

The moment "I think it is serious" becomes a condition, the interrupt is a loophole anyone can walk
through, and the cap means nothing. The three conditions are written so that **someone else reaches
the same answer** about whether they hold, and that is their only job.

The solo-run verdict (`backlogrun-lanes.md`) excludes self-reported severity for the same reason: the
moment it is a condition, that category becomes a loophole too.

### Why an addition names no position

`--before` / `--after` actually write a `blocked-by` relation (`docs/josh-commands-backlog.md` →
"`josh epic --add`"), so `epic:next` stops offering the child being implemented, as "blocked by the
interrupt". An addition with no position declares no dependency at all, so what is picked up next is
the runner's choice, not a declared relation. `--order-before <M>` (joshuafolkken/kit#1738) only
moves the task-list line and writes neither a dependency nor `blocked-by`, so it is not prohibited —
**what is prohibited is `--before` / `--after`, which write a dependency, not ordering itself.**
`epic:next` offers the runnable children in task-list order (joshuafolkken/kit#1583), so an addition
with no position means "offered last"; to have the interrupt picked up next, move only its line
forward.

joshuafolkken/kit#1253 is what stopped an addition with no position from writing a dependency; the
remaining routes, such as appending with `--after`, are **still open** in joshuafolkken/kit#1080 —
the procedure asks for an addition with no position so the run does not route around the
closed side and rebuild here the defect the open side still has.

### Why a solo run

"Landed" means merged because this section rests on not running a batch over broken verification, so
**the fix takes effect at the moment of the merge**.

The original procedure gave two reasons and called either one alone enough to run solo:

1. **A batch run on broken verification leaves nobody's result trustworthy.** Run six lanes in
   parallel and six gates or reviews are void together. Everything is redone after the fix, so running
   solo is not even the slower choice.
2. **The interrupt's own verification sits under the defect it is fixing.** joshuafolkken/kit#1515
   (tests hit the real network) and joshuafolkken/kit#1517 (concurrent suites shared a temporary
   directory) both carried that self-reference, and both were run solo.

**Only reason 1 justifies stopping the other lanes** (joshuafolkken/kit#3024). Reason 2 is about how far that Issue's own
verification can be trusted; checking with the verification after the fix is enough, and stopping
unrelated lanes does not help it. Reason 1 holds only for **a defect in kit's own verification that
makes today's `main` misjudge unrelated PRs**.

**Why the condition was narrowed.** The earlier verdict asked only whether the issue touched a
verification surface (gate / review / push hook / merge check), and `docs/how-to/run-backlog.md`
widened it further to "an Issue that changes a verification path". Among Issues closed from
2026-09-01, 19 were `run:solo` and 76 `run:lane` — about one in five stopped parallel work. Eight of
the 19 were improvements or tidy-ups, not even `bug` (#2966, #2945, #2903, #2888 and others), and the
rest included CI / template defects in consumer projects (#3013, #2815, #2814, #2765), an efficiency
problem (#2980) and a storage-format change (#2919). None met reason 1. So the verdict became the AND
of three conditions: it is a defect, it is a defect in kit's own verification, and it makes today's
`main` misjudge unrelated PRs. Applied to the past 19, only about #2961 / #2841 / #2770 / #2851 stay
solo.
The enforcing code (`scripts/epic/epic-solo.ts` and the like) only reads the label, so it did not
change.

**The section exists because the verdict wavered.** joshuafolkken/kit#1522 (a lane child's review
read the session's checkout rather than the lane's) had the same shape as #1515 / #1517, yet right
after filing it was treated as a member of a parallel batch and was moved back to solo only when the
user pointed it out. The same judge gave opposite answers in the same week, which showed that
**without an enumeration the verdict is not consistent**. And #1522 returned a **false green**, not a
false red — the more dangerous side.

### Changing the cap itself

**The number is not Tier C** — raising or lowering it may be proposed with a measurement. But **a
change always moves `WIP_CAP` and the one line in `wip-cap.md`'s rule section in the same commit**;
moving one alone fails the test that pins them equal.

**"It feels tight" is not a reason to raise it.** Raise it only when the open count keeps falling on
a 7-day moving average and the cap is still stopping filings — that is, when the device has done its
job.

### The three move together

The cap does not work alone. **A cap without stopping the production side stops only execution while
production carries on.**

| Producer                   | Change                                                              | Single source                                                           |
| -------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| The split assessment       | Default to "do not split"; the guideline lives in the single source | `.claude/skills/workflow-commands/split-assessment.md` → "The question" |
| Review round 2's leftovers | Default to branch 3 (one line in the PR, then drop)                 | `prompts/review.md` → "Three-way disposition after the cap"             |
| The open count             | The WIP cap                                                         | `prompts/collaboration-workflow/wip-cap.md`                             |

### Why the three landed in one commit

A cap without stopping the production side stops only execution while production carries on. So joshuafolkken/kit#1469
landed the split-assessment default, the default for review round 2's leftovers and the default 30-Issue WIP
cap together in one commit.
