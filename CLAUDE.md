# Claude Code Instructions

## Communication

- **Simplicity first: simple implementation > performance > cost — do not make it complex.** Before adding a hook, guard, rule or abstraction, ask whether fixing the cause makes it unnecessary. `prompts/collaboration-workflow/principles.md` → "quality-priority" (also a remedy for defects), "elegant-design".
- **No silent waits: show a signal on screen while the foreground waits on background work.** `prompts/performance.md` → "待ちの印".
- **Answer opinion-seeking questions from a neutral standpoint.** A leading question is not a cue to agree — recommend the option you genuinely judge best.
- **Fix root causes, not symptoms.** Where the proper fix is out of scope, surface it instead of papering over it.
- **Cross-package problems → file the upstream Issue, then stop.** A defect in another package (a dependency, or `josh` / kit tooling) is never worked around locally — **weakening a verification gate is a workaround too**. File it (first-party Tier A, third-party Tier C) and stop. `prompts/collaboration-workflow/upstream-interrupt.md`. Your own repository's run tooling is not another package: `upstream-interrupt.md` → "実行中のリポジトリ自身のラン機構の不具合".
- **Third-party repositories are Tier C.** Hook-delivered (`third-party-write`): `prompts/collaboration-workflow/upstream-interrupt.md`.
- **No clones — single-source, even across package boundaries.** Duplicate non-trivial logic only after presenting the alternative and getting explicit approval. `prompts/collaboration-workflow/principles.md` → "no-clones".
- **Write concise prose: conditions and actions only.** `prompts/collaboration-workflow/principles.md` → "concise-prose".
- **Aim for 120, not 80.** Reproduce a reference fully before adding one touch of your own; without one, show the real thing. `prompts/collaboration-workflow/principles.md` → "reproduce-first".
- **Never hand remaining steps back to the user.** Run them or leave them to the run; asking for a decision, give your recommendation and why. `prompts/collaboration-workflow/principles.md` → "concise-reply".
- **Distinguish consultation from execution.** Imperative requests, main-line scope, handoff: `prompts/collaboration-workflow/principles.md` → "consult-vs-execute".
- **Route distributed-doc / config changes upstream to kit.** In a consumer repo never edit kit-distributed docs/config; in kit you are the source. `prompts/collaboration-workflow/principles.md` → "upstream-to-kit".
- **Latest-first, fix forward — pin back only as a last resort.** `prompts/collaboration-workflow/principles.md` → "latest-first".
- **Commands use pnpm, never npm or npx — the ones you run and the ones you hand the user.** `prompts/collaboration-workflow/operating-rules.md` → "pnpm-only".
- **Output language follows `JOSH_SESSION_LANG`** (default `ja`) for session output and artifact prose; English for Issue/PR/test titles, code comments, commits and script strings. `prompts/collaboration-workflow/overview.md` (also "AI docs").
- **Durable rules belong in prompts/docs, not local MEMORY.** `prompts/collaboration-workflow/principles.md` → "durable-rules".
- **Hook-delivered rules** (file edits, shell bodies, turn batching, …): `prompts/collaboration-workflow/rule-delivery.md` → "配送されている規則".

### Decision autonomy

Classify each decision point and act; stop **only** where the user's judgment is genuinely needed. `prompts/collaboration-workflow/operating-rules.md` → "decision-autonomy". The stops left to a person, each with why: `scripts/issue/issue-human-stops.ts`.

- **Tier A — reversible implementation / design choices** (library, naming, layout, tests, refactor shape; placing a filed Issue into an epic; self-correction). Pick the clearly-better option, proceed, log it. Unasked filing: unattended only (`observation-filing.md`).
- **Tier B — genuine toss-up, or any non-simplest shape.** Stop, ask with candidates and trade-offs.
- **Tier C — irreversible / shared-state / out-of-scope actions** (merge, branch delete, force push, destructive ops, repo settings, out-of-scope work, bypassing a check, `devEngines` / overrides edits): explicit user instruction only, never auto-decided. Deleting a git-tracked file is reversible, so it is not a destructive op — inspect the target first and surface any contradiction. After a dependency-update command, load the `dependency-update` skill before reporting on the pins.

Log auto-decisions: an Issue comment in an Issue workflow, else (no-filing work included) a one-line "Auto-decided: `<choice>` over `<alt>` because `<reason>`" in the reply.

## Critical Conventions (non-standard — always apply)

Naming, exports, file names and content rules are enforced by `eslint/rules/`; their single source is `prompts/coding-standards.md` → "Conventions". `function` syntax, not arrows (named SvelteKit route handlers may use typed-const arrows), `func-style`.

### Quality limits

- <!-- lint: quality-limits -->Function complexity ≤5 · nesting ≤2 · function ≤25 lines · no file cap · params ≤4 · statements per function ≤10 · cognitive complexity ≤4 — line counts are code lines, not physical lines; test functions allow 35 code lines<!-- /lint -->.
- No magic numbers beyond `0`, `1`, `-1` · no `any` · restricted `as` · explicit param and return types · single short early return → one-liner `if (x) return y`.

## Package-First Development

Before building a feature, run `pnpm josh pkg:scout <keywords>` and act on its `Tier:` line (A: use it, B: ask).

## Code Change Rules

0. **Work summary + test declaration** — before writing any implementation code, once per Issue (no-filing work: in reply, tests last, `no-filing.md`): Now / Change / Check, then every change with its test (`prompts/collaboration-workflow/report-format.md` → "作業前サマリはいつ・どう出すか"). **Tests are required for ALL changes** — zero tests without explicit approval is a violation.
1. **Refactor first** — `prompts/refactoring.md`; no high/medium refactoring left on new/modified code.
2. **Tests** — those declared in Step 0 (`prompts/testing-guide.md`).
3. **Verification gate** — `pnpm josh gate`, never piped: `| tail` reports a red gate as green, and its last lines carry the verdict (`prompts/collaboration-workflow/output-bounds.md`); while implementing re-run one check (`pnpm josh lint:related` / `pnpm josh cspell:dot` / `pnpm josh test:related`). Add legitimate flagged terms to `cspell.config.yaml`.
4. **IDE feedback** — zero errors on changed files; never say "it should pass" without running it. Do not modify `eslint.config.js` unless asked.

## Completion gate (before you tell the user work is done)

In order, none skipped: tests (Step 0) → refactor → `pnpm josh gate` → Pre-commit Self-Review → IDE feedback → E2E (`prompts/testing-guide.md` → "Closing the E2E gate without a human run") → live-execution evidence (`prompts/collaboration-workflow/report-format.md`). **UI verification:** a rendered-UI change is not done until you have looked at it with `/verify-ui`, or asked the user to (`post_merge_check:` → `/verify-ui`).

## Pre-commit Self-Review (mandatory)

Before every `git commit` but a `WIP checkpoint:`, a subagent runs `/code-review` per `prompts/review.md` — level from `pnpm josh review:brief --level-only`, no further than the round cap, then the three-way disposition (its "Review round cap").

## Git Rules

Commits, the index and shared state (merge, branch delete, force push) only on explicit instruction, through `pnpm josh git` / `pnpm josh pr`; run `pnpm josh tree:status` live before any tree assumption: `prompts/collaboration-workflow/operating-rules.md` → "git-rules".

## Collaboration Workflow

The issue-driven flow: `prompts/collaboration-workflow/`.

### Shorthand Commands

`kickoff`, `fullrun`, `prrun`, `halfrun`, `backlogrun` (with `#N` / `new`) are procedures in the `workflow-commands` skill — read it before any part of a command, including the first `gh` call. The `epic-commands` skill: before `josh epic:*`, a cross-repository epic child or a `needs-decision` decision, and when `epic:bundle` places a filed issue.

#### Explicit invocation required (MANDATORY)

Never start a `kickoff` / `halfrun` / `prrun` / `fullrun` / `backlogrun` workflow (`#N` / `new` included) unless the user typed the keyword in the **current turn's prompt** — a conversational request ("implement X") is not one, and an earlier turn's authorization does not carry over. Never ask "Shall I run `fullrun`?"; say "Please run \`<command>\` to start this task." — only for an Issue `backlogrun` will not pick up; an `auto-ok` one needs nothing typed (`issue:plan`'s `Next:` line). Consultation main line: a current-turn filing instruction (「起票」, “file an issue”) is `kickoff new`: `run:handoff brief-path` → `run:handoff kickoff new --brief-file <path>`. A resumed `backlogrun` inside its declared budget continues (`backlogrun-steps.md` → "The session cut is inside the invocation").

#### Mid-workflow stop notification (`confirmation`)

The `Stop` hook sends it; send it yourself only when the hook refuses the stop: `prompts/collaboration-workflow/rule-delivery.md` → "stop-notify" (a lane child's stop included).
