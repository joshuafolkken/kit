# Repository settings — `josh repo:apply`

What [`josh repo:apply`](./josh-commands-automation.md#josh-repoapply) compares, and what each line of its report means. The same report is printed by [`josh doctor`](./josh-commands.md#josh-doctor), `josh init` and `josh sync`, which never write.

## What is compared

The single definition is `scripts/repo/repo-definition.ts`:

- repository fields — merge methods, branch deletion, auto-merge
- security and analysis — secret scanning and push protection
- the security toggles — Dependabot alerts and security updates, private vulnerability reporting, code scanning default setup
- Actions permissions
- immutable releases
- the `main`, `release-tags` and `production` rulesets

Repository-specific fields — description, homepage, topics, default branch, visibility — are not part of it. This build only reads (`GET`); the writes come in later builds.

The required-checks list of the `main` ruleset comes from the distributed workflows, as in [`josh ruleset:check`](./josh-commands-automation.md#josh-rulesetcheck). When no ruleset named `main` requires checks, the one already requiring the default branch's checks is compared.

## What each line means

- **to add** / **to turn on** — what the additive `--apply` will write: a missing ruleset, rule or required check, or a setting that should be on.
- **to turn off** / **to change** — written only by `--enforce`; the additive mode keeps a stricter value the repository chose.
- **extra** — on the repository but not in the definition (another ruleset, a further required check, bypass actors). Kept and reported, even by `--enforce`.
- **skipped** — cannot hold here: a public-only feature on a private repository, or an item whose distributed artifact is absent (auto-merge without `dependabot-auto-merge.yml`, the `production` ruleset without `production.yml`).
- **plan-dependent** — a private repository's item that needs a public repository or a paid plan. The plan cannot be read, so whether it holds is only known at `--apply`.
- **unreadable** — the answer could not be read. Never taken as off.

## Exit code

`0` when nothing drifts — extra, skipped and plan-dependent items included. `1` on drift or anything unreadable.
