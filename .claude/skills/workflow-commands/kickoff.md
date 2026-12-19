# `kickoff` — Planning phase only (plan → Issue → Telegram notify → stop)

- `kickoff #<N>`: **First `pnpm josh run:entry <N> --to kickoff`** (`docs/how-to/run-issues.md`) — it claims
  nothing and prints the stage line alone; on `start: reached` report the stage line and **stop**. Then:
  1. Read Issue #N **and every comment on it** — `pnpm josh issue:read <N>`; the later text is the
     agreement in force (`issue-comments.md`, which also carries the answers that stop the run).
  2. Derive a clear English title.
  3. Analyze requirements → **scope assessment per `split-assessment.md` → "The question"**, exactly
     as `kickoff new` does.
  4. **Record the plan** — written to a file in the session language (`JOSH_SESSION_LANG`, default
     `ja`), then `pnpm josh issue:plan <N> --body-file <path> --title "<title>" --planned` (`<path>`: `scratch:path`), which
     records it, applies `run:planned` and sends the `planning` Telegram (`docs/josh-commands-backlog.md`
     → "`josh issue:plan`"). A target named in front of the reference adds `--repo <owner/name>`; from
     another repository's checkout that applies `plan:unverified` instead (`docs/josh-commands-backlog.md` → "`josh issue:plan`").
     Before writing the plan, run `pnpm josh plan:consumers <identifier...>` on what it adds or changes
     and finish the `### 影響を受ける既存の利用者` draft it prints. Refused for naming more files than the
     estimate → `docs/josh-commands-backlog.md` → "`josh issue:plan`". Refused for holding no backtick
     code span → `issue-plan-cli.ts` → `unnamed_files_refusal`.
  5. Report the plan and the `Next:` line `issue:plan --planned` printed as is — `Next: halfrun #<N> | prrun #<N> | fullrun #<N>`, or `Next: none` asking nothing (`issue-plan-notify.ts` → `next_of`) — then **stop** (do not implement).

  **Two or more separately-mergeable deliverables** take "Split path" below instead of a plan, with one
  more choice: **promote `#N`** to the epic with `pnpm josh epic --promote <N> <N1> <N2> ... --title "<title>"`
  plus the epic flags of its step 2 (when `#N` is a request, a discussion or a container) — `--title`
  renames it to the step-2 title — or keep `#N` as a child of a new epic, renamed when its own plan is
  recorded (`issue:plan --title`). That branch is Tier A: choose and record the reasoning on the Issue.

**`kickoff` does not claim the working-tree hold, and does not release one** — it touches GitHub, never
the tree (`working-tree-hold.md`).

**The target repository is named in front of the Issue reference** — `kickoff kit#new`,
`kickoff joshuafolkken/kit#<N>` (`target-repository.md`). `kickoff` needs no checkout: name the target with
`--repo <owner/repo>` on every `josh issue:read` and `issue:file` call, and never clone. The exception is the split path's epic — `pnpm josh
epic` writes only the repository it runs in, and the promote arm stops when that repository is not
checked out here. A third-party owner is Tier C: stop rather than file.

## `kickoff new`

- `kickoff new` or `kickoff new "<title>"`: (0) **Scope assessment** per `split-assessment.md` — one
  deliverable takes the **single-issue path**, several "Split path" below. A `run:handoff`
  child → the directory its prompt names (`prompts/collaboration-workflow/shell-body.md` → "安全な書き方").
  A `run:handoff <keyword> new --wip <name>` child's own filing writes the `- 取り込むブランチ:` row; its `--found-during` and `--route split` filings do not (`scripts/run/handoff/run-handoff-wip.ts`). Its prompt line has no `--wip` → the branch still reaches it, as `JOSH_HANDOFF_WIP` (`run-handoff-args.ts` strips the flag).
  - **Single-issue path**: (1) Derive an English title, or use the one given. (2) `pnpm josh issue:file
    "<title>" --body-file .josh/tmp/body.md --over-cap` plus the labels the words typed after `new` name
    ("Words typed after `new`", below; body per `issue-template.md` → "Step 1: Issue 作成テンプレ") —
    its duplicate scan runs first, and a candidate covering the same work stops the run (`SKILL.md` →
    `issue-scout.md`). Capture `<N>`. (3) Post the plan as `kickoff #<N>` does (`pnpm josh issue:plan <N>
    --body-file <path> --title "<title>" --planned`) — its `--planned` sends the Telegram. (4)
    Report its printed `Next:` line as `kickoff #<N>` step 5 does, then **stop**.
  - Brief with `- 調査済み: はい` (`- Investigated: yes`): no code search, no investigator (`kickoff #<N>`
    too). Copy its `## 背景` lines into the body as they stand and its consumers section into the plan; no size line in
    the plan (`issue:plan` reads the body's). `Write` both new files in one response. Rules embedded in the prompt → read no document they come from (`scripts/run/handoff/run-handoff-rules.ts`).

`pnpm josh issue:file` lints the body and applies the classification labels it declares (`issue-template.md` → "`## 背景` 直下の宣言と分類ラベル"; `docs/josh-commands-backlog.md` → `josh issue:file`).
`issue:file` printed `worker profiles (josh.worker …)` → add `--label worker:<name>`, the weakest whose `when` fits (`docs/josh-commands-backlog.md` → `josh issue:file`).
An Issue a consumer can use only once it is published is filed with `--release` (`kickoff new`), or linked with `pnpm josh issue:release <N>` (`kickoff #N`) — either makes it a blocker of the repository's `release` Issue, which never gets `auto-ok` on its own.

## Split path

Shared by `kickoff new` with several deliverables and `kickoff #N` with two or more separately-mergeable ones.

1. Per deliverable, `pnpm josh issue:file "<sub-title>" --body-file .josh/tmp/body.md --route split` plus
   the labels the words after `new` name (duplicate scan per `issue-scout.md`). A split filed into another
   repository gives every child body the `## Origin` backlink, the epic the same link as prose (never a
   checkbox row, which disables its auto-close), and the originating Issue lists children and epic under
   `## Upstream issues`.
2. **Epic — always, for every split into two or more Issues**: `pnpm josh epic "<epic-title>" <N1> <N2> ...
   --notify --rationale-file .josh/tmp/<dir>/rationale.md [--chain "#A -> #C" ... --order-reason "#A -> #C:
   <kind> — <reason>" ...] [--origin <owner/repo#N>]`, capturing `<E>`; check a hand-edited epic with
   `pnpm josh epic:check <E>`. `--notify` sends the split path's `planning` Telegram — the epic's URL,
   every child's URL and the `backlogrun` line (`docs/josh-commands-backlog.md` → "`josh epic`").
3. Record every child's plan with `pnpm josh issue:plan <N> --body-file <path> --planned
   --no-notify` (one `<path>` per child), then `pnpm josh issue:file --publish <E>`. Split children remain unpublished until this
   command verifies all plans and native dependency links. A failed or interrupted preparation is resumed
   on the same issue numbers; retry publication after repairing the missing step, never refile.
4. Present `pnpm josh backlogrun <E> --only`, then **stop**.

**The epic itself is never implemented** — `backlogrun` runs its *children*, and it closes itself
once every child is closed, whichever josh path closes the last one. Children with no required order take `None — the children are
independent; any execution order works.` under `Dependencies`. **Only when the execution order
matters** (`execution-waves.md` → "When a wave may be declared") declare each child's prerequisites
with `--chain`, `--ordered` only for a true series (`.claude/skills/epic-commands/SKILL.md` → "Creating an epic").

Without `josh`: `issue-template.md` → "複数 Issue に分割するときの epic Issue".

## Words typed after `new`

**`auto-ok` is judged by `pnpm josh issue:file`, never typed** — the excluded labels (a hand-off
`new` child's `handoff:implementing`) and the `- 人の判断:` line; `不要` also needs a run label
(`issue-template.md` → "`## 背景` 直下の宣言と分類ラベル"). A `kickoff` child never passes
`--label handoff:implementing`; `issue:file` refuses it.

**Planning ends this invocation only; it does not prohibit a separate run.** Never infer
`--no-auto-ok` from `kickoff` or a request to plan only. Before opting out an eligible filing,
record the user's verified prohibition, reference and quote under `## 自動実行の制約`
(`docs/how-to/auto-ok-provenance.md`).

**Words after `new`** (`kickoff new high`) are read like `into <target>`, never inferred. Each adds its
labels to the filing; a word not in the table is asked about:

| Typed      | Added to `pnpm josh issue:file` |
| ---------- | ------------------------------- |
| `auto ok` | nothing — `issue:file` judges it |
| `critical` | `--label priority:critical`     |
| `high`     | `--label priority:high`         |

A typed priority wins: `issue:file` then skips the body's `- 優先度:` judgement (`scripts/issue/issue-priority.ts`).
