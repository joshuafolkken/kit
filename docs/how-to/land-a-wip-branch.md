# Land a wip branch by hand

## When to use it

A no-filing producer left its work on `wip/<name>` (checkpoints, see `prompts/collaboration-workflow/principles.md` → "consult-vs-execute"), and you, the owner, want to turn it into a merged pull request yourself.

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

A run that takes the branch in (`run:handoff --wip <name>`) repeats the gate and the review unless a verdict record matches its tree. Make the record only when the finish carries it (`prompts/collaboration-workflow/principles.md` → "consult-vs-execute"): `pnpm josh split:assess` answers `split`, and no total grew — in kit, `pnpm josh metrics --no-startup` (the gate's own metrics check) passes; a total that grew fails the whole-tree gate until its growth can be recorded on the branch. Otherwise hand the branch over unverified, and the run gates and reviews it once. In the producer's work tree:

1. Merge `main` into the branch. Fix, refactor, document and checkpoint until nothing is left to change. A run whose `main` has moved since gets another tree.
2. With `HEAD` at the tip of `wip/<name>` and nothing uncommitted, run `pnpm josh lint:related && pnpm josh test:related`, then `pnpm josh gate --whole-tree`. The gate and the brief both refuse without that pair's records for this tree.
3. Review that exact tree: `pnpm josh review:brief`, the review, `pnpm josh review:attest`. After a fix, checkpoint it and repeat steps 2 and 3 once, with `pnpm josh review:brief --round 2` as the brief: a bare one is round 1 again, and step 4 takes only the last brief's round. A fix made after the last review leaves no record to make.
4. Run `pnpm josh wip:verdict --record <name> --rounds <1|2> ["<finding>"...]`, each finding as `review:record` takes it, including the ones the review fixed. It rereads the records of steps 2 and 3 and refuses when one is missing or stale, or when a High or Medium is neither `fixed` nor `false-positive`. The record goes to the shared git directory, so every work tree of this clone reads it.

After taking the branch in, the run compares its own committed tree, verification inputs and branch name with the record, and prints one line:

- `wip verdict: reused tree <sha>`: it writes the issue's review record and the gate and review stamps, so an unchanged tree skips the gate and the review rounds. A check whose inputs changed runs again.
- `wip verdict: not reused — <reason>`: another tree, inputs or branch, a missing or broken record, a code brief already open in this work tree, or an issue that already has a review record. It gates and reviews as usual.
- `wip verdict: nothing to carry`: this work tree already has a carried or attested review.

A change made after the record, a merge of `main` included, leaves nothing for the run to take over. After the run printed `reused`, any change to the files, a move of the base, or an issue update it takes in makes it review again, and only the checks whose inputs did not change are still skipped.

The independent interaction review, E2E, CI, the attestation check and the pull request's `## 消えたテストの処置` / `## 実機証跡` sections are never skipped.

### The hand-off brief

- What must not change: the branch's behavior (rendering, sound, wording, document sentences) stays as the finished commit has it. Only behavior-preserving changes are allowed: adding or updating tests, formatting and function splits for lint, types and the quality limits, and merging `main`. A red test is fitted to the implementation; a finding that cannot pass without a behavior change stops and goes to a person.
- Acceptance: right after the take-in, before any edit, record the output (for a board theme, the golden replay); at the pull request it still matches.

## Check it worked

- The pull request is merged, and `git worktree list` and `git branch --list 'wip/*'` no longer show the work tree or the branch.

## Common failures

- `pnpm josh git` refuses with no release class → step 1.
- `pnpm josh followup` stops on a missing section → step 5.
- CI fails on `metrics` only → step 6.
