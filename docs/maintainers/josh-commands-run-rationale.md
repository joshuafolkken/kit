# josh run, lane and session command reference — rationale and history

History behind [josh-commands-run.md](../josh-commands-run.md) and its split-off pages
([board](../josh-commands-board.md), [lane](../josh-commands-lane.md),
[session](../josh-commands-session.md)), kept here so the reference states
only each command's contract — what it does, its arguments, output, exit codes and side effects.

## Codex batch permissions

Trusted local Codex batches use the shared launcher's built-in `:danger-full-access` permission
profile and `approval_policy="never"` for scheduler, worker and reviewer, including supervisor
generations (joshuafolkken/kit#5438). Custom filesystem profiles and Git pointer pins are retired.

SQLite remains checkout-local; workers retain their rollout and the other roles remain ephemeral.
User/project configuration and hooks still load. Merge, deletion and other explicit-authorization
rules and verification gates remain in force. Codex hooks and Claude Code's deny list are separate
mechanisms.

The built-in profile and approval policy are documented in the
[OpenAI configuration reference](https://learn.chatgpt.com/docs/config-file/config-reference).

Start these batches from a normal Terminal outside an inherited OS sandbox. A child permission
profile cannot remove its parent's OS restrictions: Git worktree administration, RSS collection and
nested sandbox tests can still be refused under a restricted parent. Such a refusal needs a fresh
launch from the permitted environment, not a weaker verification gate.

## `josh lane:dispatch` applies `in-progress` before it launches

Before the label moved to the dispatch, a lane counted as busy only once the child's own `fullrun`
reached its apply — a window that used to be tens of minutes, during which another session could
claim the same issue.

## `josh cost` and `josh time` lost their report scopes

`josh cost` once carried report scopes and a `--cap` threshold; both are retired, and the hand-off
aggregates they produced live in `josh time`. `josh time`'s additional report scopes
(`--issue` / `--session` / `--epic` / `--last` / `--period`) and the `--instructions` / `--top`
modifiers they carried were retired with no rule or decision reading them (joshuafolkken/kit#2017),
leaving the run tree as the only scope. `--split-at <ISO time>` is not a scope: it splits that same
tree at one instant, for the before/after reading a change to the run is judged by
(joshuafolkken/kit#4000).

`--session <id>` came back with a reader: judging where a no-filing finish spends its wall clock.
A no-filing session and its producers run beside other sessions, so the run tree its start falls in
holds every session of the day; `--session` reads that one session and its delegated units as the
same tree report instead, adding no second report. It is not the retired single-session scope: it
carries the subagents, and the default stays the run tree.

## `josh edit:files` is a command rather than advice

joshuafolkken/kit#2202 folded the pre-edit _reads_ (`josh read:files`) and left the edits to native
multiple `Edit` blocks, on the ground that presupposing a multi-edit tool would leave the rule unfired
where the harness lacks one. joshuafolkken/kit#2366 measured that bet across six lanes — **230 of 230
edit turns issued a single `Edit`**, a per-turn density of exactly 1.000 — so native multiple edits
never happened. A composite command is the only lever measured to move round-trip density
(joshuafolkken/kit#2165, joshuafolkken/kit#2162, joshuafolkken/kit#2202).

## `josh read:set` lists `pre-gate-cut.md` as a point-of-use read

`pre-gate-cut.md` joined the point-of-use list in joshuafolkken/kit#2289: it is the single source of
the pre-gate cut every implementing run and every dispatched lane child reaches, so its ~10k-token
read was a point-of-use read the count had silently omitted. The per-run dollar figure assumes the
measured mean run of the 2026-09-21 backlogrun (epic joshuafolkken/kit#2280).

## `josh run:next` and `josh run:prep`

`run:next` is the consumer joshuafolkken/kit#2165's `run:prep` was built to have, and the foundation
the entry-read trim of epic joshuafolkken/kit#2166 rests on.

## `josh run:cut` lost its setup-phase cut

The setup-phase `--setup` cut (joshuafolkken/kit#2346) was retired (joshuafolkken/kit#2489): a lane
child's context is bounded by the threshold-gated implementation cut alone.

## Where each command came from

The issues that introduced or reshaped each command, kept here so the reference carries no
provenance citations. Read an issue for the decision behind a behavior; the reference states only
the behavior. joshuafolkken/kit#3277 moved these commands out of the automation reference.

| Command                              | Issues                                                               |
| ------------------------------------ | -------------------------------------------------------------------- |
| `josh run:hold` / `josh run:release` | #2760, #2796, #3023                                                  |
| `josh run:pause`                     | #4160                                                                |
| `josh run:carry`                     | #2136, #2342, #2492, #2760                                           |
| `josh run:cut`                       | #2346, #2354, #2382, #2484, #2489, #2760                             |
| `josh run:ending`                    | #2240                                                                |
| `josh run:entry`                     | #2372, #2760, #2796, #3023, #3042                                    |
| `josh run:status`                    | #2165                                                                |
| `josh run:next`                      | #2165, #2166, #2188                                                  |
| `josh run:prep`                      | #2165, #3154                                                         |
| `josh run:step`                      | #2248, #2297, #2370, #2653, #3154                                    |
| `josh run:merge`                     | #2024, #2240, #2484                                                  |
| `josh run:review`                    | #2179                                                                |
| `josh run:tail`                      | #2372, #2763, #2919, #2979                                           |
| `josh ship`                          | #2398, #2426, #2427, #2428, #2457, #2489, #2500, #2946, #2966, #3222 |
| `josh run:report`                    | #2249, #2393                                                         |
| `josh run:event`                     | #2205, #2207, #2492                                                  |
| `josh run:progress`                  | #2156, #3102                                                         |
| `josh run:board`                     | #3430                                                                |
| `josh cost`                          | #2406                                                                |
| `josh read:set`                      | #2021, #2256, #2280, #2289                                           |
| `josh doc:read`                      | #1797, #2188                                                         |
| `josh read:files`                    | #2202                                                                |
| `josh edit:files`                    | #2162, #2165, #2202, #2366, #2493                                    |

## `josh run:pause` in detail

Four steps, in order: set the work aside — on `<issue>`'s own lane branch (`<issue>-lane`) as the commit `wip: run:pause: #<issue> waits on #<prerequisite>` (a commit, so the branch carries any conflicts already resolved; `--no-verify`, so no hook refuses unfinished work), elsewhere as the stash `run:pause: #<issue> waits on #<prerequisite>` (`stash:push`); comment on `<issue>` with the resume — `main:merge` on the lane, or the `stash:pop` that recovers the stash (`issue:comment`); record `<issue>` blocked by `<prerequisite>` — through `epic --add`'s insertion of `<prerequisite>` `--before <issue>` into `<E>` (called in process, so no `--order-reason` is read) when an open epic tracks `<issue>` and no epic tracks `<prerequisite>` (one another epic tracks gets the relation only, since an issue belongs to one epic); directly followed by `epic --reconcile <E>` when it tracks both, so the prerequisite keeps the orders it already had; directly otherwise; then `run:release <issue>`. Each step checks whether it is already done before it writes, so a rerun after a failure continues from the step that failed — a relation already recorded inside an epic tracking both is reconciled again, so a reconcile that failed after the write is retried.

**Output / exit codes:** one `<step>: <detail>` line per step done (`already` for a step an earlier run did). A failure prints the step, the steps done and the rerun to stderr and exits 1.

## `josh run:hold` / `josh run:release` in detail

**Output / exit codes:** stdout is one token; explanations go to stderr. `run:hold`: `hold`, `busy`, `reclaim` / `resume` / `park` (preflight found uncommitted work, an open PR or a branch with commits beyond the default branch or uncommitted changes in its lane, or a merged/closed PR; a branch with none of those is no leftover work; a clean tree already on the issue's own `<N>-*` branch is where the run resumes, so it takes the hold, and `resume` from the default branch names the `git switch` that gets there — or the `cd` into the lane directory when an open lane has the branch checked out), `unknown` (exit 1). `run:release`: `released`, `none`, or `held` (exit 1). A record over 8 hours old on a clean tree is replaced; on a dirty or unreadable one, `busy`. A `hold` answer is followed by the `josh run:tidy` sweep below, reported on stderr.

## `josh run:carry` in detail

- `--stopped <reason>` rides on `--end`: the run ended by _stopping_ rather than finishing, so one ⏸️ confirmation is pushed with the reason as the record is cleared, reaching the person after a cut a headless parent's report would not. A bare `--end` (a clean finish) stays silent, and because `--end` removes the record a second `--end --stopped` never sends twice. Named without `--end` it is ignored.
- `--end` over a live record first collects each lane the run launched and never settled whose issue merged — closed by a merged pull request, or left open behind one — exactly as `run:merge` would: the merge is counted, put on the event stream and in the ledger, and the lane closed. A lane a detached `josh ship` still supervises, or one that did not merge, is left; a failed collection goes to stderr and the record is still cleared. The run it removes is kept as the last ended run — its invocation, start and end, one record overwritten by the next `--end`.
- A clean `--end` is refused with `running` (exit 1) while a lane the run launched still runs (joshuafolkken/kit#9208): ending then would leave that lane's merge with no run to count it and the board frozen short of it. The lanes are read after the collection above, so a merged lane does not count; a failed read fails open. `backlog:drive` only finishes once its lanes settle, so its clean end is not refused; a `--stopped` end never is. A lane whose run already ended still has its merge put on record by its ship's lane close.

## `josh run:wake` in detail

**A run started by [`pnpm josh backlogrun`](../josh-commands.md#josh-backlogrun) already has its supervisor**: the command starts it beside the parent, where it inherits the credential the parent's Bash tool does not pass on, and it claims its record before the parent's `run:carry --begin`. The parent's `--start` then answers `running`. Until the record is carried, `--loop` waits while the launched parent is alive and exits without a record once it is gone.

## `josh run:cut` in detail

The relaunched child is started at the **effort of the phase it resumes into**: a pre-gate resume drives the gate, commit, PR and merge — the mechanical ship/bookkeeping region, lowered — while an `--impl` resume into implementation keeps the role default. A stored lane profile takes the phase's effort and the phase's model where the phase has one — pre-gate runs on `sonnet`, overridden by `JOSH_WORKER_SHIP_MODEL`, and lowered to the Issue's `josh.worker` profile when that is weaker (`scripts/agent/agent-ship-cap.ts`); a Codex lane keeps its model — and a person's `JOSH_WORKER_EFFORT` still wins over the phase value. The phase names live in `scripts/agent/agent-profile-schema.ts` and the phase→effort and phase→model tables in `scripts/agent/agent-role-profile.ts`, single-sourced so the phase a cut records and the phase the effort is keyed on cannot drift.

Output / exit codes: stdout is one token. `run:cut <N>`: `cut`, `not-a-lane`, `unready` (clean or default-branch tree, or a lane tree without the hold — its resume would answer `stale`), `busy`, `failed`, or `bad-handoff` (an unreadable or oversized `--handoff`, or an `--impl` cut given none — its resume would answer `incomplete` — or one over a review round attested on the branch but neither `review:record`ed nor carried under the handoff's `findings`). `--setup` is a usage error: a lane child's context is bounded by the threshold-gated implementation cut alone ("`josh run:cut` lost its setup-phase cut" above). `run:cut --resume <N>`: `fresh`, `resume`, `resume-impl`, `stale`, `busy`, `handed-off`, `incomplete` (matched the tree but carried no instruction), or `over` (an implementation cut asked for by a session still over the context-cut threshold; the record is kept for a fresh session).

## `josh run:ending` in detail

Classify how a dispatched lane child _ended_ — a different question from `run:liveness`'s "is it still going". `run:liveness` cannot see a child that stopped mid-implementation: its output freezes exactly as a completed child's does, and a `subtype: success` exit reads as a clean finish. This reads three traces the child leaves behind — a carried cut record (it handed off), a CLOSED Issue (it merged), or an OPEN Issue with no cut (it ended in the middle) — and, for the last, prints the exit-record basis a park comment should carry.

**Output / exit codes:** stdout is one token; stderr carries the reason and the basis. `merged`, `cut`, `outage`, `abandoned` exit 0; `unreadable` exits 1. The verdict never reads `is_error: false` as a completion — completion is the CLOSED Issue. A mid-implementation ending is split in two: `outage` when the exit record ended in error on a transport-failure signature — the API could not be reached — and `abandoned` otherwise. The `abandoned` basis is a whole park body (`scripts/run/ending/run-ending-park.ts`): its reason names the exit-record fields read (`subtype`, `num_turns`, `permission_denials`) and whether work remains, and its options and recommendation follow the `run:park` schema — re-dispatch the lane, or `推奨なし` when the child left a refused ask, where every option needs a person so the after-merge driver does not re-dispatch it; the `outage` basis names the signature, so the parent leaves the child re-dispatchable.

## `josh run:entry` in detail

shape `backlog:offer` folded the parent loop head on. It asks `run:cut --resume <N>` before the hold: any answer but `fresh` prints `entry #<N> — resume: <token>` with that command's exit code and claims nothing, since an implementation cut outside a lane keeps its hold. A stopped `halfrun`'s hold is adopted: `resume: halfrun`. A stopped `prrun`'s is adopted too, as `resume: prrun-merged` (merged by hand — the tail only), `prrun-merge` (unmoved here and on the pull request, and clean — merge without the gate) or `prrun-gate` (moved or dirty — the gate again).

`--to kickoff|halfrun|prrun|fullrun` names how far the run goes (default `fullrun`). Unless a cut resumes, the first line is `stage #<N> — at: <state> · to: <command> · start: <start>`: the state is read off the issue (`fresh`, `planned` from the `run:planned` label, `halfrun-stopped` / `prrun-stopped` from the hold's stop mark, `merged` from a closed issue) and the start is `plan`, `implement`, `gate`, `followup` or `reached`. `reached` prints that line alone and exits 0, except a merged issue under any command but `--to kickoff`, which falls through to the ordinary `already-done` / `keep-work` entry. `--to kickoff` never asks `run:cut` and claims nothing; `--to halfrun` claims without the `--fullrun` mark. The stage table is `docs/how-to/run-issues.md`.

## `josh ship` in detail

A `preflight` stage runs first: it asks every pull-request precondition at once — `git -y`'s preflight (release classification, branch and title checks) and, for a runtime change, the `## 実機証跡` section `followup` gates on, read from `--body-file` or else the open PR's body — and reports them together, then meets the scoped lint/test pair. A default branch that moved past the branch (fetched first) leaves that pair to the sync stage, which meets it over the merged tree and stops on its red, so the ship runs it once rather than twice (joshuafolkken/kit#8304). A stop those checks would cause therefore lands before the review and the gate rather than after them. The gate stage meets the scoped pair again before `josh gate`, as a round-1 reviewer may have edited the tree since. The checks themselves are unchanged; only where they run moved — except that a scoped pair stale only from a merge with the default branch sharing nothing with the branch is recorded without a run (`run-ship-synced-scope.ts`). A pair its records cannot narrow runs over only the files moved since this ship last met it green on the same base, or where a merge meets the branch; a moved config file or a deleted file runs the whole pair (`run-ship-narrowed.ts`). A pair that read the whole branch names why on its `ship-lap` row (`fallback`), which `lane:breakdown` prints.

`--review` runs review round 1 beside the gate, after any scoped check not yet green. The round-1 reviewer fixes a small, local Medium in place and marks it `fixed `, counted once the scoped pair is green; a High, an unfixed Medium or a refusal stops the ship. After sync and round 1, `round-2` asks `review:round2 --record <N>` and, on `required`, runs the scoped pair, `review:brief --round 2`, a read-only reviewer, attest and record beside the gate. Both stages join before the commit opens the PR; a blocking round 2 follows the existing review-stop path. Sync finishes first because it changes HEAD, which checkout attestation pins.

The `prepared-children` precondition closes the gap where a lane filed its split children with `issue:file --prepare` and shipped its own stage without `run:pause`, leaving them unpublished and owned by no one (joshuafolkken/kit#8474). A child a lane child files records the run Issue as its `origin` in the publication record; the ship asks for every open one, read from the open-Issue listing as well as the task lists of the run Issue and the epics listing it — a child filed before any epic held it is in no such task list (joshuafolkken/kit#9074). When every one has a plan and an epic, they are published through `issue:file --publish`'s own path; one without a plan refuses the ship with the `issue:plan … --planned --no-notify` and `issue:file --publish <E>` commands, and one in no epic refuses it with the `epic "<title>" <N>` command. An unreadable or capped listing fails the ship rather than passing it. A child filed outside a lane has no origin and is left to `backlog:plan --pending-publication` (joshuafolkken/kit#8542). It is asked ahead of the preflight's reuse on every ship, since a child filed after a passed preflight leaves the tree, base, title and body unmoved.

## `josh ship:wait` in detail

The lane session that detached a ship waits instead of ending its turn, so a stop in the gate or review round 1 comes back to the session that already holds the run rather than to a fresh one that re-reads it (joshuafolkken/kit#4711).

Each poll refreshes a heartbeat; the stopped supervisor hands its note to a session whose heartbeat is fresh, and relaunches a fresh session where none takes it within two minutes. A chunk ends `pending` after four and a half minutes, below the five-minute prompt-cache TTL a lane child runs on, so the next wait reads the cached context back instead of writing it whole again (joshuafolkken/kit#5344); the heartbeat outlives it long enough for the next wait.

## `josh run:event` in detail

`setup` is one stage the run itself works through — `starting session`, `planning`, `handing off`, `waiting on judgment`, `judgment session running`, `no child launched`, `opening lane #<N>`, `installing dependencies #<N>`, `dispatching #<N>` — written by the step that enters it, and its `at` is the moment `run:board` counts the stage's elapsed time from; it is a trace, so it never moves the run's position.

## `josh run:board` in detail

The `⛽ usage` section's `≈N` divides the window's rise across the last ten done logs by those logs: the rise is read inside the newest log's last reset, once from its lowest reading to its highest, and divided by the done logs whose last reading lies between the two; the newest logs are read further back until one ended before the ten's oldest reading (the ten themselves where no reading is timed). So concurrent lanes, other sessions and a resumed lane's first launch share the spend rather than each counting it whole.

`--every <minutes>` answers a request for periodic progress off-screen, with no model in between: started in the background, it sends the `--chat` frame as a `📊 Progress` Telegram at once and every `<minutes>` after, sends the ended run's frame once after `run:carry --end` and exits; with no run here it sends nothing and exits. It runs only when a person asks for it — the `run:progress` heartbeat still sends no Telegram — and `JOSH_PROGRESS=0` sends nothing. A failed send is reported on stderr and the next interval sends again.

The first column is what the board shows and where: the run's state (`▶` working, `⏸` idle, `✋` waiting on a person, `■` ended) before `josh-board` — or, on a themed screen, the theme's own name (`josh-wopr`, `josh-trace`), so the name belongs to the theme's world as the rest of its screen does, or a single run's own name — over the kit version the supervisor recorded in its wake record as it started, over the repository's name. The version is the running process's, never the checkout's package.json, so a board still showing the old version after a merge says the supervisor has not handed over to the new code yet. With no supervisor's record to read — before it starts, after it exits, in a single run — the version is `-`.

The header's other three columns are the time circuits (joshuafolkken/kit#8478): the clocks — `🎯` the estimated finish over `🕒` now over `🚀` the run's start, `ET` / `NW` / `T0` in a theme — then the signed times, `-` what is left over `+` how long the run has gone (spans in degree-minute-second style, `1°15′57″`, `3′27″`, `26″` — no leading zero unit; every length on the board is written so — counted from the moment `josh backlogrun` started the session) over the third line's spinner and age, then the machine over the notice slot over what the run is doing now. The clocks carry no color of their own, and draw `HH:MM` while all three fall on one day and `MM-DD HH:MM` all three once any does not, so a finish tomorrow is not read as one already past and the rows stay aligned. Now keeps running after the run ends, which the finish then holds: a stopped clock would read as a hung board. `🕒` rather than `⏰`, which the `🧵 lanes` heading keeps for elapsed time (`T+` in a theme); `T0` pairs with that `T+`. The settled, running and parked counts and the issue count end the `🧵 lanes` heading instead (`✅ 7/47  🔄 5  💤 3  📮 78/4,489`), with no bar and no arrivals `(+N)`: on the first line they pushed its right end off a 130-column pane, and a bar beside a count said the count twice (joshuafolkken/kit#8514). What only the plan knows is `-` until the plan is read. A heading whose tallies would run past the pane's edge leaves them out. The mark stands still in every state: the spinner turns on the third line. The queued and waiting counts, with the priorities among them, are on the `⌛ queued` and `🎀 waiting` headings rather than here: a first-line remainder counted rows differently from the headings and pushed the line's right end off a 130-column pane (joshuafolkken/kit#8511). For the same reason a plan read in flight and a saved plan's age `🕘` end the `⌛ queued` heading rather than the first line (joshuafolkken/kit#8512). `⏳` is a waiting child — its row, a lane's whose child has not launched yet among them — and, followed by a spinner at the end of the `⌛ queued` heading, a plan read in flight. `🎯 HH:MM` is the estimated finish as a local time of day, so it reads without adding a span to the clock (joshuafolkken/kit#7770); it carries no `~` (joshuafolkken/kit#8478). It is drawn from the lane ledger's dispatch-to-merge totals of the last three days, else the whole ledger (`run-board-lane-totals.ts`), not from each phase's usual time summed once, which left out retried ships and the waits between phases. A waiting child takes the median total; a running child takes the median of what the lanes that ran longer than it took beyond its time so far, and one longer than every measured lane falls back to its phase's and the later phases' usual times rather than nothing. With no merged lane measured, no `🎯` is drawn.

The third line is what the run is doing now, after the repository's name, and is there for the whole run — the name alone only while the stream holds no event. Its cells stand under the ones above: a spinner in the signs' column under `-` and `+`, its cell kept however long the time grows — turning on a terminal while a child runs and while the run itself is at a stage, a judgment session after the first launch included, and blank while the run watches, after it ended and in a chat — then how long ago what it says happened, as a span right-aligned in the same eight columns as theirs, then the kind's icon under the machine gauges and the words, in English with no label. The kinds are `🔧` an operation; a child's event under its row's phase icon (`🔍 📝 🔨 👀 🚦 🔀 📦 🔂 ⚓ 📣`, `💥` failed); a stage's own icon (`🚀` starting session, `📝` planning, `🤝` handing off, `🤔` waiting on judgment, `💭` judgment session running, `🚫` no child launched, `🚪` opening lane, `📥` installing dependencies, `📤` dispatching); `🔄` children running; `🔭` watching; and `🔚` ended — the header's own end mark, as `🏁` is a done row's. The legend names `🔧` and `🔚`, the two whose words do not say what they are:

- **At a stage** — the stage's own words then why, timed from when the run reached the stage: `⠸  2′31″  🤔 waiting on judgment — 4 waiting`. The stages are `starting session`, `planning`, `handing off`, `waiting on judgment` (the driver handed its answer to a session — an untriaged child, an epic left to a person), `judgment session running` (the supervisor started that session; the next `handing off` is its end), `no child launched` (a lane's launch returned without a child — no lane was free, or a step after the open failed), `opening lane #<N>`, `installing dependencies #<N>` and `dispatching #<N>`. Before the first launch the run is at whichever is newest; after it, at a lane's stage until that lane's child launches and at a judgment stage until the next `handing off`. The time is counted from the stage's own event and starts again at each new stage, so a stage that is taking long is told from one just entered — the spinner turns on every redraw whether or not the run moved.
- At a stage a session works on — `planning` (the parent session) and `judgment session running` (the judgment session) keep the stage's icon and are followed by that session's newest operation, timed from it, in place of the reason: `⠼  3″  📝 planning · Bash pnpm josh backlog:plan`, `⠼  1″  💭 judgment session running · Read docs/setup/prerequisites.md`. An operation older than the stage is not that session's and is not drawn. Every other stage is written as above.
- Children running, no stage — the newest of the running children's operations and events (`lane-phase`, `ship-stage`), named by its issue: `⠙  4″  🔧 #<N> · Bash pnpm josh test:related`. A child inside a long `josh ship` makes no call while the ship writes on, so where a child's event is the newer, its words are drawn under its phase icon: `⠹  1″  🚦 #<N> · ship gate`. An operation wins a tie.

An operation is the tool's name and what it was pointed at, never the session's own description of the call, so the line stays English: a `Bash` call draws the first line of its command without the variables set ahead of it, cut at 40 characters with `…`; `Edit`, `Write` and `Read` draw the file's path from the checkout down (its name alone outside the checkout); any other tool draws its name alone. Each is read from the last 64 KiB of the session's log — a lane's dispatch log, the parent's transcript, the watcher's log — so a call whose line is longer than that is not found and the line falls back.

The reason after `—` is the children running (`2 running`), else what the plan has left: `pool empty`, `<n> waiting` (blocked or not yet triaged), or `<n> waiting on a person` when `needs-decision` holds all of it; it is left out until the plan is read. `run:board --chat` writes the same three lines. All three are written the same while the run works and while it waits: a wait is read off the `⏸` or `✋` mark, the third line's age that counts on from the run's last event and its `watching` — and it ends the idle window (8 hours, or `--idle`) after the run last launched or collected a lane. A run whose owner and supervisor are both gone (a stranded run) is drawn `■`, not `⏸`. An ended run draws when it ended at `🎯`, nothing left, its elapsed time stopped and `—` in place of the spinner — a colon is a time of day, never a length. Below: touched children — led by its phase's icon (from the `child-launch`, `plan`, `lane-phase` and `ship-stage` events), then the elapsed span and CPU/memory; a running child ends on the phase's icon and its time in that phase (`🔨 12′17″`), as a span right-aligned to the widest so every icon stands in one column (yellow past 2×, red past 3× its ledger median, floor 2 min), then two spaces and the icon and span age of its newest activity, right-aligned the same way (yellow past 15, red past 30 min) and left out where it is the event that entered the phase — in `followup`, its newest `pr-checks` instead: `PR <n>  ✓ <n>  ⏳ <n>  ✗ <n>`, zero counts dropped, `✗` red — a settled one on `🔚` and its end — the children not yet started in the `backlog:plan --waves` order under one `── ⌛ queued ──` rule (epic children as a tree under the epic's title, each row led by what it waits on and an 11-column condition column, so every number stands in one column — [#4288](https://github.com/joshuafolkken/kit/issues/4288)), `needs-decision` and unreached children, and the newest filings, parks and notes. A legend at the foot, drawn at full brightness, names, on one line, only the symbols the frame draws with no word beside them — the phases on the rows, the third line and the rows' ends, the settled states, the kinds, `🔗`, the check marks drawn and the notes' icons — and is left out where it would name nothing. An icon drawn beside its own word is not named: `⌛`, `🙋` and `✅` under their rules, and `📌` on its rule ([#4173](https://github.com/joshuafolkken/kit/issues/4173)); a waiting row's own icon, `📅` among them, is named. A lane whose lane state record says `paused` (`lane:pause`) is drawn `🧊 paused`, its time frozen when the record last changed, whatever processes the lane still runs; the board no longer reads it off `ps` states (joshuafolkken/kit#4269). Where lane rows are drawn, every rule runs on to at least their title column, and the waiting, queued, done and findings rules carry their count whether open or folded (`── 📌 findings 8 ──`) ([#5520](https://github.com/joshuafolkken/kit/issues/5520)).

A row with a standing blocker leads with `🔗` unless it is untriaged (`❓`), and the reasons are read in the order above, so a row leads with the first that holds. A row whose lane is being opened leads with that lane's own stage instead, with how long the lane has stood there as a span in its condition column — `🚪 5″`, `📥 42″`, `📤 1′03″` — read from the newest `setup` event naming the issue, so lanes opened side by side each show their own stage; it is gone once the child launches, once the driver writes `no child launched` for a launch that left none — a refusal it waits out is followed by no hand-off — or once the run hands off or back, and a stopped run draws none. Where the pane is too narrow for a row with a reason, the title is cut further, down to no column, so the reason stays on the row's one line. A lane row never wraps: its title is cut to nothing first, with no blank left for it, then its tail gives up the drift, the finish and the checks' counts in that order, `PR <n>` kept; a row that still runs past the pane is cut at its end ([#8990](https://github.com/joshuafolkken/kit/issues/8990)). `run:board --chat` draws the same rows.

`🧵 n/limit` counts every lane holding a place under the limit (`backlog-occupied.ts`), an earlier run's lane whose child still lives among them. Whose lane it is and what it is doing are read from each open lane's lane state record (`run-board-lane-state.ts`), not guessed from the run's span, the `.env` mtime or `ps` states (joshuafolkken/kit#4269): a lane is the run's when the run that launched it started when this run did. The lanes section draws an earlier run's lane after the run's own, so its rows holding a place number n; the row is not the run's child, so it stays out of ✅ n/m, the 🎯 estimate and 🔄, and an earlier run's lane with no child working in it draws none (joshuafolkken/kit#4200). The row draws what its lane is doing as a running row does — elapsed time, CPU/MEM/CMPRS and newest activity — led by its phase's icon as a running row of the run's is, and marked `🧳` after its title, before its newest activity (joshuafolkken/kit#7098); a paused record draws 🧊. Each lane's status is the stream's events from the record's newest launch on, folded over the record's running child, so its time counts from that launch across a cut and a resume, and a stage line whose launch rolled off the stream still carries the run's child on (joshuafolkken/kit#3552, #4260). What the span says of an earlier run's lane is never the run's, and a cut or resume makes no status of a child the stream holds nothing earlier of. A lane with no record is drawn `❔`, counted in use and never guessed at (joshuafolkken/kit#4370). A single run's lane is drawn under `🏠 runs` alone, with a record or without: it is not counted, but its port seat is (joshuafolkken/kit#9242).

Right above the legend, the terminal board (the live redraw and `--once`) names the people who helped review kit, on one line in the rows' own color, wrapped between names where the pane is too narrow, led by one 🙏 on its first line. When the pane is too short, the parts below the header give way in this order — the footer, the legend, each open section's rows down to its last three, a section at a time from the lowest on screen (each in the order below; the findings' notes from the oldest; never the `lanes` rows, which give way only in their own place below), the 💺 empty lane seats from the last (an open section's rows are kept over them), the folded `▸` headings holding no row (`▸ queued 0`), then those holding rows, each from the lowest (the `lanes` one stays; their rows are counted on the plan's `more` line), the headings of the open sections drawn with no row (an empty `queued 0`; a `lanes` one left with only empty seats goes too, but only where its rule carries no tallies, which the board always draws) from the lowest, each open section's rows down to its last one, again a section at a time from the lowest (never the `lanes` rows), then the rest in this order: the finished and 🔗 waiting rows under the notes, the processes' details and with them the 🤖 agents' lines (each session then ending on `×N`), then the processes section whole, the queued rows, the notes from the oldest, the 🙋 decision rows (and a 🙋 one under `🏠 runs`), the 📈 throughput, the ⛽ usage gauges, the rest of the plan's rows, the 🤖 agents section whole, then — after every other row on the board, each section's last one and its heading included — the working rows under `lanes` and `🏠 runs` (running, paused, and a 🙋 one under `lanes`), in that same order among themselves, then the headings still left (one with a tail, a folded `▸ lanes` one) — every one but the lanes' with the plan's `more` line, then the `lanes` and `🏠 runs` ones — and, last of all, these names (wrapped lines and all) — each stage stopping once the frame fits; only a pane too short for the header and the names drops them. Where no name is drawn, those headings and the `more` line stay. On a live board, `t u l g h p f q w d` fold and unfold throughput, usage, lanes, agents, decision, processes, findings, queued, waiting and done to their one `▸` heading, and `a` folds them all, or unfolds them once all are folded; adjacent folded headings stack with no blank line between them. A name with a `url` is an OSC 8 link to it. The roster is a Google spreadsheet published as CSV, whose URL is a constant in `scripts/run/board/run-board-thanks-read.ts`, so it changes apart from any kit release. It is read beside the board, never holding up a redraw, and its answer is kept in the project's record and reused for five minutes. A CSV whose header is not exactly `name,url` is not used; a row with an empty `name` or a `url` that is not `https://` is skipped, and a name loses its control characters and is cut to 40 columns. A read that fails or times out keeps the last answer and, with none, draws no line — nothing about the failure is shown. `--chat` and `--every` never read or draw it, and a frame with no run draws none.

Output / exit codes: the stream, the lanes and the end of each session's log re-read at most every five seconds; the plan from GitHub at most every two minutes, keeping the previous one on a failed read — an open listing that came back empty counts as failed. A touched child the open listing no longer holds is read from GitHub once — its title, when it closed, whether a merged pull request closed it and whether it was closed as not planned — and drawn `✅` (merged), `🚫` (not planned) or `🏁` with its time; until that read answers it closed, it is drawn as it was, since a listing that came back short proves nothing. A running child is asked the same way while the plan read fails — the kept plan may still list a child that merged, as when the run's last child was the repository's last open issue — and a running child whose closed read predates its launch is asked again. A child the board draws `🛑` (its lane idle, or its listing without `in-progress`) is read the same way while the listing still holds it, so a child that merged itself is drawn `✅` without waiting for the next listing; it stays `🛑` until that read answers, and one still open is asked again no sooner than the plan. A child the last ask did not hold is asked without waiting. A parked child is settled by that read alone: closed, it leaves `💤` for `✅` or `🚫` (or `🏁`); still open, it stays `💤` whatever its labels say. A parked or decision child (`💤`, `🙋`) is asked whatever the listing says, and still after the run ended, since a person closing it is what the board waits to draw; a listing that still holds it reopens it only when that listing was read after the close — an ended run's held plan proves nothing (joshuafolkken/kit#6535). `in-progress` is read through `issue-run-hold.ts`, the reader `lane:list` and `run:add` share: the label with a park label is a parked child, not a held one. A `💤` row ends with its newest park's reason, and a `🚫` row with the reason given to `lane:withdraw`, if one was given. Both go where a `⏳` row puts why it waits. A `✅` row ends with its lane's net minutes `M′` (`?′` where none were noted), the numbers of the Issues its child filed `--found-during` itself, then what its overrun investigation came to — `⏭` and why it was skipped, `🔍` where it filed, `🔍 ↪N` for each open Issue it folded causes into, `🔍 ∅` and why it did not, `🔍 ∅ ↻N` for a recurrence (the number alone the link), `🔍 💥` where it failed or its session is gone, or a spinner while it runs (its start note on the stream, its end note not, its session there by the recorded pid and start time; `🔍` where no spinner turns or the start time was never read) — then the lane's longest stage and its minutes, kept from the start note, and `·` before the numbers the investigation filed, each a link with no `#`, the groups two spaces apart (`47′  4847  🔍 implement 31′ · 4856`); while `JOSH_LANE_INVESTIGATION` is off, it ends on all the numbers alone, whatever its note (joshuafolkken/kit#5194). The two are told apart by the `JOSH_LANE_OVERRUN` mark the investigation's launch sets beside the lane's child mark, which `issue:file` records on its `filed` event; an event written before the mark is the child's. A `✅` or `🏁` row too wide for the pane keeps its title's width, so its time stays in the column every row draws it in, and its end is cut on `…`; only where the pane leaves that end fewer than 8 columns does the title give up the columns instead. A `🏁` row ends with all the numbers alone. The notes and filings are read past an ended run's end, since its last investigation outlives it. A park whose reason its row shows is not repeated among the newest parks, unless it is a `needs-decision` park. After `run:carry --end` the board keeps the ended run — `■`, its duration as `⏰` and when it ended in the header, only that run's events — until the next run begins. An ended run asks GitHub about its unread closed children once after it ended, then asks only about its parked and decision children until the next run. No run here, running or ended, prints `no run` and reads no plan. Exits 0; an unknown argument, or an `--every` that is not a positive number of minutes, exits 1; Ctrl+C exits 130 and SIGTERM 143.

Each read recomputes only what changed (#4263):

- An app name is worked out once per command line.
- The ledger and each lane's git config are parsed again only when the file's stamp (inode, mtime, ctime, size) changes.
- The main work tree is resolved once per working directory, and again after a failed resolve.
- Each process's start time comes from the board's one `ps` snapshot, never a `ps` call per process.

The live board gathers in a `worker_threads` worker (`run-board-gather-worker.ts`, #4267): the stream, lane and session-log reads, the `ps` usage sample and the machine sample run there, and each redraw takes the worker's newest answer, so a `git` or `ps` call never freezes the spinner. A local read that is unchanged since the last answer is not posted again, and a stream read again with the same events is posted without them, so the board keeps its own `events` array. The plan, the closed children and the thanks roster are still read on the board's own thread, since they wait on the network rather than block. A round whose reads throw is posted as failed and the worker reads again next round (#4387); a worker that fails or exits is started again on the next redraw. Either draws `❗ read HH:MM <reason>` in the header, the error's first line cut to 40 columns, until a read answers; with no run read yet, it takes the place of `no run`, since a failed read cannot tell whether a run is there. `--once`, `--chat` and `--every` draw one frame, so they gather on their own thread with the same code (`run-board-gather.ts`).

What stays on the board's thread — the layout, the frame and its fit — is held to a frame budget by `run-board-frame-budget.test.ts`: each of three redraws over eight lanes, a thousand processes and six thousand events, right after the worker read the same stream again, must read fewer events than one fold of the stream. The budget counts the events a redraw reads — the calls to `run_event_scope.issue_named`, which every fold makes once per event — not its time (#5161): a 40ms wall-clock budget failed unrelated pull requests on a loaded CI runner, and on a fast machine passed a redraw that folded the stream again. The folds over the whole stream (the activity and the statuses) are kept for the `events` array the board holds, so a redraw does not fold the stream again until the stream changes: a redraw that keeps them reads one event, and one that folds again reads 18,294 events, about three folds of the six thousand. The second test pins that each redraw draws the array the first frame folded; the third hands the stream over afresh on every read and shows the count catches that miss.

### Sound cues

The live redraw sounds a cue as the run moves (joshuafolkken/kit#7949, `run-board-sound-transition.ts`). Each frame is read against the one before, and only what is new sounds. The rules:

- The loudest one alone: `alert` wins over `human`, and `human` wins over the information cues `launch`, `lane-end` and `drain`. Within one tier the first named wins (`run-board-sound-cues.ts`).
- The opening frame is the base: the first frame sounds nothing, whatever it shows, even a run that is stopped or waiting on a person. A frame drawn before the plan's layout is read counts as the first frame too.
- Live only: `--once`, `--chat` and `--every` never sound.
- One replay after 10 minutes: a `human` or `alert` cue still standing 10 minutes after it sounded replays once. Where several stand, only the loudest replays. A cue sounded afresh, or a different cue starting to stand, starts the count again. An information cue never replays, and a frame's own cue takes precedence over a replay (`run-board-sound-repeat.ts`).
- Picked before the header is drawn, sound on or off: each cue carries what sounded it — the lane's issue and its word, or the run's condition — and the frame that picks it ends the header's second line on it, so a muted board still shows what it would have sounded (joshuafolkken/kit#8107, `run-board-header-notice.ts`).

The scenes, in the order the module's tests list them (`run-board-sound-transition.test.ts` checks this table against them):

| Scene                                      | Cue        |
| ------------------------------------------ | ---------- |
| a launch                                   | `launch`   |
| a restart from waiting                     | `launch`   |
| a merge                                    | `lane-end` |
| a done lane                                | `lane-end` |
| a drain                                    | `drain`    |
| a human review beside a running lane       | `human`    |
| a park                                     | `human`    |
| a stopped lane                             | `alert`    |
| a failed ship                              | `alert`    |
| a usage-limit hold                         | `alert`    |
| an outage                                  | `alert`    |
| the run stopping                           | `alert`    |
| the run left waiting on a person           | `alert`    |
| an outage opening under a usage-limit hold | `alert`    |
| a red CI                                   | —          |
| a withdrawal                               | —          |
| a pause                                    | —          |
| a phase moving on                          | —          |
| an unchanged frame                         | —          |

What each cue sounds like:

- Rising sine notes mean a start or a success: `launch` is two notes, `lane-end` three and `drain` four.
- `human` is two triangle-wave A5 tones.
- `alert` is a falling square-wave figure, played three times.

`s` turns the sound on or off — the cues and the typing trill below. The default is on, and turning it on plays `launch` once; turning it off also stops a trill that is sounding. The setting is saved as `sound` in `~/.claude/josh/board.json` (under `$CLAUDE_CONFIG_DIR` if set). A missing or non-boolean value reads as on.

Each cue is synthesized to a WAV once and cached in `~/.claude/josh/sounds`. A detached player plays it:

| OS      | Player                                       |
| ------- | -------------------------------------------- |
| macOS   | `afplay`                                     |
| Linux   | `paplay`, else `pw-play`, else `aplay`       |
| Windows | `powershell` with `System.Media.SoundPlayer` |

The board writes the terminal BEL instead in three cases: the platform has no row in this table, every player for it fails, or the WAV cannot be written (`run-board-sound-player.ts`).

#### The typing trill

A live board in a theme sounds a teletype trill while it types: the opening `SHALL WE PLAY A GAME?` and each row that appears (joshuafolkken/kit#8250, `run-board-sound-typing.ts`). It works apart from the cues:

- The sound: two sine notes, B♭5 then D6, 25 ms each. One pair is 50 ms, the same as one letter (the theme row's `intro.letter_ms` in `run-board-theme-defs.ts`). The WAV holds 160 pairs (about 8 seconds). The file is named before it is rendered, by a digest of the notes, the sample rate and the sources that render the board's sounds (`run-board-sound-name.ts`, `run-board-sound-sources.ts`); a file already there skips synthesis across board restarts. A packaged board hashes the same sources, shipped beside its bundle, so a bundle that changes elsewhere keeps its sounds.
- One player: the trill has one on/off state. While any line types it is on; once every line is typed through it is off. Rows that type at the same time do not start a second player. macOS uses AVAudioPlayer through JXA; Windows uses SoundPlayer.PlayLooping; Linux streams repeated raw PCM to paplay, pw-play or aplay with pipe backpressure. The player never restarts at clip boundaries. Single-shot cues keep their OS players.
- Apart from the cues: no tier, transition or repeat rule reaches it. A cue on the same frame sounds over the trill and does not stop it.
- Stops: the letters typed through or skipped by a key, every row typed through, `s` turning the sound off, and the board closing (quit, Ctrl-C) — the player is killed, so no process stays behind.
- Silent where it cannot play: a trill whose player fails rings no BEL, which stays the cues' single notice.
- Live in a theme only: `--once`, `--chat`, `--every` and a board with no theme never sound it.

## The strand report in detail

The `Stop` hook reports whether the run has been left stranded: the session that owned the budget has died — at a cut it handed off, or with no hand-off at all — no successor holds it, and no `run:wake` supervisor is watching. Three facts are read and never weighed — the driver the carry record names, the owner's liveness, and the supervisor's — so a strand is detected without any judgement. It runs at each loop boundary beside the stall report; a strand emits one marker on the run's event stream and sends one 🚨 Telegram naming the recovery. It reports, it never stops: a false positive costs one notification, never a halted run or a torn-down lane.

## `josh lane:open` / `josh lane:close` / `josh lane:list` / `josh lane:prune` in detail

The launch count and its binding constraint come from `lane_capacity.lane_answer`. Execution occupancy and port ownership remain independent: paused or idle lanes may retain seats. When seats alone exhaust room, the board shows `seats 9/9` and replaces an idle handoff stage with a seat wait; `lane:limit` also names the seat holders. A tie keeps the execution-limit display.

Open and close a lane: one linked git work tree with its own branch and its own port seat. `lane:open` cuts from `refs/remotes/origin/<default>` (falling back to the local branch), attaches to an existing `<N>-lane` branch, installs dependencies (`pnpm install --frozen-lockfile`), and warms the gate caches from the main checkout. It also copies the pre-built hook bundles (`dist/hooks/`) from the main checkout so the lane's Claude Code hooks launch off `node dist/hooks/<name>.js` rather than the slower `pnpm josh …` fallback — those bundles are git-ignored, so a lane's work tree never carries them otherwise. A consumer repository needs no such copy: its hook commands already point at `node_modules/@joshuafolkken/kit/dist/hooks/`, which the install materializes; only kit's own lanes use work-tree-relative paths. When the main checkout has no bundles (a clone that never ran `pnpm build`), the lane opens without them and the first hook's ready gate builds them; a copy that fails never fails the open — best-effort, exactly like the gate-cache warming. A copied bundle stays in use only while its recorded content digest matches the lane's source; once the lane edits a hook's inputs, the ready gate rebuilds it (see [`josh pretool:guard`](../josh-commands-automation.md#josh-pretoolguard)).

- `lane:close --all` — close every lane; `lane:prune` — close lanes left registered without a work tree and lanes that are spent (no child working in it, its Issue closed, not a lane the running `backlogrun` launched and has not collected with `run:merge`, a clean tree, no commit that is on no remote), then remove unregistered lanes-root leftovers git can fully restore (the rest are kept with a reason). Every other lane is kept and named on standard error with why — a condition that could not be read keeps the lane too — beside the `pnpm josh lane:close <N>` that discards it.

**The `in-progress` / lane difference:** `epic:next` counts lane occupancy from the `in-progress` label list, while the lanes are the work trees actually open — and the two can disagree. `lane:list` names the difference on stderr, in both directions: an issue that carries `in-progress` but has no open lane (a stale label that silently shrinks the free-lane count), and a lane whose open issue carries no `in-progress` label (which lets another session claim the same issue). A lane whose issue is closed cannot be claimed, so it is named a `leftover` instead — cleanup left after the merge, discarded with `lane:prune` or `lane:close <N>` (joshuafolkken/kit#9035); the state is read only for unlabelled lanes, and an unreadable one keeps the claim warning. The per-issue judgement is three-valued — `live`, `stopped`, or `unknown` when the lane listing could not be read — and `unknown` is never collapsed to `stopped`. It reads the two sets the way `epic:next` and `lane:list` already read them, and it never changes a label — clearing `in-progress` from a live run is a person's to do, since removing it is exactly what opens a second pull request.

## `josh lane:dispatch` in detail

**Before it launches, it applies the `in-progress` label to `#<N>`** (creating the label if missing), so the lane counts as busy from the dispatch rather than only once the child's own `fullrun` reaches its apply ("`josh lane:dispatch` applies `in-progress` before it launches" above). If the label cannot be applied it launches nothing and refuses; if the launch then fails it removes the label again, leaving no `in-progress` on an idle issue.

## `josh lane:sample` / `josh lane:stats` in detail

Measure a lane limit: a per-repository ledger holds merges, gates, each lane's dispatch, ship stages and ship stops, and the machine load `backlog:drive` samples while it runs (`lane:sample [--every <seconds>]` takes a reading outside a run); `lane:stats --period <days> [--limit <n> | --sinks [<minutes>]]` prints a period as one table row, under it the median and maximum of each stage of a lane, and under those how long a stopped `josh ship` waited to resume, per stop reason. Procedure and columns: [lane-limit-measurement.md](./lane-limit-measurement.md).

The `implement read by call` table (`lane-implement-read-calls.ts`) splits the `read` tool time by call kind, the ten largest totals first:

- a josh run: `josh <subcommand>`, several joined by `+`
- another Bash command: its leading word past a `cd`
- a subagent: `Agent:<type>`; any other call: its tool name

The gap table (`lane-gap-stats.ts`) times each wait on the lane machinery rather than on work. Its `start → first lane` row runs from a `backlogrun` session's `starting session` to its first `opening lane`, read off the run-event stream (`run_event_setup.first_lane_spans`); `run:board` draws the newest session's span as `🛫` ending the processes rule, once that first opening began.

Under its `yield → redispatch` row, four rows split each yield by where its wait went (`lane-yield-split.ts`, joshuafolkken/kit#5984):

- `yield: holder running` — until the lane of the issue the yield note names as the holder ended: its `merge` line, or an event `backlog:drive` reads as a finished lane (`merge`, `park`, `human-review`, `split`, `withdraw`); a redispatch before any of them ends it there.
- `yield: offer wait` — from that end until the driver opened a lane for the yielded issue (`opening lane #N`), any `offer:watch:*` hold included.
- `yield: launch` — from that opening until the issue's `dispatch` line.
- `yield: holder unknown` — a note naming no holder, counted whole, so its count and the holder count add up to the yield row's.

A part nothing ended is counted as not ended, and the parts after it are absent.

The `catch rate` table (`lane-catch-rate-stats.ts`, joshuafolkken/kit#7875) has one row per round 2 `required` code, gate check and ship preflight kind:

- runs, catches (non-empty `findings`, a failed check, an unmet kind) and rate %
- minutes: gate checks only; round 2 and the preflight record no time
- reused and unmoved checks are left out of the runs
- a round 2 with no recorded `findings` counts under `no outcome`, outside the rate

`candidates:` lists the rows at or below a 5% rate over at least 20 runs. It only lists: each candidate is retired, sampled or moved to a lighter path in its own Issue.

## `josh lane:net` in detail

Each wait runs from the park, outage or usage-limit stop to the issue's next ship stage, re-dispatch or next of the two — the wait `josh lane:stats` derives for a stop — and a wait nothing ended stops at the merge. A ship stop's wait stays in: the relaunched child spends it on the fix. The minutes are the whole number an Issue's `- 原因のレーン: <分> 分（#<N>）` line declares (`prompts/collaboration-workflow/issue-template.md`). A usage-limit stop is read off its `usage-limit` event on the run's stream (joshuafolkken/kit#4745), as an outage is. The host's sleep is taken out of every lane it falls in, whatever the issue (joshuafolkken/kit#5032): `backlog:drive`'s load sampler records a `sleep` event when the gap between its once-a-minute ticks exceeds three intervals, spanning from the tick that was due to the late one (`lane-sleep.ts`). A network outage is taken out the same way (joshuafolkken/kit#7867): each tick probes reachability and records `offline` while it fails and `online` when it answers again, and an outage ends at its recovery or one tick past its last `offline`, so a drive that stopped mid-outage never stretches it over later lanes (`lane-offline.ts`, `lane-offline-spans.ts`); the sleeps and outages are joined as host stops (`lane-host-gaps.ts`). A yield — `lane:plan` gave the seat back — waits from the child's yield note until the issue's next dispatch, no seat held, and is taken out too (joshuafolkken/kit#5216); the note, not the withdrawal `run:merge` closes the lane with, starts it, since that withdrawal can be missing (joshuafolkken/kit#5755); `josh lane:stats` times it as its `yield → redispatch` gap. Overlapping waits — a park the host slept through, or an outage and a park — are joined and taken out once. The ship's followup — each `followup start` ship stage to the issue's next ship stage or the merge — is the driver's CI and merge wait, no seat held, and is joined with the waits and taken out too (joshuafolkken/kit#6541); `lane:breakdown` shows it as the `driver followup` line, apart from the waits.

## `josh cost` in detail

Answer whether the next turn exceeds a threshold from active-provider usage. `--cut` selects the break-even context a cut pays back at, derived by `context-cut-payback.ts` at the newest record's model (joshuafolkken/kit#5341); `--over <tokens>` sets an explicit one; any other flag is a usage error (exit 1). `josh time` carries the hand-off aggregates. History: [josh-commands-rationale.md](./josh-commands-rationale.md) — "`josh cost` and `josh time` lost their report scopes" above.

## `josh read:set` in detail

- **Every row and the total carry a per-run dollar figure**, and the report states the run size it assumes (`$ = cost per run, assuming a 118-request run`). A token read at the entry rides every later request as cached context, so its cost is the per-token cache-read rate times the request count — which is why a document worth a few thousand tokens costs real dollars per run. The rate is `cost-pricing.ts`'s, read rather than copied, so there is no second price list; the run size is one constant (a measured mean run).
- `lane-child` is a synthetic entry, not a table keyword: `pnpm josh read:set lane-child` prints the trimmed set a dispatched lane child (`JOSH_LANE_CHILD`) reads — it drops the point-of-use documents the parent owns (child dispatch, lane opening, the progress watcher and the hand-off) and skips the `SKILL.md` sections it never acts on (§0, §3), so its `total read` falls well below a normal `fullrun`'s.

## `josh doc:read` in detail

- **Under the Bash output cap it prints the document; over it, it prints one line and no content.** A `cat` of a document larger than `BASH_MAX_OUTPUT_LENGTH` hands back a middle-truncated preview and the file is then read a second time; an over-cap document never passes through the shell, so no truncated preview is produced. The directive names both byte figures and the path, so the `Read` tool reads it once.

## `josh read:files` in detail

- **The mid-implementation counterpart of `run:prep`.** `run:prep` folds a run's pre-edit reads at a pre-determined point; this folds the reads of the files Step 0 enumerated as edit targets, routed at the Step 0 seam by `report-format.md` beside the `josh lines` step. The interleaved read-then-edit sequence the batching guard could not reach in a lane child (`turn-batching.md` → "実装中の独立編集に効く合成コマンド") collapses: the reads go out in one turn, and the edits no longer wait on an interleaved read.

## `josh time` in detail

**Output:** the run-tree report `josh time --run` builds — a header (session count, active wall clock, total dollars, run and merge counts, and counts of transcripts outside this run and unreadable ones), a by-role breakdown (cost and wall clock with their shares, session and request counts, preamble tokens), and a per-session list. When the run this checkout carries is unfinished, a run-state block (read from `run:carry` / `run:wake`) leads the report so a cut, handed-off or stalled run is surfaced at the front rather than buried. An unmeasured figure prints `not measured` rather than a zero. Under `--session` only (the split parses every transcript a second time, which the whole-store run tree does not pay), a closing `By role and wait` block splits each role's own wall clock into model, tool and human time by the `time-spans.ts` partition (a span is named by the event that closes it), with a delegated unit labelled by the agent type in its `meta.json` (`subagent:producer`); roles overlap, so the rows are not added together. A user line that is not a tool result counts as human time, so a background task's notification and a message the main line sends a subagent land there too.

`--session <id>` reports one session and every unit it delegated, at any depth, instead of the run tree — a no-filing session and its producers: `pnpm josh time --session <id>`. It leads with `session tree: <id>` in place of the run-state block and prints `runs in store: not measured`.

`--split-at <ISO time>` adds a before → after block: each session goes to the side its first request falls on, and every role prints its wall-clock share, cost share and requests per session on both sides — `pnpm josh time --split-at 2026-10-16T21:33:19Z` reads a merge's effect on the run that spans it. An unparseable time is a usage error (exit 1).

## `josh eval` in detail

Each scenario replays a situation against a real Claude session in a throwaway sandbox carrying the documents and skills kit distributes, then judges it on the tool calls the run made — never on what it said. The `n/m` line is a number you can compare before and after a document change. Needs the `claude` CLI on `PATH`; it is deliberately not part of CI. See [docs/maintainers/eval.md](./eval.md) for the scenario format.
