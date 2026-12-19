# Add-on upkeep pitfalls

Read when `josh theme:launch` (theme export D) fails, or an add-on repository made by an older
`theme:new` fails where a fresh one passes; the rest: [add-on
pitfalls](theme-export-addon-pitfalls.md). Each entry: symptom → cause → fix, and the step that now
prevents it. A new failure → add an entry here and fix that step in the same work.

## Kit's release and an older repository

- When D came, the add-on still had the kit devDependency `file:./.kit/kit-isac-export.tgz` and the
  peer `>=1.4010.0` → no step switched them to C's release → one line sets both to
  `>=1.<C minor>.0`. Prevented by: `theme:launch` (its kit release step).
- C's kit release could not be installed for 3 days → the theme template's `pnpm-workspace.yaml`
  lacked the kit `minimumReleaseAgeExclude` entry → `theme:new` writes it; an older repository adds
  it by hand before `theme:launch`. Prevented by: `templates/theme/pnpm-workspace.yaml.template`.
- With that entry added by hand, `pnpm add` still failed: ERR_PNPM_NO_MATCHING_VERSION
  ("latest release … is 1.3954.0"), "Safe-chain: Some package versions were suppressed … minimum
  package age" → safe-chain reads `.aikido`, which listed only `vite` → add the kit line under
  `safe-chain.npm.minimumPackageAgeExclusions` in `.aikido` too (`josh init` / `josh sync` mirror
  it). Prevented by: `josh start` in setup (runs `josh init`).
- `pnpm install --safe-chain-skip-minimum-package-age` still could not install it → the flag lifts
  only safe-chain's wait; pnpm's own `minimumReleaseAge: 4320` (72 h) still applies → both need the
  kit line: `minimumReleaseAgeExclude` and `.aikido`.
- An older repository whose kit lines were added by hand → keep them; nothing needs removing.
  `templates/theme/pnpm-workspace.yaml.template` carries the kit exclusion for good, and `josh init` /
  `josh sync` copy it into `.aikido` (`sync.ts` → `sync_release_window_mirrors`).
- `pnpm test` failed 18 suites under `.claude/worktrees/agent-*/` ("Cannot read properties of
  undefined (reading 'config')", "Cannot find module '#scripts/…'") while every `src/` test passed →
  the test script excluded only `.josh/**`, so vitest collected the tests of agent worktrees the
  session's producers left, run against their own node_modules (an older kit tgz) → exclude
  `.claude/**` too (`pnpm pkg set scripts.test=…` in an older repository). Prevented by:
  `templates/theme/package.json.template`.
- Ghost's commit failed 5 suites under `.josh/tmp/bash-revert/` → `test` was still `vitest run`
  (the `npm pkg set` had not applied) → read it back with `pnpm pkg get scripts.test`; it must
  exclude both `.josh/**` and `.claude/**`. Prevented by: `templates/theme/package.json.template`.
- After `josh init`, a commit on `main` is refused (lefthook `prevent-main-commit`) → commit on a
  branch without a number, such as `kit-init`: on `123-…` commit-msg demands Issue `#123`
  (`scripts/hooks/check-commit-message.ts` → `extract_issue_number`).
- Ghost's first push warned osv-scanner 2.3.5 is stale → an old machine-wide copy →
  `brew upgrade osv-scanner` (≥ 2.6.0). The stale josh-audit exclusion: joshuafolkken/josh-audit#14.
- `git status` showed `?? .claude/worktrees/` (an unclean tree for `pnpm publish`'s git checks at D)
  → kit hid its own through `.git/info/exclude`, which no kit command writes, and neither kit's
  common `.gitignore` template nor the theme's had the line → `pnpm josh sync` merges `.claude/worktrees/` into `.gitignore`.
  Prevented by: kit's `templates/gitignore` (`josh init` in setup's `josh start`).
- Pre-push `josh pre-push-unit` failed 10 suites under `.claude/worktrees/agent-*/` with the test
  script fixed → josh launches vitest itself, whose defaults (no vitest config) collect `.claude/`.
  Prevented by: `scripts/test/test-unit-guard.ts` (`WORKTREE_EXCLUDE_ARGUMENTS`).
- Add-on pushed with no `.github/` → `josh init` skips `.github/` without a GitHub `origin`
  (`scripts/init/init-ai-copy.ts`), and `josh start` initializes before it creates the repository →
  `pnpm josh sync`. Prevented by: `theme:launch` (its sync step, which also hands `publish.yml`).
- `gh api -X PUT repos/<o>/<r>/automated-security-fixes` failed with HTTP 422 "Vulnerability alerts
  must be enabled to configure automated security fixes." on a new repository → `PUT
  …/vulnerability-alerts` first. Prevented by: `scripts/repo/repo-definition.ts`
  (`DEPENDABOT_ENDPOINTS`, alerts first), the order `josh repo:apply` and `theme:launch` write in.
- The ghost repository had vulnerability alerts, automated security fixes and auto-merge all off →
  a new repository takes the account's Code security defaults; seen before `theme:launch` had its
  settings step. Prevented by: `theme:launch` (its settings step PUTs all three on every run). The
  account default (Settings → Code security → "Automatically enable for new repositories") is
  optional: it covers only a repository never launched, and the time between creation and launch.
- Trusted Publisher set on the npmjs.com form, yet `theme:launch` planned trust and `npm trust
  github` failed E409 "… already exists" → `npm trust list` needs browser 2FA, which npm skips (and
  fails) with stdout captured, so the plan read "not set". Prevented by:
  `scripts/theme/theme-launch-plan.ts` (`needs_trust`), `theme-launch-steps.ts` (`trust`).
- An add-on on an older kit cannot update itself: `josh adopt` stops at the registry migration
  ("Supply an exact target kit version"; "Verified pnpm version: 12.26.0" on a newer pinned pnpm),
  at the peer-floor or lockfile step (`exit timed out`), or with `aborted due to timeout` (a
  tarball check) → adopt runs from the installed kit: before 1.4030.0 it passes the tag `latest` to
  the migration and has no peer-floor raise; before 1.4046.0 it lacks `scripts/lib/timeouts.ts` →
  `DOWNLOAD_TIMEOUT_MS`; before 1.4099.0 it migrates a `theme:new` add-on, which has no `.npmrc`
  and installs kit from npm; before the tsx fix its tsx steps spawn `node_modules/.bin/tsx`, which
  an add-on lacks (ENOENT) → from the add-on root, `pnpm add -D
  --config.@joshuafolkken:registry=https://registry.npmjs.org/ @joshuafolkken/kit@latest && git
  stash -u && pnpm josh adopt` (the new kit migrates at the exact version if needed, installs,
  raises the peer floor, syncs, gates, opens the PR), then `pnpm josh followup "<title> #<N>"`,
  `git stash drop`, `pnpm josh release` ([`josh adopt`](../../../docs/josh-commands.md#josh-adopt)).
  Never chain `release` after `followup` with `&&`: followup's "Human merge required" exits 0 →
  expect it (the sync almost always changes `.github/`), merge the PR on GitHub, re-run the
  followup, then `release` ([sync](../../../docs/sync.md); magi PR #3 released nothing).
  `pnpm josh version --upgrade` fails at the same tsx step and upgrades the global kit too.
  Prevented by: `scripts/version/upgrade-shell-command.ts` → `needs_migration` skips a kit from npm
  (`scripts/registry-migration/npm-acquisition.ts` → `is_installed_from_npm`); the steps after the
  install run as `pnpm josh version:peer-floor <package>` / `pnpm josh version:gh-packages` in the
  tree it left, `scripts/version/peer-floor-raise.ts`.
