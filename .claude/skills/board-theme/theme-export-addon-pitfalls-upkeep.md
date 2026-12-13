# Add-on upkeep pitfalls

Read when [the add-on session](theme-export-addon.md)'s step 4 fails, or an add-on repository made
by an older `theme:new` fails where a fresh one passes; the rest: [add-on
pitfalls](theme-export-addon-pitfalls.md). Each entry: symptom → cause → fix, and the step that now
prevents it. A new failure → add an entry here and fix that step in the same work.

## Step 4 and an older repository

- When D came, the add-on still had the kit devDependency `file:./.kit/kit-isac-export.tgz` and the
  peer `>=1.4010.0` → no step switched them to C's release → one line sets both to
  `>=1.<C minor>.0`. Prevented by: step 4, theme export D.
- C's kit release could not be installed for 3 days → the theme template's `pnpm-workspace.yaml`
  lacked the kit `minimumReleaseAgeExclude` entry → `theme:new` writes it; an older repository adds
  it by hand. Prevented by: `templates/theme/pnpm-workspace.yaml.template`, step 4.
- With that entry added by hand, step 4's `pnpm add` still failed: ERR_PNPM_NO_MATCHING_VERSION
  ("latest release … is 1.3954.0"), "Safe-chain: Some package versions were suppressed … minimum
  package age" → safe-chain reads `.aikido`, which listed only `vite` → add the kit line to
  `.aikido` too (`josh init` / `josh sync` mirror it). Prevented by: step 4.
- `pnpm test` failed 18 suites under `.claude/worktrees/agent-*/` ("Cannot read properties of
  undefined (reading 'config')", "Cannot find module '#scripts/…'") while every `src/` test passed →
  the test script excluded only `.josh/**`, so vitest collected the tests of agent worktrees the
  session's producers left, run against their own node_modules (an older kit tgz) → exclude
  `.claude/**` too, as step 4 does. Prevented by: `templates/theme/package.json.template`, step 4.
- `git status` showed `?? .claude/worktrees/` (an unclean tree for `pnpm publish`'s git checks at D)
  → kit hid its own through `.git/info/exclude`, which no kit command writes, and neither kit's
  common `.gitignore` template nor the theme's had the line → `pnpm josh sync` merges `.claude/worktrees/` into `.gitignore`.
  Prevented by: kit's `templates/gitignore` (`josh init` / `josh sync`), step 4.
- Pre-push `josh pre-push-unit` failed 10 suites under `.claude/worktrees/agent-*/` with the test
  script fixed → josh launches vitest itself, whose defaults (no vitest config) collect `.claude/`.
  Prevented by: `scripts/test/test-unit-guard.ts` (`WORKTREE_EXCLUDE_ARGUMENTS`).
- Add-on pushed with no `.github/` → `pnpm josh sync` right after `josh init` (`init` skips
  `.github/` without a GitHub `origin`: `scripts/init/init-ai-copy.ts`). Prevented by: setup step 4;
  an older repository, step 4.
