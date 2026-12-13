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
- `pnpm test` failed 18 suites under `.claude/worktrees/agent-*/` ("Cannot read properties of
  undefined (reading 'config')", "Cannot find module '#scripts/…'") while every `src/` test passed →
  the test script excluded only `.josh/**`, so vitest collected the tests of agent worktrees the
  session's producers left, run against their own node_modules (an older kit tgz) → exclude
  `.claude/**` too (`pnpm pkg set scripts.test=…` in an older repository). Prevented by:
  `templates/theme/package.json.template`.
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
  …/vulnerability-alerts` first. Prevented by: `scripts/security/security-updates-logic.ts`
  (`enable_requests`), which `theme:launch` and `josh sync`'s printed command share.
- The ghost repository had vulnerability alerts, automated security fixes and auto-merge all off →
  a new repository takes the account's Code security defaults → once per GitHub account, the owner
  sets Settings → Code security → "Automatically enable for new repositories" on for the alerts and
  Dependabot items, self-hosted runners left off. Prevented by: `theme:launch` (its settings step)
  and `docs/board-theme-authoring.md` → "Publish to npm".
