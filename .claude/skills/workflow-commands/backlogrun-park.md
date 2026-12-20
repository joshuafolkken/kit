# `backlogrun` — a child that cannot finish

**Read this file in full when a child cannot finish** — before parking it, before a
`needs-human-review` stop, or before recording a mid-run prerequisite or split.

## The parent does not investigate a lane failure itself

**A lane failure whose reason is not on its Issue is read by a unit** — `pnpm josh delegate
lane-failure-investigation`; the parent checks the cited lines and `pnpm josh issue:state` before it
parks, re-dispatches or files.

## `needs-human-review` — the one stop that is not a park

A child carrying **`needs-human-review`** stops `halfrun`-shaped in **its own lane**:
implementation and the gate run, nothing is committed, the tree is left dirty and unstashed,
`pnpm josh run:hold <N> --human-review-stop` sends the `confirmation` Telegram with the resume command
and the lane directory. The parent collects that dispatch and offers the next children.

**The child goes on holding its repository**, and **its lane is left open and untouched** — never
park or release it. **Name the lane directory in the stop report.** The parent keeps launching
children while free lanes remain.

**Never apply or remove the label** — a person's alone (`needs-human-review.md`, the single source).

## park and continue

When a child hits something only a person can decide (→ "Only a person's judgement carries
`needs-decision`"; every stop left to a person: `scripts/issue/issue-human-stops.ts`), **park the
child and keep going**:

```bash
pnpm josh scratch:path park.md   # → <path>
pnpm josh run:park <N> --body-file <path> --outcome "<next action>"   # body schema: docs/josh-commands-run.md → "josh run:park"; applies needs-decision, then releases
```

`--outcome` — the recommended option's next action, a filled-in `pnpm josh` command before `parent:` / `person:` prose: `issue_outcome.NEXT_FORMAT` (`scripts/issue/issue-outcome.ts`), `docs/josh-commands-board.md`.

Return to step 1.

- A lane child stopping without `run:park` while waiting on a person → last line `停止: 確認待ち` / `停止: 人の作業` (`scripts/run/merge/run-merge-decision.ts`).

A finding that meets the body's declared `- 中止条件:` is not a park —
`issue-comments.md` → "When a declared close condition holds".

**What happens to a parked child's lane** — `backlogrun-lanes.md` → "What happens to a lane".

**Parking keeps the stop's rule** — file upstream defects; never work around them.
`epic:bundle`'s `ask` is Tier A (`epic-commands` skill).

**Removing the label is Tier A — do it without asking**, once the decision is recorded:

```bash
pnpm josh run:park <N> --clear   # succeeds when the label is already off
```

**The released child goes back to a lane, never into the parent's own context** — `pnpm josh
lane:launch <N>`.

An interrupt filed for a parked child turns the park into a wait — `issue:file --route interrupt
--found-during <N>` (`scripts/issue/issue-file-interrupt.ts`); its merge relaunches #N
(`backlog_drive_retry.after_merge`). A child files its own deferral and does not park for it
(`observation-filing.md` → "Who files from a lane").

## Only a person's judgement carries `needs-decision`

**`needs-decision` means "a person has to choose", and nothing else.** It carries only:

- a Tier B toss-up with no recommendation, or a Tier C action (decision-autonomy below) — the
  driver decides the first only once (`A park the driver decides`);
- a shape other than the simplest (`complex-shape`, `principles.md` → "quality-priority" step 3) —
  every option tier C with `必要な権限: owner コメント`, the simplest recommended, so no parent adopts it;
- an upstream defect in another package, whose wait-or-defer is the person's (`upstream-interrupt.md`);
- information only the web holds — no lane launches a web tool (`scripts/agent/claude-agent-argv.ts`),
  so a person fetches it.

It never carries:

- a recommended, reversible choice — Tier A: adopt it with
  `pnpm josh backlog:triage --apply <N> --adopt <k> --reason <text>`, and continue
  (`prompts/collaboration-workflow/operating-rules.md` → "decision-autonomy", the single source);
  `run:park` refuses such a body (tier A, recommended, `必要な権限: なし`) before any write;
- whether to run something already planned and opted in with `auto-ok` — the opt-in is that decision;
- a wait for the next published release — a dependency, `pnpm josh issue:release <N> --wait`
  (`prerequisite.md`);
- a defect in the running repository's own run tooling — the run fixes it and resumes
  (`prompts/collaboration-workflow/upstream-interrupt.md` → "実行中のリポジトリ自身のラン機構の不具合"),
  its filing carrying the `- 原因の park:` line when it parked or stopped an Issue (`issue-template.md` → I);
- a wait on an open blocker or a start date — `run:merge` releases it (`run-merge-steps.ts`);
- sampling a process hours apart — `docs/josh-commands-run.md` → "`josh run:observe`";
- a mechanical failure — the driver applies `run:stalled` (`RUN_STALLED_LABEL` in `issue-labels.ts`)
  and re-offers the causes it can itself up to its auto-retry cap; any other or capped row →
  `run:add <N> --retry`
  (`backlog-drive-stalled-retry.ts`, `docs/labels-and-run-states.md`).

**When in doubt, it is Tier A**: decide, comment the decision, and continue. **A label a mechanical step
applied** (a failed or abandoned child, a lost merge race) is read against this list once its reason is
known, and removed when the reason is not on it.

### A park the parent session resolves

A recommendation the child lacked the permission to take → the parent runs
`pnpm josh backlog:triage --apply <N> --adopt <k> --reason <text>` (tiers: `operating-rules.md` →
"decision-autonomy"): a scoped size approval, a premise the body constrains, a run-tooling defect to
file. A `必要な権限` off the vocabulary → refused by `run:park`; a close is `親（issue:close）`, a filing
`親（issue:file …）`, shipping in another Issue's PR `親（lane:fold <N> --into #<M>）`, a review round
`親（run:park <N> --clear）`, a wait `親（backlog:triage --apply <N> --blocked-by <M>）` ("A wait is declared")
(`run_park_permission.PARENT_FORMS`; `docs/josh-commands-run.md` → "`josh run:park`"). An option whose `必要な権限` is `親` → carry it out first, then adopt it with
`--done <what was done>`; one naming `issue:file` → `--done "filed #<M>"` (it carries `- 順序の理由:`, "Splitting a child mid-run"); one naming `issue:close` or `lane:fold` → no `--done`, the adopt closes or folds it (`docs/josh-commands-backlog.md` → "`josh backlog:triage`"). A dependency → `--apply <N> --blocked-by <M>` / `--unblock <M>`. No tracking epic → comment the
decision, `run:park <N> --clear`, `run:add <N> --retry`. A park splitting `<N>` → `split-assessment.md`
→ "Two or more always means an epic" (plan, publish) before adopting; `backlog:triage` refuses an unplanned
prepared `#M` (`docs/josh-commands-backlog.md` → "`josh backlog:triage`"). One reply adopting several
parks → `--adopt-all <N>:<k>,… --reason <text>` (same doc).

### A wait is declared

An Issue that must wait (a lane child's park, a filer's Issue) → `blocked-by` on another Issue, or the
`## 背景` key `実施可能日` (a date), `実施可能条件` (K merges after a PR) or `実施可能リリース` (a published
release containing a PR); a prose `待ち:` line is not a wait (`issue-template.md` → "`## 背景`
直下の宣言と分類ラベル").

### A park the driver decides

A `parked` child whose park recommends a tier A option needing no permission, or says `推奨なし` over a
reversible option needing none and no size approval → `backlog:drive` decides it once per issue, records `Auto-decided: …`
and notifies afterwards (`backlog-drive-after-merge.ts`, `run_park_body.default_pick`). A person
overrides it with a later decision comment (`issue-comments.md`).

A park recommending `親（josh latest）` (an advisory reddened a lane's push mid-run) → the driver updates
a clean primary checkout and stashes it for that Issue's relaunch alone; a dirty primary, a moved pin,
a failed update (stashed aside) or a second park stays a person's
(`scripts/backlog/backlog-drive-latest.ts`). By hand, the parent runs `latest:if-required` →
`stash:push "backlogrun: josh latest before lanes"` → records the stash's origin and the verdict on the
Issue → `run:park <N> --clear` → `lane:launch <N> --stash "<same text>"`.

A park recommending `親（backlog:triage --apply <N> --blocked-by <M>）` → the driver records the wait;
`親（behavior-neutral <path>…）` → the driver takes it; `親（run:park <N> --clear）` → one more
final review round. Which parent acts it takes, also from a `親` / `なし` pick's `josh:outcome`, while
lanes run: `scripts/backlog/backlog-drive-parent-act.ts`.

### A park left for a person

`推奨なし` with no option the driver may take, a second park after its decision, a trust or security
setting, an upstream defect, a third-party write, a destructive operation, web-only information, or a
`complex-shape` park.

## `in-progress` is removed by whoever finds it stale

**A session that detects a stale `in-progress` on any open issue in the repository — not only this
epic's children (`epic:next` names the holders on standard error) — runs `pnpm josh run:stale`**
(Tier A) before continuing, and reports each `kept` / `removed` line (`docs/josh-commands-run.md` →
"`josh run:stale`").

## A prerequisite discovered mid-run

Something else in **this** repository has to land first: not a split, not an upstream defect. File it
(`route:tier-a`) and set the child in hand `<M>` aside with `run:pause` — `prerequisite.md`, the
single source of the distinction, the filing, the pause and the ceiling. Then:

1. **Do not park.** Back to step 1 of the loop; `epic:next` hands back the prerequisite first.
2. Resume as the pause comment names when `epic:next` offers `<M>` again: on its lane branch the
   WIP commit is already there — `pnpm josh main:merge` and continue; a stash is popped after
   `pnpm josh ms`.

## Splitting a child mid-run

**A dispatched child is never split** inside its lane (`split-assessment.md` → "Over the guide before
the gate"): finish it, and file an independent new requirement found in it as an observation, without
`--route split`. A park the parent takes over and splits follows "A park the parent session resolves".

**Trigger: a carve-off the rest would wait on** → `split-assessment.md` → "Over the guide before the gate".

A split is decided before dispatch: file the new children (Tier A, first-party; `split-assessment.md`
→ "Two or more always means an epic"), then
`pnpm josh epic --add <E> <N...> [--before <M> | --after <M>] --order-reason "<chain>: <reason>"` —
never a hand edit. Same criteria as
`kickoff`. Splitting alone never adds `needs-decision` to the promoted epic.
