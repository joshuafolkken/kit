# josh CLI — Run Lifecycle Command Reference

The commands a run and its lanes call to hold, step, cut, merge and ship. Reports, the board and handoff: `docs/josh-commands-board.md`; lanes: `docs/josh-commands-lane.md`; session budget and document reading: `docs/josh-commands-session.md`. Where each command came from: `docs/maintainers/josh-commands-run-rationale.md` → "Where each command came from".

A `<!-- usage: … -->` span is generated — its summary line from the command's registry `description` and the rest from its `usage` (both in `scripts/josh/josh-commands-*.ts`), by `pnpm josh command:derive` — edit the entry, not the span.

## Run lifecycle

### `josh run:hold` / `josh run:release`

<!-- usage: run:hold -->

Claim this working tree for a run, or say which run already holds it.

```bash
pnpm josh run:hold 1091             # claim for issue 1091
pnpm josh run:hold 1091 --fullrun   # claim as `fullrun #1091`
pnpm josh run:hold --adopt 1091     # hand a `new` run's hold to the issue it filed
```

**Options:**

- `--fullrun` — marks the record as `fullrun #N`'s.
- `--prrun` — marks it as `prrun #N`'s, also read as a `fullrun`.
- `--adopt <issue>` — re-keys the unnumbered `new` run's record to the filed issue and applies `in-progress`; answers `none` (exit 1) when the tree holds no record.
- `--halfrun-stop` — marks a `halfrun` stop for `run:entry` to adopt, and sends its `confirmation` Telegram; answers `e2e-owed` (exit 1) until `test:e2e` answered green on this tree.
- `--halfrun-round` — starts a `halfrun` fix round: re-opens the issue's stopped `halfrun` record, or an interrupted round of it whose session ended, as running, owned by this session; answers `busy` (exit 1) when the tree holds neither.
- `--human-review-stop` — marks a `halfrun` stop and a `human-review` lane, retaining its tree and hold. Sends `confirmation`; its worker's exit frees the execution place. Answers `e2e-owed` (exit 1) until `test:e2e` is green on this tree.
- `--prrun-stop` — marks a `prrun` stop with the commit its pull request is on, and sends its `confirmation` Telegram.

<!-- /usage -->

<!-- usage: run:release -->

Release this working tree's run record.

```bash
pnpm josh run:release 1091      # release this run's own record
pnpm josh run:release --force   # clear a record left by a run that has ended
```

**Options:**

- `--force` — removes a record this run did not write, clearing another run's stale claim.

<!-- /usage -->

The unit is the working tree, so two lanes of one repository key differently.

**Output / exit codes:** stdout is one token; explanations go to stderr.
`run:hold` answers `hold`, `busy`, `reclaim` / `resume` / `park` (leftover work found) or `unknown` (exit 1).

A clean tree on the issue's own `<N>-*` branch answers `hold`.
`resume` names the `git switch` onto the branch, or the `cd` into the lane directory when an open lane has it checked out.
`run:release` answers `released`, `none` or `held` (exit 1).

Detail: `docs/maintainers/josh-commands-run-rationale.md` → "`josh run:hold` / `josh run:release` in detail".

### `josh run:observe`

<!-- usage: run:observe -->

Sample a process at times hours apart without holding a lane.

```bash
pnpm josh run:observe start 8035 --at 30m --at 2h --sample 'ps -o rss= -p "$OBSERVE_PID"' -- pnpm josh run:board   # sample the board’s memory after 30 minutes and 2 hours
pnpm josh run:observe sample 8035                                                                                  # the resumed child takes the due sample
```

**Options:**

- `--at <offset>` — repeatable; a sample time after the start, as `<N>m` or `<N>h`.
- `--sample "<command>"` — the shell command whose output is one sample; `$OBSERVE_PID` names the process.

<!-- /usage -->

A lane child whose work samples a process hours apart runs `start` and ends its session — it never waits in the session and never parks for the wait.

`start` launches the command in a new session from the main checkout, without the lane mark, so lane reaping leaves it running. It posts the record (pid, process start time, offsets) as a marked Issue comment and writes the first sample time to the body's `- 実施可能日:`. `run:merge` returns the seat with the Issue unparked; the driver hands it back once that time passes.

A resumed Issue with a `run:observe` record → run `sample <issue>` first and follow its `next:` line.

A due sample posts the next record and moves `- 実施可能日:` to the next time; the last sample stops the process, drops the line and prints `run:cut … --deliverable <comment>`. A recorded pid that no longer names the started process starts the command again once; a second loss records a failure.

### `josh run:pause`

<!-- usage: run:pause -->

Set a run aside while its prerequisite lands first.

```bash
pnpm josh run:pause 1091 --for 1102   # pause 1091 until 1102 lands
```

**Options:**

- `--for <prerequisite>` — the issue that has to land first; `<issue>` is recorded blocked by it.

<!-- /usage -->

A prepared (unpublished) prerequisite is published before the hold is released, through `issue:file --publish <epic>` on the open epic listing it.

A prepared prerequisite with no recorded plan (no `run:planned`, or `plan:unverified`) is refused before the first step: nothing is set aside, commented, related or released. The lane that filed it records the plan (`issue:plan <prerequisite> --body-file … --planned --no-notify`) and reruns the pause; `run:split --prerequisite` waits through the same check.

When the publication is withheld for another reason (unrecorded dependencies, no epic), a comment naming the reason and the next commands (`issue:plan <prerequisite> … --planned --no-notify`, then `issue:file --publish <epic>`) lands once on both issues and is printed.

A pause that lands prints `prerequisite.md` → "Each entry's branch, and the pause" after its step lines (one line naming it once this session printed it).

Detail: `docs/maintainers/josh-commands-run-rationale.md` → "`josh run:pause` in detail".

### `josh run:split`

<!-- usage: run:split -->

Set a run aside and place its split or prerequisite into an epic in one call.

```bash
pnpm josh run:split 1091 --children 1102,1103 --title "Split 1091"                                                        # independent split
pnpm josh run:split A --children B --ordered --order-reason "#A -> #B: unverifiable in one pass — B needs A live first"   # B after A
pnpm josh run:split 1091 --prerequisite 1104 --title "1104 then 1091"                                                     # 1104 first
```

**Options:**

- `--children <N1,N2,...>` — the filed split issues, comma-separated.
- `--ordered` — `<issue>` first, then the children in that order.
- `--chain <chain>` — repeatable; one chain line (`#A -> #B`) among `<issue>` and the children, passed to `epic` as given — joins and branches without `--ordered`.
- `--order-reason "<chain>: <reason>"` — repeatable; required once for each declared chain (the `--ordered` chain, or each `--chain`): what the later issue takes from the earlier one, opening with its kind (`epic`'s `--order-reason`), passed to `epic` as given. A declared chain without one, or without its kind, is refused before anything is set aside.
- `--prerequisite <P>` — the filed issue that has to land first; `<issue>` is paused on it.
- `--title <title>` — the new epic’s title; required when no epic tracks `<issue>` yet.

<!-- /usage -->

A split found mid-run in one call: the run set aside as `run:pause` sets it aside (stash, comment,
release, each step skipped on a rerun once done), the children placed — `epic --add` into the epic
already tracking `<issue>` (`--after <issue>` when `--ordered`), or a new epic `<issue>` heads — and
that epic audited with `epic:audit`. `--after <issue>` writes `<issue> -> <children…>`, the chain
`--ordered` declares, so its `--order-reason` goes with it. Same-file children get no order:
`backlog:next` keeps overlapping paths apart. The last line is `epic #<E>`. An epic listing that cannot tell
whether an epic tracks `<issue>` parks it with `needs-decision` instead, and the last line is
`needs-decision`. Without `--title` and with no tracking epic, or with a `--chain` `epic` refuses
(`--chain` beside `--ordered`, a malformed line, a number outside `<issue>` and the children, a cycle
among the given chains, a declared chain without its `--order-reason`), it refuses before writing anything; a
failed step keeps the hold. A rerun whose tracking epic already lists every child places nothing
again and goes on to the audit.

`--prerequisite <P>` is `run:pause <issue> --for <P>` with the placement: the relation's own
`epic --add`'s insertion, called in process with `--before <issue>` (no `--order-reason` read), places `<P>` in the epic tracking `<issue>` (a `<P>` another epic already tracks stays there: only the relation is written); with none, `epic "<title>" <P>
<issue> --ordered` (its `--order-reason` cites `<P>`) is created and the relation recorded inside it. The audit, the
`needs-decision` park and the `--title` refusal are as above.

### `josh run:tidy`

<!-- usage: run:tidy -->

Close merged lanes and drop stashes whose issues are all merged.

```bash
pnpm josh run:tidy
```

<!-- /usage -->

Runs after every successful `run:hold` claim, and in a `backlogrun`'s once-per-repository preparation.

- **Lanes:** closes a lane whose issue was closed by a merge, whose work tree has no uncommitted change, whose branch has no commit that no remote reaches, and that no live run holds — then releases its run record.
- **Stashes:** drops an entry when every issue its message names (`#N`, a leading `N: `, or an `On N-lane:` branch) was closed by a merge. An entry that touches the observation ledger has its ledger lines appended first to the running work tree's own ledger file, less those any file of `.josh/observations/` already holds.
- **Left alone:** an issue closed as not planned or without a merged pull request, an open issue, a stash naming no issue, a lane with changes or unpushed commits, and a lane the running `backlogrun` launched and has not settled — its `run:merge` (or `run:carry --end`) records that merge.

"Closed by a merge" is read from the issue's REST timeline: its latest closed/reopened event is `closed` as completed (not `not_planned` or `duplicate`) and a merged pull request cross-references it.

**Output / exit codes:** always exits 0. What was cleaned and what was kept (with the reason) goes to stderr; nothing is printed when nothing merged was found.

### `josh run:prime`

<!-- usage: run:prime -->

Prepare the primary checkout once before a backlogrun’s first lane: main:sync, latest:if-required, the update stashed, lane:prune, run:tidy.

```bash
pnpm josh run:prime   # prints `latest <scope>` and `stash <message>|clean`
```

<!-- /usage -->

A `backlogrun`'s once-per-repository preparation in one call, in the primary checkout, never per lane. The steps run in order: `main:sync`, `latest:if-required`, then on `required` `stash:push "backlogrun: josh latest before lanes"`, `lane:prune` and `run:tidy`.

- Stdout: two lines, `latest skip|required` and `stash backlogrun: josh latest before lanes` or `stash clean`. A `stash` other than `clean` is popped by the first lane's `lane:launch --stash` with that message. Each step's own output goes to stderr.
- Failure: a failed step stops the run with a non-zero exit, and the steps after it do not run. A stash already pushed is kept. A tree with uncommitted changes is refused before the first step. What a failed `latest:if-required` rewrote is stashed as `backlogrun: failed josh latest before lanes`, which no lane pops.

### `josh run:stale`

<!-- usage: run:stale -->

Remove a stale `in-progress` label no checkout still holds.

```bash
pnpm josh run:stale
```

<!-- /usage -->

Removes `in-progress` from an open issue only when nothing holds it. Kept:

- a label inside `epic:next`'s stale window, or of unread age;
- a checkout (the lane, else the primary one whose run record names the issue) with uncommitted changes, a live, stop-marked or unreadable run record, or a process still in it (`lane-residents.ts`).

**Output / exit codes:** `#N kept — <reason>` or `#N removed — <age>` per issue on stdout; exit 1 on an unreadable listing, else 0.

### `josh run:carry`

<!-- usage: run:carry -->

Carry one invocation’s budget across its own session cuts.

```bash
pnpm josh run:carry --begin "backlogrun --max 5"
pnpm josh run:carry --json                                                                    # read the record back in a resumed session
pnpm josh run:carry --cut                                                                     # hand the record off before a cut
pnpm josh run:carry --retrospective --summary "0 filed; dropped #2240 already merged"         # close the end-of-run retrospective
pnpm josh run:carry --resume "backlogrun --max 5"                                             # adopt a record no cut handed off
pnpm josh run:carry --end --stopped "epic #2126: everything is blocked behind parked #2118"   # end + push
```

**Options:**

- `--owner <pid>` — the long-lived process spending the budget; omitted, the `CLAUDE_PID` of the calling Claude session (none elsewhere, e.g. Codex). Read by counts and `--begin` / `--resume`. A live PID stays `busy` if probes fail.
- `--done <issue>` — shrinks a named-issue run's `remaining` list.
- `--merged <issue>` — names the merged issue and counts it once against `merged_issues`, so a merge `run:merge` already recorded is not counted twice.
- `--filed` / `--cut` — increments, never totals.
- `--retrospective` — marks the end-of-run retrospective run, once per invocation, and requires `--summary <text>` — the same close writes that result as one `retrospective` event on the run's event stream (best-effort), so a run that filed zero improvements reads apart from one whose retrospective never ran. Either flag without the other is refused.
- `--stopped <reason>` — rides on `--end`: the run stopped rather than finished, so one ⏸️ confirmation is pushed with the reason.
- `--end` — over a live record flushes pending ledger lines once (a failed flush still clears the record); first collects the run’s merged lanes as `run:merge` would; keeps the removed run as the last ended run for `run:board`. Without `--stopped`, answers `running` while the run’s lanes still run (`pnpm josh lane:await`).

<!-- /usage -->

**Output / exit codes:** stdout: one token (`--json`: the record, one line). `began`, `resumed`, `driving`, `carried`, `counted`, `ended` exit 0; `busy`, `standing`, `mismatch`, `unreadable`, `unknown`, `over`, `running` exit 1; `none` exits 0 for a read/end, 1 for a count/resume.

Detail: `docs/maintainers/josh-commands-run-rationale.md` → "`josh run:carry` in detail".

### `josh run:add`

<!-- usage: run:add -->

Add issues to a live backlogrun in rank order, ahead of the queue unless --no-priority; epics become roots; --withdrawn re-admits every issue a person withdrew.

```bash
pnpm josh run:add 101 102               # ahead of the rest of the queue (`#N` works too)
pnpm josh run:add 101 --no-priority     # at the end of the queue
pnpm josh run:add 101 --retry           # retry a mechanically stopped issue in this run
pnpm josh run:add --retry --withdrawn   # re-admit every issue a person withdrew from this run
```

<!-- /usage -->

Adds to this repository's live `backlogrun` at the next free lane, without interrupting running children.

- An open epic becomes an unlabelled root of any run, recorded once.
- Adds `auto-ok`, `run:lane`, and `priority:high` unless `--no-priority`; an issue already labelled `priority:critical` or `priority:high` keeps that label alone, still ahead of the queue. Named runs also record additions beside their unchanged invocation.
- Several additions are offered in the pool's rank order (`issue_rank`): those ahead of the queue among themselves, the `--no-priority` ones at its end among themselves, equal ranks in the order added. Issues named at launch keep their typed order. An addition whose blockers are unfinished is passed for the next one.
- Refuses closed/unreadable issues, failed writes, `needs-decision`, `needs-human-review`, `already-done`, [`run:manual`](./labels-and-run-states.md#runmanual--a-person-starts-it), `handoff:implementing`, a run-held `in-progress`, active/unreadable lanes, and prior merges, reviews or splits. Open blockers wait.
- Each `add` event wakes `run:progress --wait`.
- `--retry` records a fresh attempt and clears this issue's `run:stalled` and `done`. A restarted driver ignores earlier parks. Without it, completed, stalled or withdrawn issues are refused.
- A reviewed PR may start a repair attempt through `--retry` after a trusted comment newer than its review stop, an open PR, and confirmed worker/ship exit. The retry boundary is recorded once and the previous cut is ended before a replacement worker starts. Merges, splits, protected labels, and active or unreadable owners remain refused.
- Only such a repair clears `needs-human-merge`, so the next offer dispatches it; its ship re-parks the PR while the diff still needs a person's merge.
- Before re-parking, that followup merges a default branch that moved since the last CI once, pushes, and ends for a rerun: the merge-ref CI the ship's skipped catch-up relies on goes stale over a human wait.
- The person reads only the new head, which the rerun's `assert_head` checks; nothing pushes after the wait, and a later move waits for the next rerun. Another local HEAD, a refused merge or a conflict (aborted) re-parks as before; auto-merge is unchanged.
- A live `backlog:drive` runs `--retry` itself on the `run:stalled` causes it can re-offer, 2 times per issue ([labels and run states](./labels-and-run-states.md)); any other cause, or one at that cap, waits for this command.
- `--retry --withdrawn` (no number) stands for every issue a person withdrew (`lane:withdraw`, not a yield) and nobody relaunched; lines end ` · withdrawn: <reason>`; none → one line, exit 0.

**Output / exit codes:** one line per issue — `queued #N · next free lane`, `queued #N · end of the queue`, `queued #N · waiting: blocked by #M`, `tracking #E · <where>`, or `refused #N · <reason>`. Exits 0 when every issue was added, 1 when any was refused or no `backlogrun` is running here (nothing is added then), 2 on a malformed argument.

### `josh run:wake`

<!-- usage: run:wake -->

Wake the next session of a cut backlogrun from outside the conversation.

```bash
pnpm josh run:wake --start                # launch the detached supervisor
pnpm josh run:wake --list                 # supervisor state, cut/wake counts, latest progress line
pnpm josh run:wake --stop                 # stop the supervisor alone
pnpm josh run:wake --loop --interval 30   # run the loop body in the foreground
```

<!-- /usage -->

The detached supervisor adopts the handed-off carry record (a dead owner's too), runs `backlog:drive`, and starts an AI session only for a branch needing judgment.

**A run started by [`pnpm josh backlogrun`](./josh-commands.md#josh-backlogrun) already has its supervisor**, so the parent's `--start` answers `running`.

**To stop a `backlogrun`, use [`pnpm josh backlogrun --stop`](./josh-commands.md#josh-backlogrun)**: it stops this supervisor and ends the run's record together. `run:wake --stop` alone leaves the record behind with no owner; the next `pnpm josh backlogrun` ends it as a stopped run before starting, except where [`josh backlogrun`](./josh-commands.md#josh-backlogrun) keeps a stranded record.

`scheduler` runs provider; listings show profile/result. OpenAI uses worktree-local
`sqlite_home` and `--ephemeral`, retaining native auth/config.

**Ordinary work launches no parent AI session.** The driver uses the carry record's named list and the
existing backlog offer, lane launch and merge commands, and performs the idle watch and final report
itself. A judgment handoff carries the driver's verdict, affected issue, diagnostic
output and resume flags. The carry record keeps a restarted supervisor from counting a merge into
another live owner's run.

**A failure is visible rather than silent.** A judgment wake whose session never begins work on the carry
record is retried, and once the retries are spent the supervisor stops and sends a `warning` Telegram; a carry
record that cannot be read ends it the same way. A `failed` stop while the carry record is
still resumable restarts the supervisor in place after one interval, up to three times; only the
failure past that bound sends the warning, its note counting the restarts. `none` and a
person's own `--stop` stay silent. Once the run-tooling defect that stopped it is fixed, a stop
with a resume path is restarted by the AI with `run:wake --start`, which confirms the
driver advances (`prompts/collaboration-workflow/upstream-interrupt.md` →
"実行中のリポジトリ自身のラン機構の不具合"). Everything the supervisor starts writes to one log file per
repository, named by `--list` and by every warning. Progress is relayed from the existing report
record: the driver keeps the `run:merge` event stream and the `run:report` finish path.

The supervisor reloads itself when its own import closure changes on disk: at a pass boundary it
hands the run to a successor on the new code, notes it on the run's stream and answers `reload`.
The driver runs with `--window 5`, so a pass boundary comes at least every five minutes while lanes
are active.

The lanes and the carry record stay, as `backlogrun --restart` leaves them. A successor that does not
start, or does not claim the run within 35 seconds, is a `failed` stop; an unclaimed one is stopped.

One bound holds every dispatch wait (`scripts/backlog/backlog-dispatch-bound.ts`): an issue that
becomes ready to start — or the seat it waits for freeing — reaches its `child-launch` within 60
seconds. A fresh driver's start takes 25 of them, so the supervisor's pause between passes and the
successor's claim on a reload each get the 35 left.

Within a driver window a free seat checks the
`auto-ok` listing every 10 seconds by its ETag (a 304 spends no REST core), and an issue new to its
first page, or relabelled outside a lane, is asked about at once. A window that ends re-drives without
the pause. The 180-second offer interval is a REST floor, not a dispatch path: with no seat free a
collected child is asked about at once.

Unattended profiles: Codex → OpenAI; Claude Code → Anthropic.
[Codex permissions](./maintainers/josh-commands-run-rationale.md#codex-batch-permissions).

| Provider  | scheduler                | worker                   | reviewer                 |
| --------- | ------------------------ | ------------------------ | ------------------------ |
| Anthropic | `opus` / `medium`        | `opus` / `medium`        | `opus` / `medium`        |
| OpenAI    | `gpt-6.1-sol` / `medium` | `gpt-6.1-sol` / `medium` | `gpt-6.1-sol` / `medium` |

A Claude alias follows the newest version the installed CLI knows; a full id in an override pins that version. Overrides resolve before launch: model for Claude Code, effort for either provider, `JOSH_LANE_*`
for workers. Review round 2 and later (the
verification pass) runs Anthropic on `sonnet` / `high` and OpenAI on `gpt-6.1-sol` / `high`, overridable by
`JOSH_REVIEWER_VERIFICATION_{MODEL,EFFORT}`, then `JOSH_REVIEWER_*`. With no session marker and no
`JOSH_AGENT_PROVIDER` the provider defaults to Anthropic (Claude Code), which is what lets a person
launch from a plain terminal. Invalid configuration, conflicting session markers, or a missing,
outdated or unauthenticated CLI refuses without fallback, promotion or worker retry.
`run:wake --list`, `lane:list`, the review brief and each launch log expose the resolved provider,
role, model and effort; the worker's launch is `josh lane:dispatch`.

**Output / exit codes:** stdout is one token; stderr explains. `started`, `running`, `supervising`, `stale`, `stopped`, `ended`, `reload`, `unreadable` exit 0; `none` exits 0 for `--list` / `--stop` and 1 for `--start`; `failed`, `unknown` exit 1. `unreadable` and `failed` each warn.

Detail: `docs/maintainers/josh-commands-run-rationale.md` → "`josh run:wake` in detail".

### `josh run:cut`

<!-- usage: run:cut -->

Cut a lane child before the gate and resume a fresh process.

```bash
pnpm josh run:cut 1839                                                # take the cut and hand it to a fresh process
pnpm josh run:cut --impl 1839 --handoff .josh/tmp/handoff-1839.json   # cut mid-implementation, carrying the instruction
pnpm josh run:cut 1839 --deliverable <comment-url>                    # close a no-diff investigation lane as completed
pnpm josh run:cut --resume 1839                                       # a fresh process's entry check
pnpm josh run:cut --end                                               # clear the record
```

<!-- /usage -->

OpenAI relaunches through its lane supervisor (`failed` before writing the cut if none matches); Anthropic relaunches directly. Outside a lane only an `--impl` cut on a tree `run:hold <N> --fullrun` holds is taken: the record is written, nothing is relaunched, the session ends its turn and a fresh `fullrun #<N>` resumes it; any other cut there answers `not-a-lane`.

An accepted `--resume` makes the resumed session the owner of a single run's lane hold and keeps the
rest of that record. A hold another live run owns, another issue's hold or a failed write answers
`stale` and keeps the cut and the hold; an `--impl` cut is lost only if restoring it fails too.

A child relaunched after a ship stop is named owner by its launcher, and a detached ship is recorded beside the owner, so the hold is stale by owner only once
both have ended. Other holds are unchanged (`scripts/run/hold/run-hold-owner.ts`).

An `--impl` cut carries a **handoff** — the run's instruction verbatim plus what is done, what
remains and what was left alone — passed by path (`--handoff <path>`), never inlined, so a backtick
or `$` in it is not executed. The resume prints it to stderr; one with no instruction is `incomplete`.

`--deliverable <url>` closes a no-diff investigation lane (all criteria checked, no diff) as completed, citing it; `run:merge` counts it. Else `unready` names the gap.

**Output / exit codes:** stdout is one token, then its `pre-gate-cut.md` section unless `not-a-lane` / `fresh` / `concluded`. `run:cut <N>`: `cut`, `concluded`, `not-a-lane`, `unready`, `busy`, `failed` or `bad-handoff`. `run:cut --resume <N>`: `fresh`, `resume`, `resume-impl`, `stale`, `busy`, `handed-off`, `incomplete` or `over`.

**The dispatch mark:** `lane:dispatch` starts each child generation with `JOSH_LANE_CHILD` set to
the lane's issue number (`scripts/lane/lane-child-marker.ts`).

- It means "launched for issue `<N>`, not typed by a person"; set at launch, never written by the run.
- It is trusted only where it equals the lane's issue; otherwise, or with none (an interactive
  `fullrun`), the session is read as a person.
- `run:cut` looks up the open lane instead (`not-a-lane` otherwise).

**The gate guard:** the `pre-gate-cut` row of `pnpm josh rule:list` refuses `josh gate` in a lane with no cut record carried.

- It fires only for a marked child: the working directory is `<lane root>/<issue number>` and
  `JOSH_LANE_CHILD` names that issue (`run:cut`'s lookup need not agree byte for byte).
- It fires once per run, when the context warrants a cut (`cost_cli.session_verdict`), and is silent
  once the cut is carried; `--resume`, `--end` and `--json` do not count as taking the cut.

`--setup` is a usage error (`docs/maintainers/josh-commands-run-rationale.md` → "`josh run:cut` lost its setup-phase cut").

Detail: `docs/maintainers/josh-commands-run-rationale.md` → "`josh run:cut` in detail".

### `josh run:park`

<!-- usage: run:park -->

Park a lane child for a decision or an escalation, or clear the park.

```bash
pnpm josh run:park 1839 --body-file <path> --outcome "pnpm josh lane:launch 1839"   # options, tiers and a recommendation; then needs-decision, the record, run:release
pnpm josh run:park 1839 --clear                                                     # remove needs-decision, run:stalled and the record
pnpm josh run:park 1839 --escalate "needs a stronger model"                         # josh.worker.escalate only: run:stalled with the reason, resumed one profile up
```

<!-- /usage -->

The body follows one schema (`scripts/run/park/run-park-body.ts`): numbered options under `### 選択肢`, each with `- 層: A|B|C` and `- 必要な権限:` (a `run-park-permission.ts` word, e.g. `親（issue:close）`, `親（lane:fold <N> --into #<M>）`), then one `### 推奨` line — `<option number> <reason>`, or `推奨なし <reason>`.

A `親（…）` permission is tier A or B; a tier C option names `人` (or another non-parent word) with a `person:` outcome. Tier C with `親（…）` is refused before any write: `backlog:triage --adopt` refuses every tier C option.

Closing without implementing: tier A or B with `親（issue:close）` when the parent closes, tier C with `人` when a person decides.

A filing option the parked Issue then waits on (no close, no fold) adds `- 順序の理由: <kind> — <理由>`, `<kind>` one of `epic-chain-kind.ts`'s. Without it the park is refused as a serial carve-off: the child's own `lane:plan --single` (`split-assessment.md` → "Over the guide before the gate").

A body off the schema is refused before any write, naming the missing piece, printing the schema as the usage does.

A body recommending a tier A option that needs no permission (`run_park_body.auto_pick`) is refused next, exit `1`, no write: the child decides it, records `Auto-decided: …` with `issue:comment` and continues (`scripts/run/park/run-park-self-decided.ts`). `親` permission, tier C and `推奨なし` still park.

A body from a Claude session is refused too when the session has not dispatched `design-consultant` on `JOSH_DESIGN_MODEL` (default `fable`), or when it has no `相談: …` line; the posted body ends with a `josh:design-consultation park calls=<N>` marker (`scripts/agent/design-consultation.ts`).

A body on the schema is then judged against the Issue's trusted sources before any write (`scripts/run/park/run-park-answered.ts`); `--clear` is not judged, and the `backlog:drive` yield-cap park is a `run:stalled` stop, not a `run:park`.

- **Unanswered** — parks as below.
- **Answered** — exit `1`, no write: `Park refused: …` with each quote and its source, then record `Auto-decided: …` with `issue:comment` and continue. When the pick needs `親` permission the child cannot act on the answer, so it parks as a hand-off with a note naming the Issue's decision.
- **Failed** — exit `1`, no write: `Park failed: <cause>.` and `Retry: <how>`; follow the printed `Retry:` line.

The parent reads the tiers and the recommendation with `backlog:triage --apply <N> --adopt <k>` (`docs/josh-commands-backlog.md` → "`josh backlog:triage`"): a tier A or B option of a recommending park is the parent's.

`backlog:drive` decides a `推奨なし` park over a reversible option needing no permission or size approval (`backlogrun-park.md` → "A park the driver decides"); any other `推奨なし` park, a tier C option or a `complex-shape` park stays a person's (`backlogrun-park.md` → "A park left for a person").

The `lane-park` guard reads the local park record, so a parked child is not asked again. `--clear` succeeds with the label already off, releasing nothing; it also grants one more final review round. A landed park then runs `run:release <N>`'s implementation, so the hold and `in-progress` come off in one call; a tree whose hold names another run releases nothing — that run's ending does.

A park inside a lane appends the lane directory, its seat and `pnpm josh lane:close <N>` to the comment.

A released park prints `backlogrun-park.md` → "park and continue" after the release's line — a lane child `pre-gate-cut.md` → "A lane child records its park before it stops" — or one line naming it once this session printed it. A section that does not resolve exits `1` with the park landed; do not re-run the park.

**Output / exit codes:** one `park #<N>` line naming what was written, then the release's line; exit `0` once the label and the comment are both on the issue and the release succeeded (or, with `--clear`, once the label is off), `1` otherwise. The record is written only once both are on; a failed release keeps it and prints `pnpm josh run:release <N>` to re-run.

### `josh upstream:interrupt`

<!-- usage: upstream:interrupt -->

Stop for a defect in another package in one call: stash, file the upstream issue, backlink it on the finder, send the confirmation.

```bash
pnpm josh upstream:interrupt 2304 "<root-cause title>" --repo joshuafolkken/kit --body-file <path>
```

**Options:**

- `--repo <owner/repo>` — the upstream repository. Required.
- `--body-file <path>` — the upstream issue body. Required.
- `--blocks-finder` — passed to `issue:file`: the finder is recorded as blocked by the filing.

<!-- /usage -->

`--blocks-finder` applies even when omitted. The finder is recorded in the upstream Issue's blocked-by even across repositories, and `run:board` shows it with 🔗 at the end of the ⏳ lane row.

The finder's repository is fixed before filing and named in the backlink and in the retry target for a failed comment. A change to the current repository setting during filing does not move where the comment is posted. If it cannot be resolved, the command stops before any stash or write.

A third-party `--repo` files nothing: the body goes to the finder under `## Upstream candidate` for a person to post. An `unknown` party writes nothing. Each step prints one line; a failing step stops the rest and prints the command to re-run. Resume with the `stash:pop` line the backlink carries.

### `josh run:liveness`

<!-- usage: run:liveness -->

Say whether a delegated unit is still working, or stopped without reporting.

```bash
pnpm josh run:liveness 1169 --output <path>
pnpm josh run:liveness 1169 --output <path> --window 45 --gap 2 --repo joshuafolkken/app-kit
```

**Options:**

- `--output <path>` — absolute, under the home or temp directory; a symlink is followed and size compared as well as mtime.
- `--process alive | none` — overrides the process trace, which the command otherwise reads itself: the child's own command line (`fullrun #<N>`) or its detached ship supervisor.
- `--window <min>` — silent window the file must be frozen for (default 30).
- `--gap <sec>` — spacing between samples (default 5).
- `--repo <owner/name>` — a child in another repository.

<!-- /usage -->

**Output / exit codes:** stdout is one token; stderr explains. `alive`, `paused`, `stopped`, `settled` exit 0; `undetermined` exits 1. Growth in the transcript answers `alive` on its own. Two `undetermined` answers in a row is a check fault; the caller stops polling rather than escalating to `stopped`.

The lane state record answers first: `paused` for a lane `lane:pause` paused (its process is alive but suspended, so it is never `alive`), `settled` for an ended one; a running lane, or one with no record, is left to the traces.

### `josh run:ending`

<!-- usage: run:ending -->

Classify how a dispatched lane child ended (merged, cut, abandoned, unreadable).

```bash
pnpm josh run:ending 2118 --output <path>
pnpm josh run:ending 2118 --output <path> --repo joshuafolkken/app-kit
```

**Options:**

- `--output <path>` — the child's transcript, absolute and under the home or temp directory (validated the same way `run:liveness --output` is).
- `--repo <owner/name>` — a child in another repository.

<!-- /usage -->

**Output / exit codes:** stdout is one token; the reason and basis go to stderr. For `abandoned` the reason line is followed by a park body in the `josh run:park` schema. `merged`, `cut`, `outage` (the API was unreachable) and `abandoned` exit 0; `unreadable` exits 1. Completion is the CLOSED Issue, never `is_error: false`.

A body recommending nothing (a refused ask) goes to `run:park --body-file` unchanged. A body recommending re-dispatch is a tier A pick that `run:park` refuses: re-dispatch the lane directly and record `Auto-decided` instead of parking.

Detail: `docs/maintainers/josh-commands-run-rationale.md` → "`josh run:ending` in detail".

### `josh run:prep`

<!-- usage: run:prep -->

Bundle a run’s pre-edit reads: body, comments, state, dependency scope.

```bash
pnpm josh run:prep <N>
pnpm josh run:prep <N> --summary   # the work summary skeleton
```

<!-- /usage -->

`--summary` prints only the work summary's skeleton from the body: `## 現象` as Now, `## 期待結果` as Change, each `## 受け入れ条件` item as Check with an empty `- test:` under it. A missing section prints its heading alone; a body whose author is not trusted carries `issue:read`'s untrusted-body heading.

Its `=== ship preconditions ===` section asks, ahead of the ship, the refusals `josh ship` would otherwise meet late: a missing release classification, a runtime change whose PR body lacks `## 実機証跡`, and an unmapped acceptance criterion — printed with the `未記入` rows to copy. `met` when none applies; `unmet` lists each to fix before the gate. The ship and `followup` refuse on all.

Its `=== investigation ===` section names, before the first read, the step the investigation guard otherwise names only on its refusal: the limit and the `investigator` dispatch — the same wording, from `delegation-policy.ts`.

The investigator's saved conclusion is a durable run record keyed by repository and Issue, so a lane dispatched again after a yield prints it and skips the investigator; it is removed once the PR merges or a closed Issue's lane is withdrawn, and pruned after 14 days unwritten.

### `josh run:entry`

<!-- usage: run:entry -->

Open a run in one call: claim the tree, read the budget, bundle the reads, decide the pre-implementation step.

```bash
pnpm josh run:entry <N>                # a `fullrun`
pnpm josh run:entry <N> --to halfrun   # a run that goes as far as `halfrun`
pnpm josh run:entry <N> --adopt        # a `new` run's entry once <N> is filed
```

<!-- /usage -->

It runs `run:hold`, `cost --cut` (skipped in a lane child), `run:prep` and `run:step`. The `entry #<N> — hold: … · cost: … · verdict: …` line carries the facts the run branches on; a `busy`/`unknown` hold or an `over` budget short-circuits with a non-zero exit, and a stopped `halfrun` or `prrun` is adopted as `resume: …`.

`--adopt` claims by `run:hold --adopt <N>` instead — a `new` run's bare hold re-keyed to the Issue it filed; `none` or `busy` stops as a held tree does.

After the budget and before the reads, the entry synchronizes the tree: `stash:push "<command> [new] #<N>: pre-existing changes"`, `main:sync` (primary checkout) or `main:merge` (linked), then `stash:pop` after `stashed`. A failed step exits non-zero, keeps and names the stash, releases the hold and sends the `confirmation` Telegram.

A lane child fetches the default branch and, only when behind `origin/<default>`, runs `main:merge` without a stash; a level one runs nothing. Its failed fetch or merge stops the same way, with nothing stashed.

After `main:sync` and a clean `stash:pop`, the entry switches to the issue's branch `<N>-<slug>` (`check_and_create_branch`), so `review:selfcheck` and `preflight:check` find the issue. A failure only warns.

A stop after the switch leaves a branch with no commits; `run:hold`'s preflight reads it as the default branch.

A body row `- 取り込むブランチ: wip/<name> @ <sha>` → the entry merges that commit, not the branch tip, and `followup --merge` refuses a head lacking it (`scripts/run/entry/run-entry-adopt-branch.ts`).

`--to kickoff|halfrun|prrun|fullrun` names how far the run goes (default `fullrun`); the first line, `stage #<N> — at: … · to: … · start: …`, says where it starts. The stage table is `docs/how-to/run-issues.md`.

An issue with `run:planned` or a trusted plan comment reads as `planned`, and its `=== investigation ===` section says to skip the investigator — a lane dispatched again after a yield starts at its recorded plan.

A prior cut, including an adoption released after human review, may be ended for a reviewed PR's repair under the same checks as `run:add --retry`; `run:entry <N>` in the replacement worker then starts at implementation.

The process probe excludes the requesting worker's ancestry; another worker, a ship or unreadable ownership keeps the cut. In a live backlogrun, use `pnpm josh run:add <N> --retry` before dispatching the replacement worker.

A lane child entering a `planned` issue whose plan `lane:plan` has not cleared runs `lane:plan` on its plan comment's backticked paths before the report, printing the command and its verdict; `yield` gives the lane back at the entry with exit 2, as the entry probe does. A plan comment naming no path runs nothing, and `run:step`'s `lane:plan` line stays.

Detail: `docs/maintainers/josh-commands-run-rationale.md` → "`josh run:entry` in detail".

### `josh run:status`

<!-- usage: run:status -->

Bundle a run’s read-only status: issue state, cost verdict, carry counters.

```bash
pnpm josh run:status <N>
pnpm josh run:status <N> --repo <owner/repo>   # a cross-repo child
```

<!-- /usage -->

### `josh run:next`

<!-- usage: run:next -->

Print the next step a fullrun takes, computed from the run’s state.

```bash
pnpm josh run:next <N>
```

<!-- /usage -->

It maps what `run:prep` reads (through its own gather) to one step: a `CLOSED` issue is already done, a `required` dependency scope is updated first, a `needs-human-review` issue stops before its commit, else implement.

History: `docs/maintainers/josh-commands-run-rationale.md` → "`josh run:next` and `josh run:prep`".

### `josh run:step`

<!-- usage: run:step -->

Print the run’s next single action, computed from the event stream, carry record and issue state.

```bash
pnpm josh run:step <N>   # the run's next action for issue <N>
pnpm josh run:step       # the `backlogrun` parent's next action
```

<!-- /usage -->

It lifts `run:next`'s fold from an _event_ to a whole _run_, reading the event stream (`run:event`), carry record (`run:carry`) and issue state (`run:prep`) — never the conversation.

The line is a command for a phase that has one: `followup` after a PR opens, `run:merge <N>` after a merge, `backlog:next` after a park, `run:cut --resume <N>` after a cut (until a `resume-impl` answer appends `resume`, which reads as `implement` again), `run:carry --cut` after a Codex parent's dispatch below the cut cap.

Otherwise it is a fixed verdict (`implement`, `human-review`, `update-deps`, `already-done`, `gate`, `wait`, `stop`, `unknown`), or a `decide:` line for the one Tier-B point it surfaces — a closed issue whose tree still holds uncommitted work.

With no cut, `gate` means this worktree's current tree passed the gate or a recorded review; `wait`, its detached ship runs.

It dispatches rather than re-decides: a merged child's outcome stays `run:merge`'s, the next issue `backlog:next`'s. `run:next` is its degenerate form.

**With no issue number it answers for the `backlogrun` parent**, from the carry record alone: `run:carry
--cut` for the live record this session drives — whatever the plan held, an empty backlog included, so
the supervisor's driver runs the idle watch — `pnpm josh retrospective` at a drain that owes one, `wait`
at the cut cap, `stop` once the session has handed the record off, and `unknown` (exit 1, with the usage
on stderr) in a lane child or when no record is this session's.

When `run:prep`'s ship preconditions are unmet, `run:step` prints that same block on stderr, so stdout stays the action lines — once per session while the block reads the same (`run:entry`'s bundle counts), then one line naming `pnpm josh run:prep <N>`.

A lane child whose plan `lane:plan` has not cleared gets `pnpm josh lane:plan <N> <paths>` under `implement`, its plan comment's paths (`<path>...` with none) — already run when `issue:plan` ran it on the recorded plan, or `run:entry` on a `run:planned` issue's plan comment.
All three print it with a line naming `--imports`.

In a **dispatched lane child** (read from the dispatch mark, `lane-child-marker.ts`) a merge or an
outage position prints `stop` rather than `run:merge <N>`: `run:merge` is the
parent's budget command and returns `busy` in a child (the complement of the runtime `lane-carry-conflict` refusal).

The **end-of-run retrospective is opt-in**, gated by `JOSH_RETROSPECTIVE`. The drain and stop positions print the retrospective command only when it is
set to `on` / `1` / `true` / `yes` (trimmed, case-insensitive), and `wait` / `stop` otherwise.
The **default is off** — an unset or unrecognized value leaves it off. The switch gates only
whether the step is printed: `pnpm josh retrospective` still runs by hand, and the three existing exclusions (a lane child, a done retrospective, a consumer
checkout) are unchanged.

### `josh run:merge`

<!-- usage: run:merge -->

Collapse a backlogrun merge event into one call: confirm the child, do the post-merge steps, offer the next child.

```bash
pnpm josh run:merge <N> --epic <E> --repo <owner/repo> --output <path>   # prints the next child number, or a verdict
pnpm josh run:merge <N>                                                  # backlog offer (no epic)
```

**Options:**

- `--epic <E>` / `--repo <owner/repo>` — offer the epic's next children; omit both for the opted-in backlog.
- `--owner <pid>` — the parent's process, so the carry count respects the ownership guard; omitted, the calling session.
- `--output <path>` — the transcript the outage and usage-limit splits read; absent, they are off.
- `--driver` — the caller is `backlog:drive`, which has no context to cut and asks `backlog:offer` itself, so the merge is never handed back `over` and answers `deferred` in place of the next offer.
- `--stash` — before classifying, stash the lane's uncommitted work and comment the `stash:pop` line on the Issue — the stopped-unit recovery.

<!-- /usage -->

Confirms the child from GitHub and does its post-merge steps: a **merged**
child (CLOSED by a merge, read off its timeline) closes epics beside `main:sync` (skipped while another run holds it), is counted (resets the failure streak) and its `merge`
logged once at confirmation, then `lane:close <N>` and the epic counters; a merged lane slow for its size (`lane:breakdown`'s pace; unsized, over 40 net
minutes of `lane:net`; adopted, never) comments its breakdown by stage (`lane:breakdown`) on the lane's Issue once and launches a detached session that searches the longest stages first and files its unfiled causes against the lane, recorded as a `note`
event (the start note carrying the longest stage, which the board draws after 🔍) (`lane-overrun.ts`, its wording `run-event-overrun.ts`), its result `folded #A,#B` / `filed` / `recurred #M` / `none: <why>` — the causes one file or mechanism shares filed as one Issue, or folded into an open one touching the same files;
a lane within it notes `#N net: M min`, one with no net time `#N overrun skipped: <reason>`; a launch that failed (`not investigated: <why>`) is launched once more at the next merge, whichever child merged; every 30th merge in the
lane ledger launches one baseline investigation of the median lane — the stages and sub-stages that spend the most per merge
in `lane:stats --period 3`, its causes filed by the overrun's rules (at most five, the largest reducible minutes first, each 1 minute or more) — noted `baseline @M merges: <outcome>` (`lane-baseline.ts`,
its wording `run-event-baseline.ts`), a finding on the board. Both investigations are off by default and run only while
`JOSH_LANE_INVESTIGATION` is `on` ([environment variables](./environment-variables.md#runs)): off, an overrun notes
`#N overrun skipped: disabled (JOSH_LANE_INVESTIGATION is not on)` with no breakdown comment or launch, no failed launch is retried, the other notes are unchanged, and a due baseline launches and notes nothing. The board's
merged row ends `M′`, the child's own filed numbers, then that outcome (`⏭`, `🔍`, `🔍 ↪N`, `🔍 ∅`, `🔍 💥`, spinner)
and the investigation's (its launch's `JOSH_LANE_OVERRUN` mark, on the `filed` event), groups two spaces apart
(`47′  4847  🔍 implement 31′ · 4856`), and while `JOSH_LANE_INVESTIGATION` stays off every merged row ends on its filed numbers alone, whatever its note (no `M′`, no outcome); a 🏁 or ⏩ row keeps all the numbers; a failed sync logs nothing; a **parked** child (`needs-decision`,
`run:stalled` or `already-done`) only has its `in-progress` dropped; an **outage** child (OPEN, unparked, exit record shows it could not
reach the API, or a host restart killed it — dispatched before the host booted, its log not ending on an exit record — or its log's last 20 lines show a GitHub
rate limit or an expired `gh` login, `run-merge-github-limit.ts`) has it dropped, unparked and uncounted: re-dispatchable;
a rate limit adds to no streak, and a `usage-limit` event names the exhausted resource's `gh api rate_limit` reset (none or unread: 30 minutes on);
a **usage-limit** child (OPEN, unparked, exit record shows a Claude usage limit stopped it) has it dropped, unparked and counted
against no streak, and a `usage-limit` event names the reset (unreadable or past: 30 minutes on); `backlog:drive` launches nothing before it;
a **failed** child (OPEN, unparked, not an outage) has it dropped, is parked with `run:stalled` and counts against the failure guard — unless it records
an open blocker, a `- 実施可能日:` still ahead or a `- 実施可能条件:` not yet met (or, its body unreadable, carries `not-before`): then it
is **waiting**, unparked and uncounted, its comment naming the wait.
Evidence found missing after an investigation can also wait, through [the observation-wait declaration and evidence checklist](./observation-waits.md). It is judged independently of the first merge-count condition, and an unknown form or a failed evidence fetch does not resume it.
A **withdrawn** child (a `lane:withdraw` on the stream, or CLOSED with no merged pull request) counts and logs nothing
and launches no investigation; its lane is withdrawn through `lane:withdraw`'s path unless already withdrawn — kept, as the `run:wake` sweep keeps one, where its branch has commits on no remote; a retry where the withdrawal cannot read it.
A failed child whose detached `josh ship` ended is parked for its stop: the comment's `Why` names the
newest `ship-stop` line since launch, else the ship's result and `pnpm josh ship --log <N>`. A stop
followed by `relaunch-failed` (the relaunch started nothing) is unanswered, re-dispatched whatever the
dispatch log's mtime; a child parked at the per-child re-dispatch cap leads its `Why` with the cap, its
re-dispatch count and its newest `relaunch-failed` line.
A **cut** child (OPEN, unparked, its lane holding a declared cut no successor adopted) is neither
parked nor counted: its successor is relaunched in its lane once
per cut; a relaunch that cannot start, or a second unadopted return, is the failed child instead. An OpenAI lane is left to its supervisor.
A parked, failed, waiting, outage or usage-limit child's lane is closed when vacant (no commit past the default
branch, clean tree, no live process — `lane-vacant.ts`), else kept.

**Output:** one child number (or several, one per free lane), or a verdict token. Beyond the offer
`epic:next` prints (`run` becomes numbers; `wait` / `stop` / `complete` / `error` pass through), it adds
`over` (the merge crossed the `pnpm josh cost --cut` context threshold: hand the lanes over and cut),
`stop` (a failed child left unparked), `resumed` (a cut child's successor was relaunched — await that lane again), `retry`
(unreadable), `busy` (refused count; exit 1).

A human-review child keeps its lane and hold, counts nothing, and offers more children.

### `josh run:review`

<!-- usage: run:review -->

Start test:pinned in the background, run the gate and, once it is green, write the /code-review brief to a file, printing its path (--join to join them; it stops on an unpinned change).

```bash
pnpm josh run:review                             # detach test:pinned, wait for a green gate, write the brief (the interaction brief after it where due) to a file and print its path, then launch a reviewer per brief
pnpm josh run:review --code-only                 # josh ship's own open: code's brief alone, since the ship opens the interaction brief itself
pnpm josh run:review --unpinned-ok "only logs"   # check beside the pair as ever; the join prints the list and the reason and carries on past unpinned places
pnpm josh run:review --join                      # after the review returns: join the gate and test:pinned; exit 3 on an unpinned change
pnpm josh run:review --join --fixing             # the join when round 1 has fixes to make: no grace on test:pinned, left running; prints the unpinned places the cache already holds
pnpm josh run:review --join --chunk              # `run:chain`’s join: a gate still running at the `ship:wait` chunk exits 4, `pending` — re-run the same command
pnpm josh run:review --pinned                    # collect a stopped ship's remaining verdicts before editing or retrying; a lane child waits only for this continuation
pnpm josh run:review --push 2                    # launched by a lane open: push and open the PR at a green gate, recording the review plan’s slot count on the ledger
```

<!-- /usage -->

It composes `josh gate` and `josh review:brief` and changes neither, so `review:attest --check`'s nonce/checkout contract is unchanged.
Where this branch's issue owes an interaction review not yet recorded, the `review:brief --interaction`
brief is written to its own file after code's and both paths are printed, so the round-1 reviewers run
side by side and `josh ship` reuses both records; `--code-only` is the ship's own open and prints code's
brief, since the ship opens the interaction brief itself. While a carried code review stands
(`docs/how-to/land-a-wip-branch.md`), no code brief is opened, only the interaction brief where due;
`--code-only` still opens code's.

The default waits for the gate to finish and writes the brief to a file and prints its path only on a
green gate, so round 1 and its snapshot read the tree the gate passed; a red gate prints its log and
exits non-zero with no brief. `--join` reads the settled gate, prints the timing, and **exits non-zero on a red gate** —
"a review verdict is not adopted over a red gate". A gate that passed on a tree that moved after it
(a review fix in place) exits `2` and says so rather than `Gate RED`; `josh ship --review` drains it
and its gate stage re-runs on the moved tree. `josh test:pinned --record <token>` runs detached beside
the gate; `--join` prints its lines and **exits `3` on an unpinned change**, which `josh ship --review`
never drains (`--unpinned-ok`: above). A check `--join` started again on a moved tree is waited on for
the grace, so an unpinned hunk stops the join rather than the ship; under `--fixing`, or past the grace,
it is left running for the ship's pre-detach. `review:record` reads a skipped
`--join`.

A finished first-unpinned cut without a reason collects the existing remaining probe at
the join; `review:record` also collects a ship's remaining probe even after the join was read.
An unchanged tree reuses the answer. A moved tree settles the old probe into the cache before probing
the current tree's cache misses. Unchecked limits and incomplete/failed probes remain explicit.

The reason and places `--unpinned-ok` accepted stay for the
branch in the git directory (`josh-unpinned-ok.json`), the reason from the launch on, so a round-1
fix that moves the tree past the join still leaves it; a later run with no reason carries on under it
while every place, keyed by file, function and the lines replaced and put in, is recorded, and a
`josh ship --review` given no reason carries it as its `--unpinned-ok`. A scoped refusal launches
neither; a reopen stops the last check. A dispatched lane child whose round 1 is recorded on a tree
`josh ship` reuses is refused before either launches, pointed at `josh ship --detach --review`, and
`josh review:record` names the same next step after a code round the ship reuses. The overlap's reader is `chain-rule.md`.

### `josh run:tail`

<!-- usage: run:tail -->

Close a run in one call: return to the default branch, commit the observation ledger, read the citations, decide the release scope.

```bash
pnpm josh run:tail <N>                 # the closed issue
pnpm josh run:tail <N> <follow-up-N>   # and a follow-up filed this run
```

<!-- /usage -->

It folds `main:sync`, `observations:flush`, `issue:cite` (the closed issue and any follow-ups filed this run) and `release:scope` in order (the ledger commits before the release scope reads main) under one header per step, non-zero if any failed. The review verdict, merge and push stay their own calls.

The flush is residual: a run's lines ride its own commit, so it commits only a line appended after that and otherwise prints `clean`. The checkout returns to the default branch first because the flush refuses anywhere else.

**Every linked checkout and lane child skips `main:sync` and `observations:flush`**; the checkout keeps its branch, and its ledger lines merged with its own pull request.

### `josh run:board:build`

<!-- usage: run:board:build -->

Rebuild the web board with the theme add-ons this project installs, for `run:board --serve`.

```bash
pnpm josh run:board:build   # after installing, removing or updating a theme add-on; then restart `run:board --serve`
```

<!-- /usage -->

### `josh ship`

<!-- usage: ship -->

Ship a change in one call: gate, commit/push/PR, the CI-wait merge and the report bookkeeping, stopping at the first failed step.

```bash
pnpm josh ship "<title> #<N>" --body-file <path>
pnpm josh ship "<title> #<N>" --review             # both review rounds inside the ship
pnpm josh ship --detach "<title> #<N>"             # hand the ship to a supervisor; on `launched` and `cost --cut` `under`, wait one `ship:wait` chunk
pnpm josh ship --log <N>                           # a detached ship's log
```

**Options:**

- `--body-file <path>` — the PR body carrying the live-execution evidence `followup` gates on, written under `.josh/tmp/`; forwarded to `git -y` alone.
- `--notify-message <text>` — forwarded to `followup` alone.
- `--review` — runs round 1 beside the gate; after sync and round 1, an owed round 2 runs beside the gate and joins before the PR opens. A High or unfixed Medium stops the ship. After a pre-detach `test:pinned` stop, collect remaining verdicts with `pnpm josh run:review --pinned` before editing or retrying.
- `--unpinned-ok <reason>` — forwarded to round 1's `run:review`, past `unpinned` places no test can pin.
- `--detach` — hands the ship to a supervisor (implied in a lane child); a stop emits `ship-stop` (`--log <N>`). The preflight, type check, unused exports, cspell, guard tests and (`--review`, under `--unpinned-ok`, given or recorded, only if round 1 is reused) `test:pinned` precede hand-off, the checks even after a preflight refusal, so one stop reports every failure.

<!-- /usage -->

It runs `git -y`, `followup` and `run:tail` in order, under one header per step. A red gate stops the ship before the followup merges; a sync that merged the default branch pushes onto an open pull request ahead of the gate, and the commit stage pushes the gated tree. The report names the stopped step.

The first positional is the `"<title> #<N>"` string `git -y` and `followup` take; `run:tail` gets the issue number off its tail. Further positionals are follow-up citations filed this run, forwarded to `run:tail` after the closed issue.

A `preflight` stage first asks every pull-request precondition, so a stop lands before review and gate. A pass is reused on an unchanged tree, base, title and body, except `prepared-children`, which publishes the lane's children; one unplanned or in no epic refuses.

A detached re-ship (`--detach`, or any lane child's) after a review failure (`check` / `finding`) or a followup `check`, on an unmoved base, skips the pre-detach preflight and fast checks, printing `pre-detach: skipped …`. A `--review` ship still runs `test:pinned` there; the supervised preflight and gate run.

Over a green gate, a clean main move is not merged before the push (`… not merged again; …`): PR CI on the merge ref catches a combined break. A conflicting or unreadable one is merged and gated.

A followup red after a main move is merged, gated and pushed there, printing `followup: the default branch moved …`; only a red there stops.

One precondition is `unplanned`: a branch-diff code file the lane's `lane:plan` record does not list stops the ship with `unplanned: <files>`. Only script sources (`.ts`, `.js`, `.svelte`, `.sh`, …) count — never tests, Markdown, data files, `docs/**`, `prompts/**` or `.josh/**`; a branch with no or a yielded plan record passes.

In scope, run the `lane:plan` command the stop prints (every path) and comment the reason on the Issue — on `yield` another lane holds the file: follow its printed instruction; out of scope, revert the file and file it with `issue:file`. The stop row and `lane:stats` count it as `unplanned`, `(noticed)` once an earlier notice printed it.

`check:related`, `run:review --join` and a lane child's `review:record` print the same notice ahead of the ship, so a file a fix adds is planned first.

A re-run resumes: a per-issue stage record, honored only where git state agrees, skips finished stages; each stage is logged as a `ship-stage` trace event.

A lane child always ships with `--review`, after its in-implement round 1. The `review` stage reuses a round 1 attested on this branch whose tree held, or moved only where round 2 reads, and ends `skipped` (`done` when an owed interaction review then runs); any other round 1 is reviewed again. A gate stage that reuses a green record ends `skipped` too.

Round 2 re-runs only on a moved tree or base, or a stale review — a person's issue update taken in after it; a tick or a `josh issue:defer` edit is none. A round 1 gone stale is not rerun: round 2 reads the whole change, and stale again after round 2 holds the ship (`prompts/review.md` → "Review round cap").

The review stage's `ship-stage` line carries the reason after `|` (`reused: …` or `ran: … — <cause>`), and `lane:breakdown` prints it beside the stage.

A supervisor whose `sync` changed its own code hands the stages after it to a successor on that code (same launch record); a successor that does not take over leaves it running on.

Detail: `docs/maintainers/josh-commands-run-rationale.md` → "`josh ship` in detail".

### `josh review:submit`

<!-- usage: review:submit -->

Write a reviewer's findings, read from stdin, where the ship or review:record --from-slot reads them; --review lints the review in the same call.

```bash
pnpm josh review:submit < findings.txt                             # the /code-review slot
pnpm josh review:submit --interaction < findings.txt               # the interaction review slot
pnpm josh review:submit --none                                     # a review with no findings
pnpm josh review:submit --review "$PWD/review.md" < findings.txt   # lint the review and submit the findings in one call
```

**Options:**

- `--none` — a review with no findings; empty stdin without it is refused.
- `--review <absolute-path>` — the reviewer's markdown review, by absolute path (josh runs from the package root, so a relative path is refused), linted against the rubric's output format in the same call; a violation and a grammar refusal are reported together, and nothing is written while either stands.
- `--round <1|2|3|4|5>` — the rubric shape `--review` is linted against; round 1 by default.

<!-- /usage -->

A ship's reviewer, or the `reviewer` agent `run:review` briefs, pipes its findings here, one `review:record` line each.
The command writes them to the slot's findings file, where the ship or [`josh review:record --from-slot`](josh-commands-automation.md#josh-reviewrecord) reads them, so no path or finding is copied by hand. A line outside the grammar is refused, and nothing is written.

### `josh ship:wait`

<!-- usage: ship:wait -->

Wait on a detached ship through its gate and review round 1, so a stop there returns to this session (returned | passed | ended | pending).

```bash
pnpm josh ship:wait <N>   # re-issue it on `pending` while `cost --cut` is `under`; `returned` prints the stop to fix
```

<!-- /usage -->

A stop in the gate or review round 1 returns to the lane session waiting here; with no session waiting, a fresh one is launched as before.

Detail: `docs/maintainers/josh-commands-run-rationale.md` → "`josh ship:wait` in detail".

### `josh wait`

<!-- usage: wait -->

Wait until a pid or process ends or a file exists, or one ship:wait chunk (done | pending).

```bash
pnpm josh wait --process "run:chain <N>"   # as `pgrep -f`
pnpm josh wait                             # a background subagent: the chunk
```

<!-- /usage -->

- A lane child's own `check:related`, `lint:related`, `test:related` or `test:unit` runs detached and returns within the chunk (`scripts/josh/bounded-check.ts`). If it finishes in time, its output and exit code print as a synchronous run's.
- Otherwise it prints `pending`, exits 75 so a `&&` chain stops, and names the `josh wait --result <dir>` that collects them; a check killed before writing its exit code collects as a failure.

### `josh ship:evidence`

<!-- usage: ship:evidence -->

Run a command and append its invocation and output tail to the ship body draft’s live-evidence section (exits with the command’s code).

```bash
pnpm josh ship:evidence <N> -- pnpm josh <command>           # the run picks which command is the evidence; the format is written for it
pnpm josh ship:evidence <N> --fresh -- pnpm josh <command>   # runs it even when this tree already holds a recorded run of it
```

<!-- /usage -->

The command runs with `NO_COLOR`; its invocation is written as a code span and the last 40 lines of its combined output in a fence, at the end of the draft's `## 実機証跡` section, the shape `josh ship`'s preflight reads.
A draft is required: `josh run:prep <N>` writes it.

A command already run on this tree with the same arguments is not run again: its recorded output tail and exit code are written, under a `reused: tree <hash> … at <time>` line in the draft (`scripts/gate/tree-verdict.ts`).
The key sees only the tree, so `--fresh` runs a command that reads state outside it (GitHub, a server) again.
