# Repository settings — `josh repo:apply`

What [`josh repo:apply`](./josh-commands-automation.md#josh-repoapply) compares, and what each line of its report means. The same report is printed by [`josh doctor`](./josh-commands.md#josh-doctor), `josh init` and `josh sync`, which never write.

## What is compared

The single definition is `scripts/repo/repo-definition.ts`:

- repository fields — merge methods, branch deletion, auto-merge
- Sponsorships — read and written through GraphQL, since REST does not expose it; the funding link comes from the owner's `.github` repository (`FUNDING.yml`)
- security and analysis — secret scanning and push protection
- the security toggles — Dependabot alerts and security updates, private vulnerability reporting, code scanning default setup
- Actions permissions
- immutable releases
- the `main`, `release-tags` and `production` rulesets

Repository-specific fields — description, homepage, topics, default branch, visibility — are not part of it.

The required-checks list of the `main` ruleset comes from the distributed workflows the repository has — a distributed workflow's check gates nothing until the repository requires it:

- `.github/workflows/ci.yml` — `Checks`, `Detect E2E`, `E2E`, `Secret Scan`, `Security Audit`
- `.github/workflows/sonar-qube.yml` — `SonarQube`
- `.github/workflows/pr-classification.yml` — `Release classification`

A workflow the repository does not have, or a same-named one without these jobs, contributes nothing. `E2E` is safe to require without an E2E suite: the job is skipped, and a skipped required check passes. When no ruleset named `main` requires checks, the one already requiring the default branch's checks is compared.

Require `SonarQube` only, never the SonarCloud app's own `SonarCloud Code Analysis`:

- A PR without a runtime change (a version-only release) skips the scan. The `SonarQube` job then passes as skipped.
- The app reports nothing, so its required check stays missing: the merge is blocked for good, with no failed check to see.
- Where the scan runs, the `SonarQube` job already waits for the Quality Gate.
- Fork PRs: [Quality Gate enforcement](../prompts/sonar-hotspot-handling.md#quality-gate-enforcement-ci-blocks-prs).

## What each line means

- **to add** / **to turn on** — what the additive `--apply` will write: a missing ruleset, rule or required check, or a setting that should be on.
- **to turn off** / **to change** — written only by `--enforce --apply`; the additive mode keeps a stricter value the repository chose. Bypass actors on kit's own rulesets (`main`, `release-tags`, `production`) are listed here with a ⚠: `--enforce` clears them, so admins can no longer push past the ruleset.
- **extra** — on the repository but not in the definition (another ruleset, a further required check or rule, classic branch protection). Kept and reported, even by `--enforce`.
  - ⚠ on `SonarCloud Code Analysis` beside kit's `SonarQube` — remove it from the ruleset by hand (why: above).
- **skipped** — cannot hold here: an item whose distributed artifact is absent (auto-merge without `dependabot-auto-merge.yml`, the `production` ruleset without `production.yml`). Nothing is skipped for what GitHub might refuse.
- **plan-dependent** — a private repository's item GitHub may refuse there (a public repository or a paid plan): not in place, or its read refused (403 / 404 / 422, or the field left out). The plan cannot be read, so `--apply` tries the write and reports its answer. One standing in for a turn-off or change carries `[--enforce only]`.
- **unreadable** — the answer could not be read (for example a 5xx or no answer). Never taken as off, never written.

## Writing — `--apply`

```bash
pnpm josh repo:apply --apply             # additive
pnpm josh repo:apply --enforce --apply   # match the definition
```

A repository-settings write is a person's step: an agent's `--apply` is refused by the `repo-admin` rule. The dry run stays open to everyone. The additive write also runs as the last step of `josh start` at a terminal (with `--yes` it prints `pnpm josh repo:apply --apply` instead) and of `josh theme:launch`.

- One request per endpoint, in definition order: repository fields in one `PATCH` (merge methods turn on and off together; each plan-dependent field alone), then Dependabot alerts → security updates → private vulnerability reporting, code scanning, Actions permissions, immutable releases, the rulesets.
- A ruleset is created by name when missing. An existing one keeps every rule and required check it holds: a `PUT` replaces `rules` wholesale, so the body is built from the rules as read.
- Afterwards everything is read back. Each write is reported as **applied**, **accepted** (code scanning setup runs asynchronously), **skipped (plan)** — refused with 403 / 404 / 422 on a plan-dependent item (GitHub's message follows the status), or accepted but read back unchanged — **skipped** (code scanning with an advanced CodeQL workflow, HTTP 409) or **failed**.
- A second run finds nothing to write and sends nothing.

## Exit code

`0` when nothing drifts — extra, skipped and plan-dependent items included. `1` on drift or anything unreadable. With `--apply`: `0` unless a write failed (a 403 on an admin endpoint, a 5xx, no answer) or the read-back is unreadable.
