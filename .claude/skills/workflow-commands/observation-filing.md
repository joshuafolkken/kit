# The observation filing procedure

**Read when an observation turns up — not at the entry.** `SKILL.md` → §2's table points here. **An
observation the depth test turns away, and the kind of miss behind a user-reported bug, are recorded by
`observation-ledger.md` — read it only then**, in the turn that appends.

**An unattended run files without asking; an interactive session asks first.** Unattended means a
`claude -p` session (a lane child, a woken session), a dispatched lane child, or the `backlogrun`
parent; the `Stop` hook sends an offer to file back. Interactively, propose the Issue and file it
once the user confirms. A current-turn instruction to file, or a typed command whose procedure files (a
split, a prerequisite, an upstream interrupt), is that confirmation already, and so is an answer to your
decision table (「46 a」, 「推奨」) that picks an option whose 「選んだ場合の作業」 files
(`scripts/rules/unasked-filing.ts` → `is_table_answer`). A one-shot filing word in
an earlier prompt (「20 起票」, a run command) carries past later unrelated prompts until one filing uses
it up or a revoke ends it; a question or a past-tense mention does not carry. A standing
「仕上げて起票して」 / 「仕上げたら起票して」 / 「終わったら起票して」 holds across the requests the person
adds after it: finish each added request too, then finish every open item and file once, without
asking; that filing uses it up. A defect found meanwhile joins the same `wip/<name>`, never a filing of
its own (`no-filing.md` → "work-branches"). A bare 「仕上げて」 stands for the finish only and files nothing. A
revoke ends it: 「起票はやめて」「仕上げは中止」「起票しないで」, "don't file", "cancel the filing", or a
newer no-filing declaration (`no-filing.md`); 「起票せずに〜して」 for an added request is not one. Any
decline you read, even outside these words, ends it too — the hook matches only the listed forms
(`scripts/rules/unasked-filing.ts`). Which item an instruction binds to:
`prompts/collaboration-workflow/principles.md` → "consult-vs-execute".

Consultation main line, an instruction to file →
`pnpm josh run:handoff kickoff new --brief-file <path>`, `<path>` from `run:handoff brief-path` (the per-turn scope line, `scripts/agent/agent-session-role.ts` → `LINKED_REQUEST`).

**The trigger is the judgement, not the run's progress** — an ended run, a `kickoff` and a mid-talk
turn all file or propose.

**An unattended run that judges something worth filing files it, and does not ask.** An ordinary
observation carries no `route:` label, causes no stash or park, and the run continues (unlike an
upstream defect, a split or a prerequisite — `prerequisite.md`). First-party target: Tier A, by
`pnpm josh repo:party`; third-party: Tier C (`CLAUDE.md`). Name what was filed in the completion
report. Drop an observation nobody would act on.

**Below the filing bar, a line that could still change a person's judgement is a board note**:
`pnpm josh run:event --append note "#<N> <text>"`, shown by `pnpm josh run:board`
(`docs/josh-commands-board.md` → "`josh run:board`").

**The filing ceilings still apply.** It counts toward the per-origin cap of ten (`prerequisite.md`); above the target
repository's WIP cap, close one first or do not file (`prompts/collaboration-workflow/wip-cap.md`).
A reproduced d0 defect files over the WIP cap with `--over-cap` (`wip-cap.md`). A cap keeps a d1-or-deeper
observation from filing → record it with
`pnpm josh observation:record <slug> d<n> '<where>' '<what>'` (`observation-ledger.md`), not as a board note alone.
File with `pnpm josh issue:file` (`issue-scout.md`): it lints the body, applies the classification
labels, scans for duplicates and runs `epic:bundle` (an `auto-ok` epic adds it to the backlog pool —
`backlogrun-steps.md` → "What one invocation approves"). On the second filing of the run it asks the fold
question and holds a `fold` (`split-assessment.md` → "The same two questions decide the filing-time fold").
A bug filing's origin line: `prompts/collaboration-workflow/issue-template.md` (`- 原因:`).

### The filing plan

**The format a consultation main line presents before filing more than one Issue** — the answer to an
imperative request (`prompts/collaboration-workflow/principles.md` → "consult-vs-execute"). Nothing is
filed until the user says to; then the Issues are filed as planned.

- Per Issue: a proposed English title, what it covers, and the main files it changes.
- Order and dependencies: which Issue goes first and which one waits on which.
- Decide first: the choices the user has to make before filing.
- Unconfirmed: what the investigation did not settle.

### The depth test — a discretionary filing cites the product work it blocked

**Depth is read off the subject's path, never judged — `pnpm josh observation:depth <path>`.**

The rows' single source is `scripts/observations/observation-depth.ts`.

A command subject → pass its script's path (`script:` in `scripts/josh/josh-commands*.ts`), never the
command line.

**The depth is read, not recorded** — no label carries it.

- **A discretionary observation at depth 1 or deeper is filed only where it can cite the depth-0 work
  it stopped or delayed** — an Issue number or a run, never "this would slow runs down". **Cannot cite
  one, it is not filed**: it goes to the ledger (`observation-ledger.md`); the blockage arriving or a
  second sighting files it later.
- **A depth-0 observation does not take this test**; the two ceilings are its only limits (a reproduced defect passes the WIP cap, above).
- **`route:tier-a` and `route:interrupt` do not take it either**, at any depth.
- **A depth-2 filing also states, on top of the depth-0 citation:**
  - **The decision the number would change, named** — the Issue holding the choice, or a decision a
    person is about to make. "Slow", "large" and "worth knowing" are not a decision.
  - **Which way it tips** — what range of the number selects which choice.
  - **Cannot write both, it is not filed** — it goes to the ledger.
- **This narrows depth 2 alone, and the exemptions above carry over unchanged.**

**It governs this route only — the fourth row of `prerequisite.md`'s table.** A review finding routed
to branch 2 of `prompts/review.md` → "Review round cap" is filed under that section's own bar and
**does not take the depth test**. **That bar is the reason, and the subject's depth is not.**

**And a PR that *adds* a measurement names its reader in the same way** — the Issue that read the value
to decide something, or the path of the rule that reads it. **A measurement with no reader is not
added.** `route:tier-a` and `route:interrupt` carry over unchanged.

### A delegated child does not take this route

A `backlogrun` child's parent is a driver with no person, so it files an interrupt itself —
`pnpm josh issue:file --route interrupt --found-during <N>`, then `pnpm josh run:add <M>`.

**A delegated child files `route:tier-a` and `route:interrupt` only** (with deferrals, "Who files from a lane" below). Its discretionary observations
go in the summary's "Observations that could bite later" line (`backlogrun-child.md` → "What the
summary carries, and how long it may be"); the parent files what survives the depth test, inside the
run's ceiling.

**A delegated child does not append to the ledger either — the parent collapses the duplicates and
appends what is left.** **Lines
its own `review:record` and `measure:rerun` write are not this route** — they go to its issue's file in
its lane (`observation-ledger.md` → "The ledger — where an observation that cannot cite a blockage goes").

### Who files from a lane

- A lane child with a `route:tier-a`, `route:interrupt` or deferral Issue (`issue:file --found-during <N>`, then `issue:defer`) → files it itself, no park; the parent files discretionary observations only (`scripts/issue/issue-file-cli.ts` refuses no lane filing; `run:park` refuses only `issue:close`, `lane:fold`, `josh latest` as a child's, `scripts/run/park/run-park-body.ts`).
