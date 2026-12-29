# Land a wip branch by hand

## When to use it

A no-filing producer left its work on `wip/<name>` (checkpoints, see `prompts/collaboration-workflow/no-filing.md` → "work-branches"), and you, the owner, want to turn it into a merged pull request yourself.

Do not do this in the main checkout (the root). A running `backlogrun` pulls into the root after every merge, so `main` moves under you, and `pnpm josh git` run there switches the root onto the new `<N>-…` branch. Use a work tree of your own.

## Steps

1. Prepare an Issue and give it a release class: `pnpm josh issue:release-class <N> <label>`. Without one the pre-check of `pnpm josh git` refuses.
2. Create a work tree outside the root, on a branch named `<N>-<title slug>` (the same form `pnpm josh git` builds from a title): `git worktree add -b <N>-<slug> <dir> main`. A branch starting with `<N>-` is committed on in place.
3. In that work tree run `git merge --squash wip/<name>`, then `pnpm install`.
4. Run `pnpm josh lint:related && pnpm josh test:related`, then `pnpm josh gate`, then the pre-commit review (`pnpm josh review:brief`).
5. Write the pull request body in a file with a `## 消えたテストの処置` section (the line `test:related` prints) and a `## 実機証跡` section. `pnpm josh git` does not stop on them, but `pnpm josh followup` does.
6. Run `pnpm josh metrics`. If it reports growth, record it with `--accept --reason` before the commit. The six checks of `pnpm josh gate` do not include it, so CI (Static Checks (rest)) is the first to turn red otherwise.
7. Commit and open the pull request: `pnpm josh git -y "<title> #<N>" --body-file <file>`. Then run [`pnpm josh followup "<title> #<N>"`](../josh-commands-automation.md#josh-followup): it waits for CI and merges by default.
8. Clean up: remove the work tree (`git worktree remove <dir>`), the `<N>-…` branch and `wip/<name>`.

## Hand the branch to a run

A run that takes the branch in (`run:handoff --wip <name>`) repeats the gate and the review unless a verdict record matches its tree. Every finish makes that record (`prompts/collaboration-workflow/no-filing.md` → "finish"). A total that grew — in kit, `pnpm josh metrics --no-startup` (the gate's own metrics check) fails — is recorded on the branch (step 2) and carries. The check measures the checkout it runs in: run it in the one that holds the branch (the producer's work tree, `HEAD` at the tip of `wip/<name>`), and do not use a result from an unchanged `main`. Hand the branch to the run right after the record: a `main` that moves before the take-in (likely while `pnpm josh lane:limit` shows lanes running) is carried only as described below. In the producer's work tree:

1. Merge the session's other `wip/<name>` branches into the branch (every one but the exceptions in `prompts/collaboration-workflow/no-filing.md` → "work-branches"), and install its dependencies; step 3 merges `main` in. Fix, refactor and document until nothing is left to change. A run whose `main` has moved since gets another tree.
   - The install is `pnpm install --frozen-lockfile` as a whole command: a producer's with a `cd`, chain, pipe or redirect is refused. Without it, `test:related`, `metrics` and `build` fail in a fresh work tree.
2. A total grew (`pnpm josh metrics --totals-only` fails) and step 1 removed what it could → checkpoint and run `pnpm josh wip:finish <name> --accept-metrics "<why>"`: it records the growth in `.josh/metrics-accepted/wip-<name>.json` and its checkpoint stage commits it, before step 4. The finish report states the totals line and the reason.
   - That record is a ceiling, as an issue's is: growth at or below it passes; growth past it, after a merge of `main` or a review fix too, fails until a new `--accept` raises it.
   - The run that takes the branch in keeps the file's name; there, growth past it needs a new `--accept` under the issue number. Lane workers still record their own growth.
3. Run `pnpm josh wip:finish <name>` (after step 1's install, which it needs to run): `pnpm josh main:merge` (it installs a lockfile it brings in), step 2's totals check, `pnpm josh check:related` and the checkpoint in one call, stopping at the first refusal with the action after it. Taking `main` in is the rule, so nobody is asked for it; a producer never runs `main:merge` on its own. This round: `pnpm josh wip:finish <name> [--after-go] [--round <n>]` only — no separate `lint:related`, `test:related` or `gate` run. Report the build and wait for the owner's go. Skip the wait only when the owner said no confirmation is needed (`prompts/collaboration-workflow/no-filing.md` → "finish"): `--no-confirm` runs steps 3 and 4 in one call.
4. With `HEAD` at the tip of `wip/<name>` (step 3's merge in) and nothing uncommitted, run `pnpm josh wip:finish <name> --after-go`: `pnpm josh lane:limit`, `pnpm josh gate --whole-tree`, `pnpm josh review:selfcheck` (the first stage of the run's `run:chain`) and step 5's `review:brief`. The gate and the brief both refuse without step 3's related-check records for this tree.
   - A red selfcheck does not go on to step 6: fix it. A q2 false positive → `pnpm josh review:selfcheck --dismiss <path>:<line>=<reason>`, then rerun; the dismissal is recorded and the rerun honours it while the file is unchanged. The record is keyed by the branch checked out in that work tree (its issue number if the name has one), so a successor producer's new work tree dismisses again.
5. Review that exact tree: `review:brief` (run by step 4), the review, `review:attest`. A producer reports the brief and leaves the review and its attest to the main line, which sends the findings back. After a fix, checkpoint and at once, without waiting for the owner's go, repeat steps 2 to 5 with the next round, `pnpm josh wip:finish <name> --no-confirm --round 2` and after each later fix `--round <n+1>`, up to the cap (`prompts/review.md` → "Review round cap"), and report the fix with its result; the round takes `review:brief --round <n>` as the brief: a bare one is round 1 again, and step 6 takes only the last brief's round. A fix made after the last review leaves no record to make: past the cap, another review of the cap's round is the owner's call; without it, revert the fix and record its finding `dropped` (a Low only).
   - The change touches `scripts/run/`, `scripts/lane/`, `scripts/backlog/` or `scripts/hooks/` in kit → after the last code brief, also run the interaction review: `pnpm josh review:brief --interaction`, its reviewer with `pnpm josh review:submit --interaction`, and attest it.
   - Order: code brief and its attest, then interaction brief and its attest. The interaction slot is recorded by step 6's `wip:verdict --interaction`, not `review:record --from-slot`.
   - Run the two briefs one after the other on the same tree, never at once: a code brief drops the interaction brief's attest target (`/tmp/josh-review-interaction-target-*.json`) and its nonce, so an interaction brief started beside it fails its `review:attest`.
6. Run `pnpm josh wip:verdict --record <name> --rounds <n> [--interaction <n>=<disposition>...] ["<finding>"...]`, each finding as `review:record` takes it, including the ones the review fixed; `--interaction` disposes of the interaction review's submitted findings as `review:record --from-slot` does (a Low needs its own `<n>=<disposition>`, `dropped` for one left to the PR-body note; an unmarked High or Medium is `fixed`). A later interaction pass replaces the slot, so `--interaction` disposes only of the last pass's findings; give an earlier pass's fixed finding as a plain `"<finding>"`. It rereads the records of steps 4 and 5 and refuses when one is missing or stale, when the branch does not contain the freshly fetched `origin/main` (main moved after the last brief: run the bare `pnpm josh wip:finish <name>`, then `pnpm josh gate --whole-tree`, then record), when a `main` merge after the attested brief touched the branch's change (main changed a file that reads it or a file the branch also changed, or the branch was edited after the merge: review again), when the change needs the interaction review and none was attested after the last code brief, or when a High or Medium is neither `fixed` nor `false-positive`. Past the cap such a finding is fixed on the owner's go for another review of the cap's round (`prompts/review.md` → "Review round cap"), or recorded `false-positive` only when it is factually wrong; `filed` and `dropped` are for Lows (`prompts/review.md` → "Three-way disposition after the cap"). The record goes to the shared git directory, so every work tree of this clone reads it, together with the base and the file map of its tree.
   - A review again after a `main` merge takes a new code brief, which voids the interaction attest (step 5): run the interaction review again after it, whatever the merge moved. Where the code review stands, the interaction review is due again only when the merge moved run tooling and its brief was taken before the merge; one taken on the merged head counts.

`run:handoff <keyword> new` refuses a brief that names an unlanded `wip/<name>` without `--wip` or `--held`. A landing Issue filed without the `- 取り込むブランチ:` row adopts nothing: write it with `pnpm josh issue:wip <N> --wip <name>` (`docs/josh-commands-backlog.md` → `josh issue:wip`) before the run.

After taking the branch in, the run compares its own committed tree, verification inputs and branch name with the record, and prints one line:

- `wip verdict: reused tree <sha>`: it writes the issue's review record and the gate and review stamps, so an unchanged tree skips the gate and the review rounds. A check whose inputs changed runs again.
- `wip verdict: not reused — <reason>`: another tree, inputs or branch, a missing or broken record, a code brief already open in this work tree, or an issue that already has a review record. It gates and reviews as usual.
- `wip verdict: nothing to carry`: this work tree already has a carried or attested review.
- `wip verdict: reused the interaction review of tree <sha>`: the record carries an interaction review, and the run writes it as the issue's `ri:` line when the issue has none.
- `wip verdict: interaction review not reused — main moved <paths>`: a `main` merge after the record moved the run tooling; the run brings the interaction review again.

If an unanswered round-1 code brief replaced a carried review, run `pnpm josh run:entry <N>` again. While the tree and base still match, it carries the review again and leaves the issue's review record as it is.

An entry that resumes a cut carries nothing. After `resume-impl`, run it again. After a pre-gate cut, the process that resumed it runs `pnpm josh run:cut --end` first.

A merge of `main` after the record is carried when the record has a base: the run re-runs only the checks whose inputs the merge touched and prints the skipped ones, and the review stands unless the merge moved a file that reads the branch's change. The skipped checks also go to the pull request body under `## wip verdict`. A record without a base matches only its exact tree. When the review does not stand but the base has not moved, `pnpm josh review:brief` scopes the brief to the change since the recorded tree; a review that fell because a `main` merge moved the base is read as the whole change.

Any other change made after the record leaves nothing for the run to take over. After the run printed `reused`, any change to the files, a move of the base, or an issue update it takes in makes it review again, and only the checks whose inputs did not change are still skipped.

While the reused review stands, `pnpm josh run:chain <N>` and `pnpm josh run:review` open no code brief, and no interaction brief once the carried interaction review is recorded.

E2E, CI, the attestation check and the pull request's `## 消えたテストの処置` / `## 実機証跡` sections are never skipped.

### The hand-off brief

- What must not change: the branch's behavior (rendering, sound, wording, document sentences) stays as the finished commit has it.
- Behavior-preserving fixes are Tier A: comments, formatting, following a type, updating a test, rewrites for lint and the quality limits — those that follow a `main` merge or a dependency update too. The run makes them without asking and logs them on the Issue. A red test is fitted to the implementation.
- The run hands back to a person only for a fix that changes the taken-in behavior (rendering, sound, wording, output), a hand edit of a protected pin (`overrides`, `devEngines`), a version pinned back, or a check weakened or skipped.
- Acceptance: right after the take-in, before any edit, record the output (for a board theme, the golden replay); at the pull request it still matches.
- Things to fix later go in neither the acceptance nor "What must not change"; list them in the reply (`prompts/collaboration-workflow/no-filing.md` → "finish").

## Check it worked

- The pull request is merged, and `git worktree list` and `git branch --list 'wip/*'` no longer show the work tree or the branch.

## Common failures

- `pnpm josh git` refuses with no release class → step 1.
- `pnpm josh followup` stops on a missing section → step 5.
- CI fails on `metrics` only → step 6.
