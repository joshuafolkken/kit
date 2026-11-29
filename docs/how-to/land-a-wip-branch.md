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

## Check it worked

- The pull request is merged, and `git worktree list` and `git branch --list 'wip/*'` no longer show the work tree or the branch.

## Common failures

- `pnpm josh git` refuses with no release class → step 1.
- `pnpm josh followup` stops on a missing section → step 5.
- CI fails on `metrics` only → step 6.
