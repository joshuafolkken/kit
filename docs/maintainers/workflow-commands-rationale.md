# Workflow commands — rationale

Rationale behind `.claude/skills/workflow-commands/SKILL.md` and the procedure files beside it, one section per procedure; the Issue history of each rule is on its Issue.

## `fullrun` step lists

Rationale behind `.claude/skills/workflow-commands/fullrun-steps.md`.

### Why a lane child skips `josh ms`

`pnpm josh ms` refuses in a lane, as a raw `git switch main` does: the primary checkout holds the
default branch, so the switch fails with `already used by worktree`. Nothing is lost by skipping it —
the lane was branched from a fresh default before it opened, and the latest default is brought in
before the gate by `pnpm josh ship`'s sync.

## Review-to-merge chain rule

Rationale behind `.claude/skills/workflow-commands/chain-rule.md`.

### Why the orchestration facts hold

- **Gate beside the review.** The gate and the review read the same tree and neither writes to it, so
  running them serially is pure waiting.
- **origin/main merged before the gate.** The gate then verifies the tree that will actually merge
  rather than one that never existed. A stash reapplied over the merge leaves `UU` in the index, which
  is why the procedure never stashes around it.
- **Round-2 fix pushed before its gate.** The commit and pre-push hooks and CI's `Checks` job mean
  pushing first is not pushing unverified code, and the gate then runs inside the CI wait.
- **Review in a subagent.** A mid-run `Skill` load rewrites the whole cached prompt prefix, which is
  what makes a main-line review load expensive.

## Pre-gate cut

Rationale behind `.claude/skills/workflow-commands/pre-gate-cut.md`.

### Why the cut exists

A lane child's accumulated implementation thinking rides on every later API call in the same session —
measured at **176K of 204K output tokens** on joshuafolkken/kit#1837. The pre-gate boundary is the same
one joshuafolkken/kit#1837 puts the `origin/main` merge at: everything before it produced the thinking to
be dropped, everything after it is verification that needs only the tree.

The rule is reached only **during** a lane child's run, after the workflow skill has been read, so it is
not an entry read — which is why `fullrun.md`, `chain-rule.md` and `backlogrun.md` name it with a plain
mention and route to it rather than loading it at entry. The gate guard's context read is lazy, after
the command and lane checks, so an ordinary run pays nothing for it.

A dispatched child is told apart from a person's interactive `fullrun` by a mark the dispatch sets
rather than by the model reading the shape of its own prompt (joshuafolkken/kit#1904): a person's run
must never relaunch itself, and a judgement from prompt shape is not mechanical. A mark a run could set
for itself would be no mark at all, which is why the run never writes it.

**The implementation-phase cut** (joshuafolkken/kit#1933) exists because the pre-gate cut does nothing
about thinking accumulated _during_ implementation. A lane child re-reads its whole conversation on every
request, so a long implementation is billed like a long `backlogrun` parent, which on 2026-09-13 measured
**208k–386k** median context per request.

### Why the rules are guards, not prose

**The pre-gate cut.** Carried as prose, the step fired exactly never: joshuafolkken/kit#1850 measured
six lane children, and four issued the _entry_ check `pnpm josh run:cut --resume <N>`, were answered
`fresh`, and went to the gate; not one issued the cut — the cut was taken **0 times**. A step a run is free to skip is the step skipped
under time pressure, hence the `pre-gate-cut` row's refusal of the gate (joshuafolkken/kit#1864). The asking
spellings (`--resume`, `--end`, `--json`) are not counted as the cut because they ask about one rather
than take it — counting them would have credited four of the six measured children. The refusal fires
once per run because five of the six verdicts leave the process holding the run, each needing the
reissued gate call to pass; a repeating refusal would wedge exactly the runs that obeyed.

joshuafolkken/kit#2177 then fixed the order in the chain (`chain-rule.md` step 1) so the default path
takes the cut before anything reads the tree, removing the wasted round trip joshuafolkken/kit#2160
measured — an uncut gate refused, its batched `review:brief` cancelled, then cut and resume. The refusal
became insurance rather than the primary trigger.

**The implementation-phase cut.** joshuafolkken/kit#1933 reasoned it _could not_ be a guard, because the
per-request cost was read asynchronously; but `cost_cli.session_verdict` is synchronous and is the exact
statistic `pnpm josh cost --cut` prints (priced over the cut's own horizon since joshuafolkken/kit#8817). joshuafolkken/kit#2310 measured the child-side check across five
lanes: the verdict was read once each at session entry, before the context grew, so the cut fired
**0 times** while 33.9% of their requests ran past 200,000 tokens. A `PreToolUse` refusal lands _before_ the edit,
so the tree is at the state the previous edit left.

joshuafolkken/kit#2385 replaced its once-per-run firing: once per run silenced the row after its first
refusal, so a `busy` / `failed` / `unready` verdict, or an edit reissued unchanged, left the context to
grow unwatched — joshuafolkken/kit#2382 ran to 282,747 tokens with the cut never taken. The reissue
window keeps a `busy` / `failed` cut from wedging the run, and the verdict cache exists because the
whole-transcript price became a candidate on every edit.

**The lane-child park.** A headless child's only route to ask a person anything is to park the Issue.
Measured twice on 2026-09-14: #2012's child had its `AskUserQuestion` refused and #2011 wrote a Tier B
decision, both only to their final message, so the parent found an OPEN Issue with `in-progress` and no
question. The child is the only process that knows the question, so it records the park itself. The park
state is a GitHub label and a `PreToolUse` guard makes no network call, so the delivery is a checklist —
one wasted reissue on the compliant path is safe.

**The interactive ask.** The stop-notify guard fired one tool call too late (joshuafolkken/kit#2201): the
harness refuses an interactive ask in a headless session by **ending the turn**, so the notify guard
never fires and the question dies in the exit record's `permission_denials`. Measured on 2026-09-20
inside `backlogrun #2163 --only`: #2178's child hit a Tier B branch, called `AskUserQuestion`, was
refused, and left an OPEN Issue with `in-progress` and no question. A lane child is now launched
without `AskUserQuestion` (`scripts/agent/claude-agent-argv.ts` → `LAUNCHED_TOOLS`), and `run:ending`
lifts a refused ask into the park basis; the hook refusal that once denied the ask was deleted after
0 fires in 14 days (joshuafolkken/kit#9581).

### Which suites pin each guard

`scripts/rules/pre-gate-cut.test.ts` pins the pre-gate cut's gate refusal,
`scripts/rules/implementation-cut.test.ts` pins the implementation-phase cut's edit refusal, and
`scripts/rules/lane-park.test.ts` pins the lane-child park's notify refusal.

### Why the threshold is a break-even

**One statistic, redefined.** joshuafolkken/kit#2295 changed `cost_verdict.per_request_cost` to average
the most recent 10 requests rather than the whole session. It superseded joshuafolkken/kit#2282, which
kept the whole-session average and rejected this option on the batch it measured — short-lived lane
children with no parent session, for which the two averages nearly coincide. The 2026-09-21 parent
`567f8eac` (186 requests, 7 hours) first crossed 200k at request 65, but its whole-session average did
not until request 150 — **85 requests (~4 hours) later**, ~$7.88 supervising an oversized parent past the
point a cut was due. The recent window removes that lag. It is not a forbidden second measurement:
joshuafolkken/kit#1933 forbids the child pricing its cut on a statistic the parent does not share, and
#2295 keeps one statistic both read. Built for a pathological regime a typical lane never enters, the
threshold sits below that regime's 208k floor, so a runaway implementation still trips it.

**Then the newest request.** joshuafolkken/kit#3224 found the ten-request average still trailing: wake
session `03367124` on 2026-10-05 crossed 135k at request 65 and its average at request 70. A session's
billed input only grows between compactions — units write transcripts of their own — so the average
smoothed no outlier and only lagged. The statistic is now the newest request's billed input, the
current context the break-even below is defined on. The rest of that session's climb to 167k came
after its hand-off, from a person continuing to talk to the handed-off session — not a guard defect.

**The value is derived.** joshuafolkken/kit#2374 set 150,000; joshuafolkken/kit#2406 replaced the
hand-picked number with the arithmetic behind it. A cut costs one preamble rewrite (`POST_CUT_CONTEXT`,
~60,000 tokens) and saves the dropped context's cache read on every later request, so it turns on a
rate, not a ceiling: `scripts/cost-runtime/context-cut-payback.ts` computes the per-request context at
which a cut pays back over the expected remaining requests, from the cache multipliers in
`cost-pricing.ts` (no second price list). At a 10-request horizon and the standard 0.1x read rate that
was 135,000, inside #2374's band; the horizon is the knob a before/after lane measurement tunes.

**The rate is the session's model.** joshuafolkken/kit#5341 found the fixed 135,000 priced every model at
the standard 0.1x cache read, so Opus 5.5 (0.05x) cut where a cut does not yet pay back. The break-even
now reads `cache_read_multiplier_of` for the newest record's model (unpriced or absent → 0.1x), and the
horizon is the measured p50 of 23 requests per resumed lane session (748 sessions, 14 days to
2026-10-28; p25 11, p90 68): ~125,000 for Opus 5.5, ~93,000 at the standard rate — #2374's band
predates the measured horizon, so the standard-rate figure is not checked against it. No fixed figure is
right for every run, so every reader names `pnpm josh cost --cut`, which prints the current one.

The in-lane cuts read their own horizon: joshuafolkken/kit#8817 measured resumes per trigger
(#8761, 7 days to 2026-11-23): an implementation cut's resumed session ran a median of 65 requests
(n=79), a review-fix cut's 27 (n=163). `implementation-cut.ts` and `run-chain-review-fix.ts` pass
those horizons through `cost_cli.session_verdict`; every other cut keeps the shared 23.

**The resume side is priced.** Until joshuafolkken/kit#2312 the pre-gate cut was unconditional, and its
case recorded only the gain — the context reduction it carries (~130k → ~60k per request). A cut
relaunches a fresh process that re-reads the plan and decisions off GitHub before the gate, a fixed ramp
of ~12 requests per session. That ramp was **$81.01 of $435.09 (19%)** across the 32 lanes of
2026-09-21, falling hardest on the short lanes with the least to drop: #2282 spent 58% of its billing on
it at 60k median context, #2295 39% at 74k, #2289 37% at 81k — each with 0% of its requests over 200k.
A lane like #2298 (31% of requests over 200k) still cuts. An unmeasurable session is not cut;
a relaunch cannot measure it either (#6576).

### Why the resume carries what it carries

A stopped child used to reconstruct its entry on every resume — 2.6 minutes and ~150K tokens
(joshuafolkken/kit#1876) — so the stage is passed to the resumed child rather than rebuilt by it
(joshuafolkken/kit#1904). The conversation is not carried because joshuafolkken/kit#1567 found
compaction does not reduce billing; the plan and auto-decisions are on GitHub already. The hold is kept
because the uncommitted work is what a second run would trample. The ending checks are batched because
every check is a request too (joshuafolkken/kit#1383).

## Finishing a run with `followup`

Rationale behind `.claude/skills/workflow-commands/followup.md`.

### Why config claims are reported, not stopped

In kit every skill or prompt change is a distributed path, so a stop on a claimed path only stopped
the work its own acceptance criteria ordered. The claim is reported in the completion notification
and the Issue report instead, and the merge proceeds.

### The temporary CodeRabbit exemption

CodeRabbit was made non-blocking end to end as a temporary measure — joshuafolkken/kit#753. It is
reverted together with joshuafolkken/kit#752; the revert restores it to the default required checks
and turns its actionable count and unreadable line-comment listing back into blockers.

## Background commands

Rationale behind `.claude/skills/workflow-commands/background-commands.md`.

The procedure is read at its point of use, not at the entry: it binds only after the first edit — at
the gate, the push, the CI wait and `pnpm josh followup` — so it is fetched in full, in the turn that
reaches the first backgroundable command (`pnpm josh gate`), by the run that has to obey it (`SKILL.md`
→ §1, "Four documents are read at the point of use"). `background-commands.md` is the resident
pointer to it, and carries the one thing it does not: the same rule at a batch's scale.

### Why a poll loop is refused

Either way a hand-written `sleep` loop ends — a regex that never matches, or one that matches a mid-run
line — a full-context round trip is spent for nothing. Six lanes lost about 45 minutes, 13% of their
wall clock, to exactly this (joshuafolkken/kit#2371), and in the worst case a lane grepped a merged
PR's output file for 30 minutes after the merge had already landed. The refusal makes the guarantee a
mechanism rather than prose to remember.

`early-heartbeat` (joshuafolkken/kit#1570) leaves this loop alone by design, because a loop ends on a
condition rather than a clock — and here the condition it ends on is the wrong one, which is why a
separate row refuses it.

### Why the tail collects idle time

**A run's idle time collects in its tail, and the two ways it collects there are one mistake**
(joshuafolkken/kit#1510). `fullrun #1501` ran 45m03s on about 17 minutes of work. Of the 25 minutes
nothing was running, **6m28s** was a `pnpm josh git -y` issued in the **foreground** with a
900-second tool timeout — above the harness's own 600-second cap, so the harness detached it at the
cap and nothing read the output file for six and a half minutes afterwards — and **6m06s** was bare
CI: the push landed, the turn ended, and the merge started only once the person asked whether it was
merging. Both halves handed the deciding of _when to look back_ to something that was never going to
decide it. A further outlier was a 19m26s push transport fault.

The cap decides how long a foreground call waits, not the number passed to it, so a number above the
cap chooses the detached path without choosing the completion notification that should come with it.
A call issued detached from the start re-invokes the run when it exits — which is what makes the
completion _delivered_ rather than something to remember to poll for.

**A tail does follow the merge, and it is not small** (joshuafolkken/kit#1462). The procedure first
gave a different reason for keeping `followup` in the foreground — that the merge ends the run, leaving
no tail to overlap — and the measurement says otherwise. The run-timing report charges to
**`post-run`** exactly what runs after the last `followup` span ends: **3.0 min, 5.9% of a 50.5-minute
run**, in the lane child `--issue 1599` (PR #1602); **2 min 31 s, 14% of 20m15s**, in the plain
`fullrun #1597` (PR #1603); **3.1 min** hand-measured in run #1441's delegated child. **What was wrong
is the premise, not the conclusion** — `followup` stays foreground, and what changes is _where the
tail's work is done_.

The steps that stay after `followup` are each a verifier or keyed to a merge that has to have happened,
and bringing one forward would have it read a state nobody has reached yet; the parent reads the
child's state from GitHub _because_ a summary is not a verifier. The epic progress comment's counters
can be composed early because they are all counted inside the run, and the comment exists because a
compaction takes the counters at a moment nobody chooses — composing the values earlier moves no write
and loses no counter. `pnpm josh cost --cut` would be brought forward by the "does it read the merge
result?" question, but asking it a call early under-reads the very number the hand-off is decided on;
it is seconds of tail against a guard on session size.

The "writes nothing to the working tree" test for overlap is the same one that lets the gate and the
review overlap (`SKILL.md` → §2).

### Why the push is guarded

joshuafolkken/kit#1333 had already settled the "the turn never ends at the push" end state for a clean
second round, and the 6m06s of unattended CI above is its regression — so the guarantee is a mechanism
and not only the procedure. A turn _ending_ is the absence of a call and no `PreToolUse` hook can see
one, so the last call before the seam is where the rule can be put; the push reissued detached is not
refused again, so a run that obeys pays nothing.

The pre-gate cut (joshuafolkken/kit#1839) is the one sanctioned turn-end before the push because it
relaunches a fresh process in the same act, so the run continues rather than stalling. A headless lane
child kills its background Bash tasks at its turn end (joshuafolkken/kit#2704), and a backgrounded
`ship` dies before its supervisor exists (joshuafolkken/kit#3027), which is why that child hands the
region to a foreground `pnpm josh ship --detach`. Because a foreground `ship` in a child already
detaches itself after its preflight, the `PreToolUse` hook rewrites a backgrounded `ship` issued alone
into that foreground call (`updatedInput`) instead of refusing it — the refusal only ever asked for the
same call again (joshuafolkken/kit#3154).

A foreground `ship` left at the two-minute default is moved to the background once its preflight
outruns it and dies the same way, so the hook sets the 600000 ms cap on it too
(joshuafolkken/kit#4101).

## Split assessment

Rationale behind `.claude/skills/workflow-commands/split-assessment.md`.

### Why the default is not to split

**The rules were manufacturing Issues faster than runs could close them.** Execution was never the
bottleneck; arrival was, and this assessment was one of the routes producing it: `route:split`
accounted for **28 of the 119 open Issues (24%)**.

**Separability is not scarce, which is why a test made only of it splits nearly everything.** Almost
any request can be described as several deliverables that could each ship alone, so the old test bit on
requests worth a handful of lines. The second question is what makes the test bite only where one Issue
would genuinely be unverifiable in one pass. The review round cap's default and the WIP cap changed
alongside it, in one commit.

### Why diff size is not a reason to split

Splitting an Issue in two to shorten review round 1 lengthens it, because each Issue pays round 1's
fixed cost again while the size-dependent part is merely divided between the halves. Measured in
joshuafolkken/kit#1436: round 1's cost is dominated by a fixed part that two Issues pay twice, so there
is no diff size at which splitting to cut it pays — which is why a proposal for a threshold that splits
more has to say why that data does not reach it.

### Why a serial chain of children folds into one Issue

A split pays off only when its children run side by side. Children chained by blocked-by run one at a
time, and each pays the fixed costs again — round 1's fixed part measured in joshuafolkken/kit#1436
among them — so the whole finishes later than one Issue would. Epic #8628 (`#8626 -> #8627 -> #8629`)
showed it. The finish of the whole outranks one Issue's speed or size cap, so a pure serial chain folds.

The two kinds keep the exceptions: `1 パスで検証できない` where the folded Issue is too large to verify
in one pass, and `別の待ちがある` where a child waits on more than its sibling and would not run sooner
folded.

## Into-target suffix

Rationale behind `.claude/skills/workflow-commands/into-target.md`.

### Why the suffix reads as it does

**Read at the point of use** (joshuafolkken/kit#2161). A run given a `#N` or a bare `new` never reaches
the suffix, so it costs a workflow entry nothing to leave the definition out of the entry read.

**Why `into` is the spelling.** The alternatives collide with forms that already mean something else:
`kickoff new #<E>` reads as the existing `kickoff #N`, and `kickoff new epic #<E>` reads as "create a
new epic" when what gets created is often a single Issue.

**Why the insertion happens as soon as the artifact exists.** Left until the end, a run that stops
halfway leaves behind exactly the orphaned Issue the suffix exists to prevent.

**Why a run never promotes a non-epic target on its own.** Which arm of the refusal applies depends on
what the target is, and promoting rewrites someone else's Issue into a container.

**Why `epic:bundle` still runs.** `epic:bundle` and `into` are separate routes — one a recommendation on
a weak or strong signal, the other a person's explicit choice — so neither replaces the other.

## Target repository prefix

Rationale behind `.claude/skills/workflow-commands/target-repository.md`.

### Why the prefix reads as it does

**Read at the point of use** (joshuafolkken/kit#2161). A run given a bare `#N` or `new` never reaches
the prefix, so it costs a workflow entry nothing to leave the definition out of the entry read.

**One slot, no new keyword.** The prefix goes where `#N` goes, so every entry point accepts it without a
new keyword being added.

**A short name never searches the checkout map** (joshuafolkken/kit#869). The map answers where a
checkout is rather than which repository is meant, so expanding a short name by owner alone is what
makes a third-party resolution structurally impossible.

**It is not the bare `#N` prohibition.** What that prohibition forbids is a bare _Issue number_, which
resolves without complaint to a different issue of the same number; a bare _repository_ name whose
owner is determined has no such failure mode.

**A third-party stop records nothing.** The run stops before anything has been produced, so there is no
finding to record and no draft to prepare.

**Never clone, never stash.** Cloning decides the layout of someone's machine for them, and a dirty tree
holds work that is not the run's to stash — which is why a missing checkout or an unclean tree stops the
run rather than being repaired.

## Working-tree hold

Rationale behind `.claude/skills/workflow-commands/working-tree-hold.md`.

### Why the unit is the working tree

`epic-busy.ts` is not reused for the hold. That read answers about a _repository_ and implements
`backlogrun`'s one-child-per-repository rule; what the entry points contend for is the branch, the
index and the uncommitted diff of one work tree, which a linked work tree does not share. The two layers guard different
resources, so `backlogrun`'s own guard stays as it is.

`kickoff`'s exemption is a fact about the command rather than a judgement made at the entry: it reads
the Issue, normalizes the title, posts the plan, notifies and stops — every one of those against
GitHub, none against the branch, the index or the diff. So a `fullrun` running in the checkout never
stops a `kickoff`, and a `kickoff` never touches the record that run is holding; since it claims
nothing, it releases nothing either. The exemption changes nothing for `fullrun` or `halfrun`.

## Latest gate

Rationale behind `.claude/skills/workflow-commands/latest-gate.md`.

### Why an elapsed-time window rather than once per batch

The batch entry points had already hoisted the update to the head of a batch, and that hoist is
correct — but it says nothing about a standalone `fullrun`, which **is** the head of its own
one-issue batch and therefore updated on every invocation. A session that runs six issues one at a
time paid the full cost six times while a batch of the same six paid it once, for no difference
anybody chose. An elapsed-time window is the one condition that reads the same at every entry point,
so no entry needs a rule of its own — and the batch hoists survive it unchanged, because a batch's
second child asks the same command and is told `skip`.

The window removes the other runs carrying the same bumps; it does not make the one diff that ran the
update clean. A CI failure on a bump in that issue is a dependency problem found once, which is why the
procedure fixes it forward rather than parking the issue for it.

## `needs-human-review`

Rationale behind `.claude/skills/workflow-commands/needs-human-review.md`.

### Why the label exists

Some work's quality is not something a test can judge — a **published artifact** whose unit tests say
nothing about the writing, or **a choice that was a person's to make**, such as picking one of several
generated candidates. The label is `auto-ok`'s opposite: that label widens unattended execution past an
epic's edge, this one withholds a run's last step. Its job is to stop a batch walking past a decision
that was a person's to make, which is why stopping is the specification rather than a failure.

The answer is read from `pnpm josh issue:state <N>` rather than by matching the label string, because
the command prints `human_review: yes` / `no` through the same case-insensitive comparison every other
workflow label goes through — so `Needs-Human-Review` is not missed. It is asked as a call of its own
because `epic:next` prints a bare issue number and `fullrun` and a batch child are handed one.

The procedure's body was relocated out of the entry read, which keeps the trigger (`SKILL.md` → §2) and
the pointer (`entry-sequence.md`, `backlogrun.md`) — joshuafolkken/kit#2189.

### Why it is not `needs-decision`

Reading one as the other breaks two things. `needs-decision` withholds a run's _start_; this withholds
its _end_. So a `needs-human-review` issue is still offered — excluded, the artifact a person is meant
to look at would never be produced. And a child stopped by it goes on holding its repository, because
the uncommitted work is still in the checkout; read as parked, the next child would start
`pnpm josh ms` on top of it. The code encodes both halves by leaving the label out of two sets.

## Issue comments

Rationale behind `.claude/skills/workflow-commands/issue-comments.md`.

### Why comments are read

Agreements land in comments while runs used to read bodies alone. A Tier A decision is
logged as an Issue comment; the review round cap records a dropped finding's disposition; the backlog's
decision pass writes each decision to a comment on the child; a stash left behind is recorded on the
Issue. The place a run is told to write is the place it was never told to read, and nothing in a body
says it has been superseded, so the mistake is silent.

`pnpm josh issue:read` says when a comment listing could not be read rather than showing no comments
because the conflict rule is that the later text wins, and a comment nobody read cannot win anything.
`gh issue view <N> --comments` is a `gh` subcommand (`prompts/collaboration-workflow/gh-rest.md`);
`scripts/gh/gh-document-guard.test.ts` refuses it in a runnable block.

A `backlogrun` named issue and epic child inherit the read rather than restate it: each runs in a
delegated unit executing `fullrun`'s procedure, and the hook keys its once-per-run record on the
_fork's_ transcript, so every child is delivered to in its own right. The `issue-comments` row of `pnpm josh rule:list`'s refusal
(`scripts/rules/delivered-rules.test.ts`) reaches Claude Code alone and repeats until the comments are
read — the hook is what makes the rule hard to walk past, not the rule itself.

The procedure's body was relocated out of the entry read, which keeps the trigger (`SKILL.md` → §2) and
the pointer in every `#N` entry file — joshuafolkken/kit#2189.

## Observation filing

Rationale behind `.claude/skills/workflow-commands/observation-filing.md`; the ledger's is in
"Observation ledger" below.

### Why depth gates a discretionary filing

**A run that has just spent an hour inside the workflow tooling files findings about the workflow
tooling** (joshuafolkken/kit#1698). Measured on the `backlogrun` of 2026-09-09: 5 Issues shipped and
15 filed, of which 13 were discretionary — and all 20 were about this package's own run
orchestration or the tools that measure it, with not one change a consumer of the package would see.
**A listing that measures itself has no natural stopping condition**, because every measurement
creates something new to measure. So the condition comes from outside, and **depth is what supplies
it — read off the subject rather than judged**.

**This is not the count cap that was rejected.** A cap is rationing — past the number the finding is
lost, and nothing about it says which findings were worth having. The depth test changes what counts
as a finding at all, so what it excludes is excluded for a reason a reader can check.

**Why depth 2 carries a further requirement** (joshuafolkken/kit#1975). The citation the depth-0 gate
asks for is one a slow run can always produce, so it barely bites on a measurement Issue: "runs are
slow" and "the diff is large" both name depth-0 work, while the number the Issue proposes to produce
changes nothing — and a listing that measures itself has no natural stopping condition precisely there.

**Why a PR that adds a measurement names its reader.** It is joshuafolkken/kit#2012's test, the one
that retired every column no decision reads, moved to the moment a column is proposed so the
retirement never has to be filed again.

### Why the depth is no longer recorded as a label

The `depth:*` labels existed only to make the depth-0 share countable (joshuafolkken/kit#1729). The
command that counted it was removed in joshuafolkken/kit#1928, and nothing read a label after that,
so the labels and the `--depth` flag went too (joshuafolkken/kit#4108). The depth test itself stays: it
decides whether a discretionary observation is filed, and that reading needs no label.

### Why a review branch-2 filing skips the depth test

**That bar is the reason, and the subject's depth is not** — the sentence in the procedure used to say
that a defect in a `josh` command's behavior is depth 0 by construction, and joshuafolkken/kit#1694
and joshuafolkken/kit#1703 are both branch-2 filings whose subject is the epic tooling, which the depth
table puts at depth 1 (joshuafolkken/kit#1675).

### Why a delegated child neither files nor appends

**The ledger's whole value is that one key means one phenomenon**, and a child holding one Issue's
worth of context cannot tell its observation from the sibling lane's: eight children appending in
parallel would write the same thing under eight keys, and every one of them would then read as a
first sighting.

**Two reasons, and a child can solve neither for itself.** It holds one Issue's worth of context, so
**it cannot tell its observation from the one a sibling filed twenty minutes earlier** — the 15
filings of 2026-09-09 were collapsed to 12 within that same day, which means they were collapsible
at the moment they were made. And **a run's sprawl is the parent's to count**: six children filing
two or three each stay far under their own ten-per-origin ceilings, which is why the filing ceiling
did not fire once on the run that filed fifteen.

## Observation ledger

Rationale behind `.claude/skills/workflow-commands/observation-ledger.md`.

### Why the ledger exists

**"Not filed" used to mean "gone", and that is what walked the depth test past itself.** The
completion report was the only place such an observation could land, and a completion report is
read once and then scrolls away — so the next run met the same thing as a first sighting, forever.
joshuafolkken/kit#1726 is the worked case: its own body says the depth test would not have filed it,
and it was filed anyway, because **discarding it was the only alternative on offer**
(joshuafolkken/kit#1728).

**The grammar is defined in the procedure rather than in the ledger** because the skill is distributed
to every repository that consumes the package and `docs/` is not — a rule that named a definition the
reader never received would leave every consumer's ledger shaped by hand.

### Why the ledger has a commit path

**An append nobody commits is an append nobody can count** (joshuafolkken/kit#1756). The ledger was
given a destination and no route out of the working tree the line was written in, and **structurally
nobody was going to commit one**: the parent session that appends never runs `pnpm josh git`, a child
runs it inside a lane work tree that cannot see the parent's checkout, and in the primary checkout
`git add -u` swept the line into whatever unrelated pull request that run was opening. Measured on
the day the ledger shipped, `docs/observations.md` (the single-file ledger, since moved under
`docs/maintainers/` by joshuafolkken/kit#2724 and split into a directory by joshuafolkken/kit#2919)
had exactly one commit — the one that created
it — and seven lines had never left a working tree. **So the repeat count was reading a file
that is empty on every other machine**, and every sighting was a first one, which is the state
joshuafolkken/kit#1728 created the ledger to end.

**Why a run's lines ride its own commit.** Until #2763 the ledger was excluded from the staging step
(joshuafolkken/kit#1756) and every run that appended a line paid a second branch, CI wait and merge
after its own — 144 ledger-only pull requests in one month.

**Why a lane carries its own lines.** Lanes once wrote to the primary checkout's single file instead
(joshuafolkken/kit#2419) and a `backlogrun` flushed them all at `run:carry --end`
(joshuafolkken/kit#2492); another run's stash of that checkout took the lines before the flush saw
them, so neither route remains.

**Why a passing second review round is recorded on the Issue.** That round runs after the commit,
beside CI, and reads only, so its line had no commit left to ride: `pnpm josh followup` pushed it onto
the open pull request and the CI started over — six of the fourteen lanes merged on 2026-10-10. Having
the parent collect such lines in the primary checkout was the other candidate, and it needs both
routes the paragraph above removed, so the record leaves the tree instead (joshuafolkken/kit#3645).

**Why an empty flush exits 0.** Most cycles append nothing, and a command that errored there would be
one nobody runs.

**Why the promotion counts the default branch.** That is what the commit path buys: a ledger line
that merged is one every later run, every other machine and every fresh clone can see, and only then
can a second sighting be recognized as one.

### Why a second sighting files

**A repeat is the citation.** joshuafolkken/kit#1698 asked a discretionary filing to be pulled by a
blockage rather than pushed by a sighting; an observation recorded twice has been pulled — it came
back on its own, which no single sighting can demonstrate.

### Who reads a closed issue's ledger file

Measured for joshuafolkken/kit#7336: 2,912 of 8,242 tracked files, 1–2 more per issue.

Every content reader goes through `observation_ledger_home.read`
(`scripts/observations/observation-ledger-home.ts:96`). It takes every file in the working tree's
directory in name order (`:80`, `:84`), with no git call (`:19`).

So no reader skips a closed issue's file today; the table says which ones need it.

| Reader                                                                                                                                                                                 | Needs closed issues' lines                                  | Period                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Second-sighting count — `sightings` / `assess` (`scripts/observations/observation-record.ts:70`, `:89`), also via `scripts/followup/followup-failed-tests.ts:113`                      | yes — a sighting counts whichever issue's file it sits in   | all history, no window                                                                                                                              |
| `review:findings` (`scripts/review/review-findings-cli.ts:99`)                                                                                                                         | no — aggregates every `rf:` line of the review record store | `--period <days>` (`:61`), default all time (`:25`); filtered by the line's date field (`scripts/review/review-finding-ledger.ts:202`), not by file |
| Commit precondition — `observation_ledger_prepare` (`scripts/observations/observation-ledger-prepare.ts:15`), called from `scripts/git/git-staging.ts:88`                              | validates them, does not use them                           | all files                                                                                                                                           |
| Review-record checks — `scripts/review/review-record.ts:64`, `review-record-pinned.ts:79`, `review-interaction.ts:96`, `review-round-one-closure.ts:56`, `review-round-one-skip.ts:27` | no — they ask about the current issue only                  | current issue                                                                                                                                       |

Writers and path matchers read no content: `scripts/git/git-staging.ts` (apart from the
precondition above), `scripts/git/stash/stash-push-cli.ts:11`, `scripts/hooks/bash-revert.ts:25`,
`scripts/josh/josh-commands-workflow.ts:166`, and the comment at
`scripts/cases/cases-interaction.ts:117`.

### Retention policy

**Archive, never expire.** The second-sighting count and `review:findings` read all history.

A line deleted after N days would turn a recurrence into a first sighting, the state the ledger
exists to end (joshuafolkken/kit#1728). The file count grows without bound, not the need, so the
fix is the shape:

- Form: a closed issue's `<issue>.md` lines move, verbatim and in name order, into one aggregate
  file per month of the issue's close (`archive-YYYY-MM.md`). Lines keep their date field.
- When: on the default branch, by `observations:flush`, which already commits ledger-only changes.
  Never in a lane: parallel lanes writing one shared file conflict.
- Pull request wording: flush's body says it adds lines and changes none
  (`scripts/observations/observations-flush.ts:65`). An archive commit needs its own: it moves lines
  and drops none.
- Implementation: `scripts/observations/observation-ledger-archive.ts`, run by `flush`
  (joshuafolkken/kit#7339).
- Default-branch count: the aggregate sits in the same directory, and `read` takes every `.md` file
  there (`scripts/observations/observation-ledger.ts:55`). The count still reads all of the default
  branch's lines (`.claude/skills/workflow-commands/observation-ledger.md:87`).
- Lanes: a lane appends only to its own open issue's file and brings it to the default branch with
  its own pull request (`scripts/observations/observation-ledger-home.ts:13-16`), so the archive
  never touches a file a lane writes.
- Open issues' files and date files stay as they are, since lines can still be appended to them.

## Retrospective

Rationale behind `.claude/skills/workflow-commands/retrospective.md`.

### Why the retrospective is read at its step

**None of it binds until a run has actually drained its backlog**, so it is read when `run:step` prints
the retrospective step rather than at the entry: a run that never empties its pool never reads it, and
the one that does reads it in full before it files.

**When it fires lives in `run:step`'s state transitions rather than in prose**, which is `CLAUDE.md`'s
run-driver rule; the procedure is reached only once the step is already owed. Because `run:step` prints
the step only in the kit repository, a consumer run never reaches the procedure.

### Why the top two are a selection, not a ration

Filing the top two is a selection, not the count cap the depth test rejected
("Why depth gates a discretionary filing" above): nothing that passed the
test is lost, because the third onward is stacked in the observation ledger. So "two" is the amount
one turn hands the next run, not a ceiling on what may be recorded.

**Filing nothing when nothing passes is what makes the "file → drain → file again" loop converge.**

## Progress watcher

Rationale behind `.claude/skills/workflow-commands/progress-watcher.md`. The watcher has its own
document apart from `backlogrun`'s because the heartbeat binds every implementing run, not the batch
alone (joshuafolkken/kit#3172).

### Why the heartbeat reads as it does

**Why `--wait` no longer exits on a report** (joshuafolkken/kit#3102). It used to print one line and
exit, because a harness that delivers a background command's output _when that command exits_ — Claude
Code is one — relays nothing from a watcher that never exits. But every such exit woke the parent for a
turn that asked it for no judgement: relay the line, start the next one. The report's reader is the
event stream and the ambient log, never the parent's turn, so the watcher writes there and keeps
running; it exits only where the parent has something to decide — an arrival — or nothing left to do.
The eight-hour bound for `--wait` is `run:hold`'s expiry, so it bounds a run rather than adding a wake
an hour.

**Why a sleep-only `Bash` call is refused.** A call that only sleeps adds a second clock nobody
reconciles with the watcher's, which is why `scripts/rules/early-heartbeat.ts` → `decide` refuses it on
its three tests: `scripts/rules/early-heartbeat.ts` → `decide` refuses a sleep-only `Bash` call when a
timer it already allowed is still live, when the report it would produce would land before the interval
is up, or when the wait runs longer than the interval — so a single correctly-spaced arm is allowed. A
live timer is counted from the record the guard writes when it allows one, never from the machine's
`sleep` processes.

**Why nothing in flight keeps the watcher waiting.** Otherwise each exit, and the restart the parent owes
it in the same turn, would make it a poll.

**Why `--mark` at every real report.** Restarting the silence clock keeps a heartbeat from landing
immediately behind a real report.

**Why the default interval is twenty minutes.** Twenty rather than ten, because a child measures 20–46
minutes. The `package.json` setting exists so a cadence set once holds on every machine and cloud
session; `--interval` moves the watcher alone because a hook has no command line.

**Why an explicit ask is exempt.** What the hook refuses is arming a _timer_, and a person asking "how is
it going" arrives with no timer in front of it.

**Why a checkout with no run stays silent.** It keeps an ordinary conversational session outside the
heartbeat.

**Why every report carries an absolute instant.** A relative figure means something only while the
reports keep coming, and unattended execution is made of the events that break that — a suspend, a rate
limit, a restart. The date is part of it, and the local clock leads with UTC beside it and the offset
that ties them, because the line is relayed to other machines and read in cloud sessions. It is added
beside the elapsed figure, never substituted for it, and the command prints both the `at` stamp and
the `next` field, so the presented line needs no stamp computed for it.

**Why the five fields sit behind their own labels** (joshuafolkken/kit#2026). `run:progress` writes the
observation instant (`at`), the elapsed figures (`quiet`, `unchanged`), the children in flight, the run
state (`lanes`, `load`, `record`) and the scheduled `next`, each on its own line, so a session that
presents them has nothing to round or re-label. How each field reads when it has nothing to report —
`record unread`, `no in-progress child yet`, `lanes none`, an absent `next` — is fixed by the command's
unit tests. Each is still an observation: `record unread` means no `--output` path was given, not _not
stalled_; `lanes none` is _no lane is open_, not _nothing is running_; and `next` is the time _if the
silence continues_, superseded when a real report resets the clock through `--mark`.

**Why the line carries no verification result.** The command reads no gate, CI or check rollup, so
anything of that kind in the line would be a claim nobody observed.

### Why the signal tiers are split this way

**The invariant is a tier, not a mechanism** (joshuafolkken/kit#2156, joshuafolkken/kit#2207). Three
tiers say how much of a person's attention a signal takes: **interrupt** reaches for it now (a
Telegram), **ambient** is seen without being asked for, and **requested** is read only when a person
types for it. The heartbeat sits at the ambient tier and stays there across a `backlogrun` session cut —
never promoted to interrupt, never demoted to requested.

**Why the report surface belongs to the run, not to the session** (joshuafolkken/kit#2207). The run's
session-facing events — a plan posted, a child launched, a PR opened, a review round, a park, a cut, a
stop, a merge — are appended to one ordered stream keyed to the run's identity (`pnpm josh run:event`).
Every session is a writer; the reader is the same before and after a cut, because a cut moves who
executes, never where the stream lives. `pnpm josh run:wake --list` is the requested tier — the
last-event read of the same stream — and `tail -F` on the raw stream file is a recovery path for when
the watch pane has stopped, named for that role in `--list`'s own output, not the ambient surface.

**Why no session relays the event stream.** A relaying session re-read its whole history per event, so
the reader became a script in a pane of the person's own (#2492).

**Why the heartbeat never reaches the interrupt tier.** `confirmation` and `completion` are what
interrupt a person, and a line every fifteen minutes is the fatigue that stops them being read.

**Why a stop is pushed to the interrupt tier.** The heartbeat says a run is still going; a run that has
_stopped_ is the event the ambient tier was hiding, because after a cut "quiet" and "stopped" look
identical until a person reads for it (joshuafolkken/kit#2136).

**Why the event stream is keyed to the run.** It survives the cut because it is the run's and not any
one session's.

**Why a stop and a park need no new mechanism.** Nothing new carries either one — both ride the
existing notification types and the record the watcher already keeps.

### Why the watcher runs where it does

**Why `halfrun` starts a watcher.** The trigger is silence rather than command identity — `halfrun`
still implements, runs the whole gate, both review rounds and `pnpm josh test:e2e`, most of the 20–46
minutes.

**Why a lane child's reporting forms exit at once.** The `JOSH_LANE_CHILD` mark makes a child that
misreads the prose harmless: it cannot start a second watcher beside the parent's.

**Why a single-issue run starts it right after `run:hold`.** The hold is itself the record that says
the run has started.

**Why the watcher starts in the target repository's checkout.** A cross-repository run is implemented
in that repository's checkout, and a watcher started in the session's own tree would read the wrong
`in-progress` listing.

**Why a tool result only you read is not a real report.** Marking on a gate run, a `gh` read or an edit
would hide the silence the interval measures.

**Why `--output` is omitted in a single-issue run.** There is no delegated unit to name (a batch's unit
changes every issue), so a fixed path would age a finished unit's file; `unread` is the command's
defined answer for "no path was given".

**Why a run that merges needs no teardown.** The issue leaves the `in-progress` listing at the merge, so
whatever is waiting prints nothing and `--hours` ends it. A stop keeps that label, which is why a stop
has to end the reporting itself.

## `backlogrun` manifest

Rationale behind `.claude/skills/workflow-commands/backlogrun.md`.

### Why the loop's position is computed

`pnpm josh run:step <N>` reads the run's position from the event stream, the carry record and the issue
state rather than from the conversation, so a session cut, a compaction or a fresh resume reaches the
same next step from the same three inputs (joshuafolkken/kit#2248). A position carried only in the
conversation is lost at exactly the moments a long run is most likely to hit.

## `backlogrun` steps

Rationale behind `.claude/skills/workflow-commands/backlogrun-steps.md`.

### Why the authorization boundary is shaped this way

**The declaration is the authorization.** `backlogrun` declares "everything opted in", and a named
epic declares "the children of that epic". That declaration is the statement of what may be executed
unattended, and it is the one thing a run must not leave ambiguous — which is why what runs is stated
by the keyword and its arguments, never inferred from the shape of a request.

**A run labelling an issue at its own discretion would be widening its own authorization**, which is
why `auto-ok` reaches an issue only through a written judgement. A filing is judged by `issue:file`
against written criteria (joshuafolkken/kit#3853) — the excluded labels, then the body's `- 人の判断:`
declaration — so what admits it is a rule a person wrote, applied the same way to every filing, rather
than the run's own discretion. An issue already open is judged by `auto-ok:judge`
(joshuafolkken/kit#3854), and only once the opted-in pool is exhausted and a lane is free: the command
re-checks the same excluded labels, and the agent reads the body for a policy decision, an external
account or a person's visual check needed before merge — what a filing's `- 人の判断:` line declares. Every answer leaves a
judgement comment, so a person sees each opt-in and can revert it, and the brake still bounds how much
one invocation runs. A named issue is approved by the keyword and its number for the same reason
`queue` was explicit authorization to merge each of its issues (joshuafolkken/kit#1984): typing them is
the declaration.

**Why the prohibited repairs are prohibited** (joshuafolkken/kit#1675). Dropping a run's own filings
from the pool, or demanding a person's `auto-ok` on a child as well, would each restore a bound by
discarding work `epic:bundle` deliberately placed. The earlier "promise" was an authorization boundary
rather than a convenience, so withdrawing it without putting something in its place would have left
"file → run → file again" with no ceiling at all — the self-widening `split-assessment.md` refuses
when it forbids a `fullrun` promoting itself to a batch. The old promise bounded the _kind_ of work
that could run; the budget bounds the _amount_, which is the only thing left to bound once a run's own
filings are admitted deliberately. The ten-filings ceiling and `--max` together are why the loop
terminates: after them the run ends and the next one waits for a person to type the keyword.

**Why the end-of-run retrospective's filings may carry `auto-ok`** (joshuafolkken/kit#2328). They are
judged by the same criteria as every other filing (joshuafolkken/kit#3853), and they are not the
self-widening the rule guards against because every brake bounds them with no exception: its filings count against the ten-per-origin ceiling, the
WIP cap, `--max` and the session budget exactly as any other filing does.
A retrospective that judges nothing worth carrying files nothing, so "file → drain → file again"
converges the moment improvements run out.

**Why two filing routes are exempt from the depth test.** A `route:tier-a` or `route:interrupt`
filing is one the run cannot proceed without, so it cites its own blockage by construction. A review
branch-2 filing has already cleared a bar the discretionary route has not — a confirmed defect
reaching a runtime path, with a written failure scenario — and gating it on a citation as well would
drop the one kind of finding both documents agree is never dropped.

### Why a session cut does not end the run

**Typing `backlogrun` once authorizes the declared budget, and a session cut is an execution detail of
spending it** (joshuafolkken/kit#1714). This is not an exception to the explicit-invocation rule: what
that rule forbids is _inferring_ a workflow from the shape of a request; it never required the
keystroke to land in every session's transcript. A resumed session is a machine continuing an
authorization a person gave, exactly as a delegated child runs `fullrun` in a unit where nobody typed
the keyword. Because the boundary is the budget, the budget has to survive the cut — and the
conversation is the one place it cannot live, hence the carry record.

**Why the owner matters.** It names the parent loop's own long-lived process — the session pid the
agent exports, so the spelling carries no `$PPID` a shell guard refuses (joshuafolkken/kit#5498) — which is what
lets `run:carry` answer `busy` instead of letting a second parent count into a budget still being
spent. Without it every standing record reads as not provably live — refused rather than resumed, so
nothing is lost silently, but the useful half of the answer is gone. When the sandbox cannot read a
process-start token a live PID is conservatively held as `busy`: stopping on a reused PID costs a
decision, while replacing a genuinely live owner creates two parents on one budget. A count must name
the owner so that a session whose record a successor took over cannot advance a budget that is no
longer its own.

**Why the stopping answers stop.** `busy` stops because counting into the record would put two parents
on one budget. `mismatch` stops because resuming into it would spend another run's `--max` and its
hours. `unreadable` stops because a budget that cannot be carried is a run that restarts it at the next
cut, which is the whole defect the record exists to fix. A `--resume` without `--owner` leaves the
record with no owner, so `busy` degrades to `standing` for every parent after.

**Why the parent alone writes the record.** The parent is what reads GitHub to verify a child merged,
so it is also what counts that merge — one sequential loop writing one record, never two lanes at
once. Every counter is an increment and the command owns the sum, because a run sending a total would
be sending arithmetic done in its head.

**Why a cut hands off to exactly one successor even while the cutting process lives**
(joshuafolkken/kit#1935, joshuafolkken/kit#2437): otherwise every resume would stall on `busy`. A
count issued after the `--cut` is refused so the hand-off is protected rather than silently spent.

**Why the bounds are fed from the record.** A resumed run that started its budget over would stop 8
hours after the _last_ cut instead of after the invocation, which is no bound at all. The number of
cuts is reported because a run reporting only what it merged would hide that it spanned several
sessions.

**Why `--end` is never batched with the final report** (joshuafolkken/kit#2393): `run:report` scopes by
the record `--end` removes. The `--stopped` confirmation exists so a person learns the run halted even
when the session was cut and the parent is headless (joshuafolkken/kit#2136).

**Why the invocation is recorded in canonical form** (joshuafolkken/kit#1719). What the supervisor
hands the next session is composed from constants and validated integers rather than copied out of
the record, and the woken session hands that text straight back to `run:carry --begin` to be compared
character for character — so a record its own rebuild would rewrite cannot be woken.

**Why the reading is scoped to `backlogrun`.** A `fullrun` declares no budget of the kind this rests
on — it ends at one issue and has nothing to carry — so its cut still waits for a person's keystroke.

### Why the plan and the decision pass come first

The plan is reported before anything starts (joshuafolkken/kit#1652) so a person sees the shape of the
run before it spends anything. It is a separate command rather than a `backlog:next` flag because
`backlog:next`'s standard output is one bare token per line and a plan printed there would break the
loop.

**The decision pass spends a person's attention once, up front**, instead of interrupting an
unattended run over and over. Its issues are read in one call because this pass is where a parent
reads the most issues in a row, and a parent's cost grows as n²/2 in its own request count
(joshuafolkken/kit#1567), so a turn removed here is worth more than a turn removed inside a child. It
never measures because a benchmark or a profile would put the whole backlog behind a research task.
Labelling what it finds moves the cost onto the label, so every later plan classifies by the label
alone rather than re-reading the body.

**Why `needs-decision` is the one label a run may apply by hand.** `auto-ok` and `needs-human-review`
widen or withhold what may be _executed_. `needs-decision` records only that a person's answer is
needed, which is a finding rather than an authorization. `auto-ok` reaching a filing through
`issue:file` (joshuafolkken/kit#3853), or an open issue through `auto-ok:judge`
(joshuafolkken/kit#3854), is judged by written criteria — a `release`, breaking, `deferred`,
`needs-human-review` or `epic` label withholds it, and otherwise the filer's `- 人の判断:` declaration
decides — so the run applies a rule a person wrote rather than granting an authorization of its own;
the count and the budget still bound how many such filings one invocation can make.

### Why the loop's contract is shaped this way

**Why `backlogrun` takes no `owner/repo#N` token** (joshuafolkken/kit#1630). A qualified token was
implemented and withdrawn, because `--exclude` parses bare integers and feeding one back produces a
usage error rather than an exclusion.

**Why `retry` may be re-asked and `error` may not** (joshuafolkken/kit#1663). `retry` says GitHub did
not answer — a statement about the connection, not about the graph — so asking again is the same
question rather than a second opinion. `error` forbids a run answering its own question; picking an
issue by hand after it would be the run choosing its own membership. `retry` has no watcher-delivered
wake because the outage that produced it stops the watcher reading too, and a declined watcher does
not exit. An exit 1 with empty output is not `none`, because reading it as one would report an empty
backlog that was never seen.

**Why the epic label limit is recorded rather than worked around** (joshuafolkken/kit#1633). The epic
side is found server-side by the `epic` label; an epic that never received the label is invisible to
the listing. That is a known limit of the listing, not something a run can repair.

**Why an opted-in epic owns its children** (joshuafolkken/kit#1668): offering a child beside its
opted-in epic would hand the same issue over twice. Cross-epic ordering (joshuafolkken/kit#1943) lets
one `backlogrun` run two epics in order without the person sequencing the commands.

**Why merged issues are fed back through `--exclude`.** GitHub applies `closes #N` asynchronously, so a
just-merged issue can still read as open on the next ask and be offered a second time.

### Why the idle watch lasts 8 hours from when the hands became free

The budgets were introduced by joshuafolkken/kit#1632 and the watch was turned on by default by
joshuafolkken/kit#1676. **8 hours** (single source `scripts/backlog/backlog-budget.ts` →
`IDLE_WAIT_HOURS`) is what a run promises at its start, and joshuafolkken/kit#3687 made it the length
of the wait rather than a bound on the whole run. The watch exists to pick up an issue opted in just
after the work ran out; a run that finished the moment every opted-in issue waited on a person missed
the `auto-ok` that arrived four minutes later, and a 30-minute watch was a second number beside the
8 hours for no reason of its own. **The wait is counted from when the hands became free, never from
the run's start**: a bound counted from the start would end a run whose children were still working,
and would leave a late wait shorter than the one promised. So an empty backlog, a backlog whose every
opted-in issue waits on a person, and a listing that could not be read all wait the same 8 hours, and
a child that runs restarts them. **A watch is polled at the loop's one 180-second
interval, the same as a running batch** (joshuafolkken/kit#3691): the loop is a process, so an ask
spends no AI turn, and a second, slower interval was only a number the documents and the code disagreed
on; the reason `backlog:budget` prints names the interval so a reader sees it rather than remembering it.

**Why `--active` is required whenever the watch is on**: without it an emptiness nobody watched could
be reported as an ordinary `stop`.

### Why the cost check skips a watch

A watch does not count towards the session cut (joshuafolkken/kit#1676), and that is a decision rather
than an omission. The hand-off check is asked at a child's merge, and a watch has no merges. A watch
holds nothing — the working tree's hold and every lane were released at the last child's merge — and
its cost is bounded before it starts (`--idle N` is at most `N / 5` asks). When the watch picks
something up the run has work again, and the check is asked at that child's merge in the ordinary way.
Taking every cut at a merge is also what lets a resumed session state its own `--active`: a woken
session picks the run up seconds after the merge the cut was taken at.

## `backlogrun` child

Rationale behind `.claude/skills/workflow-commands/backlogrun-child.md`.

### Why the file is read by section

A full re-read per child stacks the whole file onto the parent's conversation for every remaining
request, which is exactly the n²/2 growth the hand-off exists to avoid (`backlogrun-progress.md`).
Fetching only the section a later child needs keeps that cost flat. The file became a point-of-use
document, never an entry read, in joshuafolkken/kit#2010.

The shared mechanics were the `epicrun` procedure until joshuafolkken/kit#1985 folded that keyword into
`backlogrun`. A single-issue named item, a named epic's child and a bare backlog child all run the same
`fullrun` in the same way, which is why one part of one file is the single source for all three.

### Why a bare Issue promotes itself under `backlogrun` but not under `fullrun`

Typing `backlogrun` up front is the batch authorization, given once, before anything is known. A
`fullrun` that discovers a split has to stop because it only had one Issue's authorization; a
`backlogrun` already holds the authorization the split needs, so a prerequisite or a split found
mid-run does not stop it.

`epic:bundle` is asked before an epic is created because it names the epic rather than only reporting
that one exists — a second epic over the same Issue would give the auto-close two task lists to
disagree about. `epic:audit` runs only after that step because there is no epic to audit before it,
and `epic:audit` refuses an Issue with no task list exactly as `epic:next` does.

### Why each child runs in a delegated unit

The unit is the one `pnpm josh delegate` defines, with the unit changed from one step of a run to one
child of an epic; building a second mechanism would be the clone `CLAUDE.md` prohibits.

In a lane the unit is a detached operating-system process rather than a subagent, because an
in-process subagent could not survive the session cut the hand-off takes.

Where no isolated unit exists the child runs in the parent's context. Delegation keeps each child's
own context small and the hand-off bounds the parent session's length — they solve different problems,
so neither is an alternative to the other.

### Why the summary is bounded the way it is

The summary's only job is to carry what GitHub does not. Anything already on GitHub is re-billed on
every remaining turn of the run if it is put in the summary too.

"Make it shorter" is not the rule, because it deletes the wrong half — a report cut by feel loses the
observation nobody else recorded and keeps the file list anyone could have fetched. So both the kept
and the cut lists are written out, and the brief hands them to the unit.

The bound is a number so that it is not a judgement. A summary that cannot be said in 25 lines is
describing the work rather than reporting it. The brief states the bound because a unit never told it
writes to the length its own report format suggests. The person-facing completion report is not
bounded because it is read once; the hand-back is re-read.

The brief names the invocation it descends from because `CLAUDE.md` → "Explicit invocation required"
forbids _inferring_ a workflow, not requiring the keystroke in the unit's own transcript. A brief
that omits it leaves the unit guessing, and refusing is the correct answer to a guess.

### Why the audit runs before the first child

An epic whose children contradict each other stalls the moment the run reaches the contradiction, and
unattended is the worst time to find that out.

### Why `josh latest` is hoisted to the session

It is per session rather than per run because the two differ whenever an epic spans repositories. Each
session runs one repository's children, so each updates its own checkout: a second session that read
"once per run" and skipped it would merge that repository's children against stale dependencies and
never run `pnpm audit` there.

Waiting until a child is in hand keeps the tree clean. Run before the first `epic:next`, a run whose
first answer is `wait`, `stop` or `complete` would leave a rewritten `pnpm-lock.yaml` modified on the
default branch with nothing to commit it, which the next `git pull` refuses to merge over.

What the hoist removes is the other N-1 children carrying the bumps. Each child's PR would otherwise
carry unrelated bumps that `/code-review` and CodeRabbit read, whose CI failures are attributed to the
child, and which miss the eslint cache key (`hashFiles('pnpm-lock.yaml')`) on every PR.

A resumed session asks again because the tree it finds may be days old: a session resumed within the
window is told `skip`, one resumed a day later `required`.

### Why the preflight is part of the claim

An unattended run ends abnormally — a crash, a Ctrl-C, a laptop asleep, an expired token — and what it
leaves is a working tree: a feature branch, an open pull request, uncommitted changes. The loop opens
every child with `pnpm josh ms`, whose checkout refuses over a dirty tree, while an agent may not
reach for `git stash` on its own judgement. Without the preflight an unattended batch could not recover
from its own crash.

The rule answers so the run does not judge: "there is a branch, I will carry on" and "there is a branch,
I had better stop" are both defensible in the moment.

The claim and the preflight became one call in joshuafolkken/kit#1965. `run:hold` used to ask only
whether another live run owns this tree, while a separate `run:preflight` asked what a dead run left in
it. The claim now does both, taking the tree only when the preflight reads clean; the `reclaim` arm
stays re-askable because the check writes nothing.

It is skipped in a lane because every lane's HEAD is on `<N>-lane`, so the `reclaim` arm would fire on
all of them, and its recovery cannot run in a linked work tree.

## `backlogrun` lanes

Rationale behind `.claude/skills/workflow-commands/backlogrun-lanes.md`, a point-of-use document
since joshuafolkken/kit#2010.

### Why the lane ceiling is shaped the way it is

An `backlogrun` need not be a single session because execution state lives on GitHub and nowhere else.

A cross-repository blocker's publish state is read from the blocker repository's manifest rather than
the registry because a registry 404 also means "this token may not see it".

A child stopped by `needs-human-review` goes on holding its lane because its uncommitted work is still
in that checkout.

The count is advisory rather than atomic: two sessions starting in the same instant can both read the
same free lane. What it closes is the window that actually occurs. The label is now claimed in
`lane:dispatch` before the child process starts, so a dispatched lane holds it from the launch onward —
not for the tens of minutes it took when the child's own `fullrun` had to reach its own apply first.
It is a guard that makes the invariant mechanical, not a mutex.

A listing that could not be read, or was cut short, answers `wait` because reading a failed read as
"nothing is running" is the one direction this guard may not fail in: that answer _starts_ work.

### Why a lane's review needs a brief and an attestation

`/code-review` is forked by the harness into the **session's** working directory, which during a lane
run is a different tree — usually the default branch. Reading that, the review finds nothing wrong and
the failure arrives as approval: the child counts the round as clean and commits a diff nobody read.
`pnpm josh review:brief` makes the path something no brief has to remember to carry, and the attestation
proves which checkout the review actually read. A clean round is therefore the case to check hardest.

### Why the lane branch is `<N>-lane` and never switched

`pnpm josh git` refuses to commit from a branch that is neither the default branch nor one sharing the
child's `<N>-` prefix (`scripts/git/git-branch.ts` → `has_same_issue_prefix`, `/^\d+-/`), so the issue
number leads the branch name. `lane-registry.ts` → `branch_issue` identifies a lane **by** that branch
name, so a switched lane drops out of `list_lanes()` — losing its seat, its listing and its isolation.

### Why lanes cost as well as buy throughput

Many lanes make the overlap between children real, and every overlap that becomes a conflict costs the
child that loses the race a resolution, a re-run gate and a review, and parks it outright under the
four conditions. That is why the throughput gain is reported only beside its merge-race cost.

### Why `lane:launch` folds the lane steps into one

`lane:launch` (joshuafolkken/kit#2162) folded four to six turns of the parent into one call. The
`--stash` lane installs twice because the pop brings in the `pnpm-lock.yaml` that `josh latest`
rewrote, which that child's gate must build against.

`run:hold`'s preflight is not asked in a lane because a fresh lane is clean by construction, the
preflight's `reclaim` arm (HEAD != default branch) is true of every lane, and its recovery
(`git switch <default>`) cannot run in a linked work tree.

The dispatch records where the child writes as it starts it, so "this lane records no path" is no longer
a state the hand-off has to except. The brief the child used to be handed was replaced by the
invocation itself.

### Why a committed child's lane is kept

A committed child's lane is kept because it is the cheapest resume, not because closing it is final.
`lane:close` follows the work-tree removal with `git branch -D <N>-lane`, and resume is a re-run of
`pnpm josh followup`, which reads the branch **locally** (a `git diff` against the merge base) — so with
no local branch the gate cannot be re-evaluated. Keeping the lane is worth a seat: the tree, the branch
and its `node_modules` are still there, and the resume is one command.

Closing it used to be unrecoverable. `pnpm josh lane:open <N>` now attaches to a `<N>-lane` that exists
locally and creates one from `origin/<N>-lane` where only the remote has it, so a lane closed after a
push is reopened rather than lost. Every after-commit park now keeps its lane, with no exception left in
the table.

A kept lane holding its seat is the price rather than an oversight. Seats are read back out of the live
work trees, so `lane:open` answers `full` rather than handing out ports twice. The optimism is
`epic:next`'s — it counts a parked child as having released its lane — and it costs one child offered
that cannot get a lane, which is visible and recoverable.

A `needs-human-review` stop retains that lane for the person; other lanes continue and free lanes
can take new children.

### Why CI concurrency is capped by the lane limit

Past a GitHub account's concurrency entitlement, jobs queue rather than fail, which could cancel out
what the lanes bought. `ci.yml`'s concurrency group is keyed on `${{ github.ref }}`, so N lanes on N
branches are N independent groups and no lane cancels another's run.

## `backlogrun` park

Rationale behind `.claude/skills/workflow-commands/backlogrun-park.md`.

### Why `needs-human-review` keeps its lane instead of parking

The stopped child's uncommitted work is the artifact a person has to look at. Its lane keeps its
hold, while its ended worker releases the execution place for other children.
Committing or opening a PR would change the artifact the person was asked to review.

The stop report and the Telegram name the lane directory because a person told to look at a working
tree and not told which one has been told nothing.

### Why a run spends no attention on a non-finding

`needs-decision` is kept to "a person has to choose" because a label a person has to clear for nothing
spends their attention and stalls the child; when in doubt the decision is therefore Tier A.

The same reasoning is why `in-progress` left on a closed issue is neither reported nor stripped: a
report is read as something that needs attention, so a run that lists non-findings is a run whose real
findings are harder to see.

## `backlogrun` progress and hand-off procedure

Rationale behind `.claude/skills/workflow-commands/backlogrun-progress.md`; the heartbeat's is in
"Progress watcher" above (joshuafolkken/kit#3172).

### Why a child's ending is read by `run:merge` alone

**Why the hand classification of `issue:state` was removed** (joshuafolkken/kit#3172). The procedure
used to have the parent read `pnpm josh issue:state <N>` and sort the answer itself — `CLOSED` merged,
open with `needs-decision` parked, open with `human_review: yes` stopped before its commit, anything
else failed. `pnpm josh run:merge` and `backlog:drive` compute exactly that from the same GitHub state
(plus the exit record that tells an outage from a failure), so the prose was a second copy of the
command's decision that could drift from it. The command is the single source; the procedure names it.

### Why a named epic's children run in lanes

**Why `--lanes` is the form to use.** A lane's branch is `<N>-lane`, which `pnpm josh git` commits from,
so a child handed a lane runs the whole `fullrun` procedure inside it.

### Why a child's ending is classified at once

**Why a `lane:await` wake skips the silent-unit window** (joshuafolkken/kit#2277). `lane:await` exits
only after the child's process has disappeared and stayed gone across its re-confirm delay, which is the
definitive end signal. A child that died reaching the API wrote its last line — an `API Error` — just
before it went, so a `run:liveness` poll would read that fresh output as `alive` and sit for the whole
30-minute silent-unit window before it ever said `stopped` (the measured 402- and 52-minute waits).
`lane:await` itself exists so the parent wakes at the actual completion rather than at the next
heartbeat interval (joshuafolkken/kit#2113).

**Why `issue:state` prints state, labels and `human_review` together.** Three outcomes — parked,
stopped before commit, failed — look alike from the parent, so one command prints all of them. The
`human_review:` line is read rather than `labels:` because GitHub keeps the spelling a label was created
with, so matching the lowercase string by eye drops the child into the failure branch. A failed child is
parked because parking is what stops the next `epic:next` from handing the same child straight back.

**Why `epic:next` is never asked in place of the GitHub read.** A child that did not finish still
carries `in-progress`, which `epic:next` classifies as waiting on time — the loop would poll to the
90-minute stale window and learn nothing.

**Why a merge is one composite call** (joshuafolkken/kit#2024). What was a reading turn and an acting
turn became one command; a turn whose whole content is one read, or one two-line progress report, is the
shape this collapses.

### Why the hand-off check is asked at every merge

**Why the cost is read off a line.** A session pays for every child it has already run, on every later
turn, because every turn re-reads the accumulated preamble. The threshold is passed explicitly so a run
cannot drift it by remembering it wrong.

**Why delegation does not excuse the check.** Most of a delegating parent's billed input is conversation
history rather than resident preamble, and the cost is not linear — n requests bill about n²/2, so a
condition that delays the first cut multiplies a cost rather than deferring it. `pnpm josh delegate
epic-child` is a static policy lookup answering `delegate` on every machine forever, so a gate built on
it never fires.

**Why an unmeasurable session is read as `over`.** Reading "could not measure" as "still cheap" is the
same mistake as reading an unreadable comment listing as "no findings".

**Why the check is asked immediately after the merge.** That is the only moment where the child's work
is all written down: the PR is merged, the working tree is clean on the default branch, and the epic's
state on GitHub is complete.

**Why a lane child reuses the measurement mid-implementation.** The pre-gate cut fires only once
implementation is done, so it never caps the thinking a child accumulates while implementing.

### Why lanes are handed over rather than drained

**Why the hand-over replaced the drain.** `epic:next --lanes` keeps the seats full, so a cut gated on an
idle pool that merely happened would read `over` at every merge and cut at none; the drain it replaced
cost the pool. Recording each lane's output path removes that cost, and is what makes the cut reachable:
the reference to where each unit writes lives in the lane, so a session that never dispatched the child
can poll it.

**Why `over` waits for nothing.** Nothing has to finish, because nothing is being abandoned: each child
is an operating-system process of its own (`pnpm josh lane:dispatch`).

**Why `capped` never wakes or hands off.** A wake over an un-handed-off record recovers as a crashed
owner into a fresh cold session — the churn the `MAX_CUTS` cap prevents (joshuafolkken/kit#2346).

**Why never assume idle.** A wrong cut abandons a child; a missed cut only costs tokens.

**Why the resumed session restarts the watcher by name.** The cut session's watcher exited with it.

**Why `run:liveness` reads the process trace from the command line.** The child's command line holds no
path, so a probe on the lane's directory never matches a live child; it matches `fullrun #<N>` and the
detached ship instead (joshuafolkken/kit#3400). The trace is the deciding input, because a log that has
stopped moving is a session thinking rather than one that died.

**Why the resumed parent does not finish carried-over merges first.** Each carried-over child runs its
own foreground `followup` in its own process, so finishing them one after another before a single new
lane opens would idle every free lane for no gain.

### Why state lives in records, not the conversation

**Why the counters are the carry record's.** Held in one place rather than counted twice, the
human-readable epic comment and the guard the run reads can never disagree. The consecutive-failure count
matters most: the stopped-unit section leans on it to notice the environment is at fault, and lost, a
run keeps feeding children into a broken environment and never reaches three. The
record survives a session cut and a compaction alike, so the counters the run's guards rest on are never
taken by the moment the context is dropped. This does not contradict "Nothing is carried in the
conversation": that is about the state a _next session_ needs, all of it on GitHub, while the record is
about _this_ run's own guards.

**Why the hand-off needs no new mechanism.** What the next session reads back is the same state a
resumed run has always used. A planned hand-off is strictly more certain than an interruption: an
interruption can land mid-child with a dirty tree and a stale `in-progress` label, and a hand-off cannot,
because it is only taken when a child has just closed.

**Why the completion summary comes from `run:report`.** Passing its output to `pnpm josh notify
--body-file` makes the summary a session shows and the message off-screen one text from one generator.
It renders by reusing `format_event`, the stream's own event formatter.

### Why the parent waits on classification, not a clock

**Why the parent sets no timer.** One tick per turn, at the largest context, is the cost `run:progress`
removed; the waiting numbers are floors between asks.

**Why the driver's own waits cost nothing.** The driver checks lane completion every five seconds and
makes a new backlog offer no sooner than one minute after the previous offer, except after collecting a
child — waits that cost no AI turns.

**Why the stale window is 90 minutes.** It is longer than any single child has taken.

**Why no bound is counted from the run's start.** A run whose children are still working has nothing
to be stopped for, and the 8 hours a run promises is the wait after its hands became free
("`backlogrun` steps" → "Why the idle watch lasts 8 hours from when the hands became free").

**Why a watch is polled at the same 180 seconds as a running batch.** The slower idle poll existed
because every ask billed the parent session's whole history; the loop is now a process
(`backlogrun-driver.md`), an ask spends no AI turn, and one interval is one number to keep true
(joshuafolkken/kit#3691). A child collected inside the interval is still asked about at once.

The figure is 180, not 60, because each ask spends REST core budget (joshuafolkken/kit#6718). The
issue reads that moved to GraphQL through the transport switch spend no REST core where GraphQL is
answered, but a session it refuses reads through REST, so the interval is sized for that one
(`prompts/collaboration-workflow/gh-rest.md` → "API コールを減らす").

Two cases ask sooner (joshuafolkken/kit#6788). The poll after a `run:add` asks at once. While no lane
runs and a named issue is left, the interval is 30 seconds: that stretch ends at the dispatch, and no
lane spends the allowance beside it (`backlog-budget.ts` → `IDLE_OFFER_INTERVAL_SECONDS`).

A new `auto-ok` issue asks sooner too (joshuafolkken/kit#7227). A free lane checks the listing's ETag
every 10 seconds, running or idle: a 304 spends no REST core, and only a first page holding an issue
number the previous read lacked, or an issue outside a lane whose labels changed, asks at once
(`backlog-budget.ts` → `LISTING_CHECK_INTERVAL_SECONDS`).

The numbers and labels, not the ETag, decide: a running lane's own comments and label edits change the ETag too; read as a change, they would ask
every 10 seconds instead of at the 180-second floor (joshuafolkken/kit#6718). An `in-progress` issue's
labels are left out for that reason, while a label taken off an issue already listed can make it ready
(joshuafolkken/kit#7507).

The 180 and 30 seconds stay the floor for what that ETag does not show: a blocker closed, a later page,
an epic.

**Why a silent unit is measured by unchanged output.** A working unit rewrites its transcript
continuously, so unchanged output — not the child's duration — is the signal.

**Why waiting is decided by `epic:next`, never by labels.** When kit's child has closed and app-kit's
child is waiting for the release to publish, there is no runnable child, nothing carries `in-progress`
and nothing carries `needs-decision` — a label-based reading calls that "done" and stops, in the one
moment it must wait.

## `backlogrun` recovery

Rationale behind `.claude/skills/workflow-commands/backlogrun-recovery.md`.

### Why liveness needs silence and no process together

Each trace alone has an innocent reading: a unit inside a long check writes nothing, and a unit only
reading has no check process. Together they do not.

Which way an error falls is the whole design. A live unit booked as stopped has its work killed; a
stopped one booked as alive only costs waiting. That is why a trace that could not be read answers
`undetermined` and never `stopped`, and why two `undetermined` answers in a row are treated as a fault
in the check rather than escalated.

### Why the poll routes through `run:merge`

The counting, the re-dispatch cap and the park all live in one place, so the poll cannot drift from
the return path (joshuafolkken/kit#2277). Counting the outage into its streak is what lets the cap
trip; skipping the count would re-dispatch into a dead API without bound. Reading the exit record from
the poll — not waiting for a unit that an API outage may never return — is what turns a 400-minute wait
into a same-run re-dispatch.

The `outage` classification came from joshuafolkken/kit#2240, and resuming the child's own session on
re-dispatch from joshuafolkken/kit#2317. An `abandoned` child is not silently retried because a retry
would re-run a half-written tree, and the consecutive-failure guard is the only thing that notices that
the environment rather than the children is at fault.

### Why a conflict is resolved in the lane rather than handed to a person

Nothing is at risk while the child resolves, because the work is already committed and pushed: the
pull request holds the branch, `git merge --abort` puts the tree back, and no step rewrites a pushed
commit. A rebase would rewrite pushed commits and need a force push, which this package denies — hence
merge, never rebase. A lost merge race is an ordinary outcome of running many lanes, so it is not
counted against the consecutive-failure guard.

Staying in the lane keeps the run clear of the reattach question, although `lane:open` can now reattach
to a pushed branch so a lane closed by mistake is recoverable.

Concluding with `pnpm josh git -y` is required because without it nothing changes on `origin`: GitHub
still returns `mergeStateStatus: DIRTY`, the merge step reports the same conflict, and condition 3 reads
that as a second one and parks the child for good. The distributed `.claude/settings.json` denies
`Bash(git commit*)` and `Bash(git add*)`, so the node script is the only sanctioned way.

The safeguard is the re-run verification, not who holds the pen. What is dangerous is unreviewed code
merging onto a branch whose review has converged, and that happens identically whichever hand did the
work — so routing the decision to a person does not address it, while re-running the gate and the review
does. In this repository routing it to a person does not even resolve it: the user does not read code,
so a code-level conflict handed over is a deferral rather than a decision.

## Verify UI

Rationale behind `.claude/skills/verify-ui/SKILL.md`.

### Why the skill reads as it does

**Why tests are not the look.** Unit and E2E tests stay green while spacing, layout and styling are
visibly broken, so the completion gate needs someone to look at the rendered result.

**Where the screenshot command came from.** `shot` shipped in app-kit 0.86.0
(joshuafolkken/app-kit#200); game-kit carries none yet. Either statement is true only of a version,
which is why `josh ui:shot` decides by the printed command list rather than by these facts, and the
skill names no candidate of its own.

**Why the E2E capture is a fallback, not a workaround.** A screenshot added to a Playwright spec is a
real capture and committed test code: it leaves the project with a screenshot the next run can take
again.

**Why no hand-rolled preview server.** Server lifecycle is what the toolkit command owns; an improvised
server driven from a throwaway script leaves a process running and nothing the next run can reuse.

**Why one invocation for every route.** A single invocation keeps the build and the preview server to
one start and one stop.

**Why `post_merge_check:` continues without a capture.** An issue filed with a post-merge check
already decided, at filing, that the look waits for the merge; a run that stops for it anyway parks
work the filer released (joshuafolkken/kit#8502 — three `run:board` theme issues parked this way).
The run reads the decision off `run:prep`'s answer line rather than the body, and still records the
look as unchecked, so nothing reports the gate closed.

**Why every image is opened.** The point of the gate is the look; a run that captures files without
opening them has done nothing the tests did not already do.
