# `josh sync` — rationale

Rationale behind `docs/sync.md`.

## The skills ship as a plugin

**The distributed skills ship as the `kit` Claude Code plugin, not as copies
(joshuafolkken/kit#1879).** `.claude/settings.json` is still distributed because it
carries the `permissions.deny` rules a plugin cannot provide; it also declares the `kit` marketplace
and enables the plugin, so in a trusted workspace nothing needs installing. `josh sync` removes a
stale copied skill directory only when its content still matches the shipment, and keeps — with a
warning — one the consumer edited or authored. A retired skill has no package source left to compare
against, so its leftover copy is matched against the recorded hash of its last distributed content
instead: an untouched copy is removed, an edited one is kept with a warning.

## The merge of .claude/settings.json

**`josh sync` replaces kit's entries in `.claude/settings.json` and keeps the project's own
(joshuafolkken/kit#3728).** It used to write the distributed file over the project's, on the
assumption that a project's own settings belong in `.claude/settings.local.json`. That file is
personal and normally uncommitted, so a team had nowhere to keep a shared hook or permission, and a
sync deleted one without saying so.

- **A kit hook is told by the shape of its command, not by a list of names.** Every distributed hook
  runs through `scripts/hooks/run-hook.sh`, so the launcher — in kit's form and in the form rebased
  onto the installed package — identifies it, and a hook kit retires later is removed by the same
  test with nothing to maintain. The shapes are held beside the rewrite that produces them
  (`scripts/init/hook-command-rewrite.ts`), so the two cannot drift.
- **The installed `dist/josh.js` dispatcher counts as kit's too.** The releases from 2026-09-13
  (joshuafolkken/kit#1930) until the launcher (2026-10-05) rebased `pnpm josh <command>` onto it;
  left alone, a project upgrading from one would run each guard twice.
- **So do six exact `pnpm josh <command>` hooks.** Before joshuafolkken/kit#1930 nothing was rebased,
  and a consumer received `audit:provision`, `batch:guard`, `format:edited`, `investigation:guard`,
  `rule:guard` and `session:lang` in that form. `pnpm josh <command>` is also how a project writes
  its own hook, so the form alone proves nothing and only those whole commands are matched. Removing
  one costs a project nothing even where it wrote the line itself: kit still delivers all six through
  the launcher, and the leftover would run a counting guard or the formatter a second time. The list
  is closed history, not something to maintain.
- **A withdrawn permission has to be named.** A merge cannot tell an entry kit stopped shipping from
  one the project added, so without a list a `deny` kit relaxes or an `allow` kit revokes would stay
  in every existing project and the sync would report `unchanged`. `WITHDRAWN_KIT_PERMISSIONS`
  (`scripts/sync/claude-settings-merge.ts`) holds them: withdrawing an entry means removing it from
  `.claude/settings.json` and adding it there. An entry inside an object (`env`, `enabledPlugins`)
  has no such list and stays; `docs/sync.md` says so.
- **A project's choice wins for `statusLine`, `model` and `modelSettings`.** They are preferences,
  not guardrails: a status line is a display choice, and the model default and auto-compact window
  (joshuafolkken/kit#9531, a weekly-limit measure) are a cost choice. Project settings outrank the
  `model` that `/model` writes back to user settings, so shipping `opus` there makes that write-back
  harmless. The keys sit in one list, `CONSUMER_OWNED_MERGES`; `modelSettings` is create-only per
  model id and per setting through init's `missing_entries` / `merge_owned_entries`. No record of
  the previous distributed value is kept, so a distributed value cannot be told from the project's
  own and a later kit default does not replace it — accepted for preferences.
- **The older `echo` reminder hooks are not matched.** Nothing in an `echo` distinguishes kit's from
  a project's, and deleting a project's hook is the worse error, so a leftover one stays and
  `docs/sync.md` says so.
- **kit's `deny` entries cannot be removed in the project file.** They guard the verification gate;
  a project that needs one gone raises it with kit instead of editing it out locally.
- **No warning or backup before the write.** Nothing of the project's is lost from a file that
  parses as JSON, so there is nothing to warn about; one that does not parse is replaced as it
  always was (`docs/sync.md`). `--force` remains the plain replacement, as it is for
  `pnpm-workspace.yaml`.
- **`.codex/hooks.json` stays overwritten.** It is generated from kit's own settings file, so a
  project's hooks never reach it; carrying them across is a separate change.

## Dependabot: the github-actions backstop and npm version updates

**GitHub Actions workflows are single-sourced by the kit.** Every consumer-facing workflow is
overwritten on each `josh sync`, so action SHA pins are bumped once — by kit's own `github-actions`
Dependabot — and propagated to every consumer. The distributed `github-actions` entry stays as a
backstop for workflows a consumer adds; in synced workflows it finds nothing to bump.

kit groups its own `github-actions` minor and patch bumps into one pull request (joshuafolkken/kit#4148):

- auto-merge merges with the `GITHUB_TOKEN` that armed it, which may not write workflow files;
- of two bumps to one workflow, the second merge writes content its head lacks, so GitHub withdraws it;
- consumers receive the ungrouped `templates/dependabot.yml`, because their auto-merge holds a whole
  PR touching an upstream-managed workflow, consumer-owned bumps included.

**The `npm` entry opens no routine version-update PRs** (joshuafolkken/kit#803). It sets
`open-pull-requests-limit: 0`, because `josh latest` already bumps npm dependencies at the start of
every `fullrun` / `halfrun` / `backlogrun`, and weekly Dependabot PRs would only duplicate it at the
cost of a CI run each. Security update pull requests "are not subject to this limit and do not count
toward it", so an advisory still opens an npm PR — provided Dependabot security updates are enabled.

**`josh init`, `josh sync` and `josh doctor` therefore report that setting.** With it off a consumer
receives no npm PRs at all, and the absence of a PR is indistinguishable from the absence of an
advisory. All three print the repository-settings report of
[`josh repo:apply`](../repo-settings.md), which holds Dependabot alerts and security updates among
the rest, and none of them writes. `sync` always reports, because it always writes the file; `init`
reports on a GitHub repository and `doctor` only where kit's distributed files are present, since it
is often run outside any consumer. An unreadable answer is reported as `unreadable`, never as off — a
404 or a token without the scope is not evidence — and never fails the command. The write is a
person's step: `josh start` at a terminal and `josh theme:launch` apply the additive settings as
their last step; `josh start --yes` / `--dry-run` print `pnpm josh repo:apply --apply` instead.

## The auto-merge workflow and what it never merges

**The workflow that merges the github-actions PRs is distributed too** (joshuafolkken/kit#834).
Without `.github/workflows/dependabot-auto-merge.yml` a consumer receives the machinery that _opens_
Dependabot pull requests and none that _closes_ them, so bumps sit green, mergeable and unmerged. It
merges `github-actions` **patch and minor** bumps only, and never an npm bump: the only npm pull
request that reaches it is a security advisory, which a human should read.

**It merges a bump only in a workflow the consumer owns.** A bump to a workflow an upstream package
distributes is left open, because the next `josh sync` rewrites those pins regardless. Merging it
would loop — Dependabot bumps the pin, the workflow merges it, `josh sync` writes it back, Dependabot
proposes it again — with a full CI run each round. Those pins are maintained at the source.

## The managed-workflow stamp

**Each distributed workflow says so itself, rather than appearing on a list**
(joshuafolkken/kit#844). Every workflow this package writes into a consumer gets a two-line header
naming the package that wrote it:

```yaml
# josh-managed-workflow: @joshuafolkken/kit
# Overwritten on every sync of that package. Edit it there, not here.
```

The auto-merge workflow reads each changed workflow at the pull request's head and looks for that
header on the first line, so "will an upstream package overwrite this?" is answered by the file being
asked about. **A list can only speak for the package that holds it, and some kit consumers are
distribution packages themselves**: app-kit copies files into _its_ consumers, some _derived_ from
kit's own, so two packages can manage the same path and whichever `sync` ran last decides its
contents. kit cannot know at its own write time what app-kit distributes, but a stamp written by the
package that overwrites the file needs no such knowledge, and any number of tiers can each stamp
their own output. Because a derived tier overlays the base, the base syncs first and the overlay
after it — the reverse would write kit's original over the overlay on every run.

The stamp is applied by the same write-time transform that resolves the action pins, so no file or
renamed mapping arrives without it. The directory copy bypasses the transform, and a kit unit test
holds its workflow entries to an empty list. Local composite actions a distributed workflow calls
(`.github/actions/*`) are stamped too, since the distributed `dependabot.yml` bumps them.
`deploy-vps.yml` is patched by sync but written directly, so it is never stamped and a bump to its
own pins still merges — a property of how the file is written. `josh init` leaves an existing file
unstamped, because it may be the consumer's own and a false ownership header would hold every bump
to it back; it warns instead that the auto-merge workflow will read the file as consumer-owned.

**A package built on kit stamps its own files through the same helper**, exported as
`@joshuafolkken/kit/managed-marker` (`managed_marker_logic.apply_marker_for_destination`, given the
distributor's own package name). A second implementation that spelled the token differently or
stacked a duplicate would silently break the check, which matches the token rather than any package
name.

Two failure modes are decided on the safe side. A changed workflow that cannot be read at the head
fails the step rather than being answered; no output lands on the same side as "managed", but
visibly. And the narrowing to workflow paths happens inside the `--jq` query rather than through
`grep`: without `pipefail` a `gh` failure inside the pipeline is masked by grep's status, and the
old check conflated grep's 1 ("no match") with its 2 ("could not look") — one of which means
"merge it".

## Arming and withdrawing auto-merge

**The decision is made once, and one step makes the pull request match it** (joshuafolkken/kit#845).
`gh pr merge --auto` outlives the run that set it, so not arming is not the same as undoing an
earlier arm. Two steps would need exactly complementary conditions with nothing enforcing it; one
step takes both directions from two declarations. `MAY_ARM` asks whether this **run** is entitled
to decide — the actor is Dependabot and the diff holds no upstream-managed workflow.
`SHOULD_BE_ARMED` asks whether this **bump** qualifies: `MAY_ARM` verbatim plus the `github_actions`
ecosystem and a patch or minor update — a unit test holds that containment, so the two cannot drift.
They stay **expressions** so kit's tests evaluate the very same string with GitHub's engine over a
matrix of actor, upstream-managed, ecosystem and semver level; moved into shell, every guard would
decay into a substring match.

**The withdrawal keys on entitlement, not qualification.** A bump that merely does not qualify — an
advisory, a major — is left alone on an entitled run: a maintainer who armed it by hand decided so.
An arm the run is not entitled to is withdrawn even when a human made it, because a push nobody
reviewed is not made reviewed by who armed it earlier. The step reads the current state first, since
`--disable-auto` errors on a pull request with nothing to disable.

**A step that could not answer publishes no outputs, and the chain that names it goes false.** A
failed upstream-managed check costs the run its entitlement, so an arm it finds is taken back, and
fails its step loudly, since a guess there would let an unreviewed bump merge silently. A failed
metadata step costs only qualification: nothing is armed, an earlier verified arm is left alone, and
the open pull requests piling up announce it. `dependabot/fetch-metadata` runs with
`continue-on-error: true` (it fails whenever a maintainer amended or rebased the bump), and the
reconciling step carries `if: '!cancelled()'` so either failure still reaches it.

**The two directions are not equally dangerous.** Failing to arm leaves the bump open for a human;
failing to withdraw leaves an auto-merge armed on an unreviewed diff, and a non-required check cannot
hold the merge back. So the state read and `--disable-auto` retry with a widening delay, while **the
arming call does not retry**. When the state cannot be read, the withdrawal is attempted anyway and
arming refuses. Only the arming call carries `--match-head-commit`, which GitHub receives as
`expectedHeadOid` and uses to refuse an arm if the branch moved since the run decided; a stale
withdrawal costs at most a re-arm on the next run.

When the withdrawal still fails, the run **comments on the pull request** (joshuafolkken/kit#846),
where someone looking at the merged pull request will find it. A marker naming the head and what was
established keeps a re-run from repeating it without new information, and a final state read keeps
it quiet when nothing is armed after all. A stray notice during an outage is the deliberate side of
the trade against an unreviewed merge in silence.

**One run at a time per pull request.** Without a `concurrency` group, a run overtaken by a
force-push that added an upstream-managed workflow could arm after the newer run reconciled, with
nothing left to undo it. Both copies declare `group: ${{ github.workflow }}-${{ github.ref }}` with
`cancel-in-progress: true`; `github.ref` is the pull request's merge ref, so one bump never waits on
another's. `ci.yml`'s sha-per-`push` clause never fires here, and copied without its
`github.event_name == 'push'` guard it would give each push its own group and cancel nothing. kit's
**own** copy has no upstream-managed exclusion and so nothing to withdraw: there
`.github/workflows/*` is the source of truth. It still arms with `--match-head-commit`, so a run
whose branch moved before its arming refuses to arm; a push after the arming leaves auto-merge on
(joshuafolkken/kit#4654).

## The Allow auto-merge prerequisite

**`josh init`, `josh sync` and `josh doctor` report that workflow's prerequisite too.**
`gh pr merge --auto` fails with `Auto-merge is not allowed for this repository` unless the
repository's **Allow auto-merge** setting is on, and it is off by default. The same
repository-settings report carries it: `allow_auto_merge` is read from the whole
`GET /repos/{owner}/{repo}` object — a `--jq` projection cannot tell `false` from a field a non-admin
token never receives — and an unreadable answer stays `unreadable`. Without
`dependabot-auto-merge.yml` the item is reported as skipped. The setting is outward-facing and needs
admin scope, so only the person's write turns it on (`josh repo:apply --apply`, or `josh start` at a
terminal and `josh theme:launch`); `josh doctor --fix` does not.

## Action pins are resolved at write time

**Pins are resolved when the file is written, not read from the template** (joshuafolkken/kit#747).
Every workflow `josh init` and `josh sync` write passes through
`workflow_pin_logic.apply_pins_for_destination`, which takes each `uses:` ref from kit's own
`.github/workflows/*`. Dependabot can only scan `.github/workflows/**` and a root `action.yml`, so it
never updates `templates/workflows/*`; resolving at write time keeps that blind spot from reaching
consumers.

## The deny list in .claude/settings.json

**`.claude/settings.json` denies the commands the prompts forbid most often** (joshuafolkken/kit#850).
Prose is only honored while it is being read, so staging, committing and merging are denied
mechanically, in both their `gh`/`git` and REST spellings, along with force pushes and branch
deletion:

```json
"Bash(git add*)", "Bash(git stage*)", "Bash(git rm*)", "Bash(git mv*)",
"Bash(git reset*)", "Bash(git restore --staged*)", "Bash(git restore -S*)",
"Bash(git commit*)", "Bash(gh pr merge*)",
"Bash(gh api *pulls/*/merge*)", "Bash(gh api graphql*mergePullRequest*)",
"Bash(git push *--force*)", "Bash(git push * -f)", "Bash(git push * -f *)",
"Bash(git push * +*)", "Bash(git push *--delete*)", "Bash(git push -d*)",
"Bash(git push * -d)", "Bash(git push * -d *)", "Bash(git branch -d*)",
"Bash(git branch -D*)", "Bash(git branch --delete*)",
"Bash(gh api *DELETE*git/refs/heads/*)", "Bash(gh api *git/refs/heads/*DELETE*)"
```

The merge entries match the **path**, not the method, because `-X PUT` may come before or after it;
a `GET` of that path is refused too, and merge state is read from `pulls/{N}` instead. **Each flag
git spells two ways is denied both ways, in both positions**, plus `+<ref>`, which force-updates with
no flag. The short flags carry a leading space so a branch whose name ends in `-f` can still be
pushed. A grouped short flag (`git push -uf origin main`) still gets through: the glob cannot say
"inside the first token", and every pattern that catches it also catches an ordinary push.

**A rule cannot match a literal `:`.** Measured against the running harness, an entry containing
`:` matches nothing — the character is rule grammar. So `git push origin :branch` cannot be denied
and is left to the prose rule, and `claude-settings.test.ts` fails a colon entry that would ship as a
guard never in force.

**No josh step is affected.** `pnpm josh git` and `pnpm josh followup` run git and gh inside node
scripts, so the Bash matcher only ever sees the `pnpm josh …` wrapper, and no josh step deletes a
branch or force-pushes. `git commit` is denied whole because `-a` and `-m` are the fallbacks a
refused `git add` pushes toward; an environment assignment ahead of it does not escape the matcher.
`git rm` is denied whole because `--cached` alone would let `-r --cached` through.
`git restore <path>` stays open as the documented undo for a deletion — unblocked, not endorsed.

**It is a guardrail, not a sandbox.** Prefix patterns leave plenty reachable (`git -C . add .`,
`git update-index`, `git apply --cached`, `git merge`, `git stash`, …), and closing them all would
mean denying `git` and its read-only inspection with it. The deny stops the habitual form;
`CLAUDE.md` stays the authority, and a command being let through is not permission. An explicit
staging request is blocked for the agent too — deliberately; the user runs it in their own terminal.

## Human review before merging workflow changes

Agents may edit `.github/workflows/**` and open a pull request (joshuafolkken/kit#6223).
A `pull_request` run executes the branch's own workflow files, so a rewritten workflow can turn a
required check green.

`followup` therefore refuses to merge a pull request that changes a workflow,
even when CI is green. A person reads the diff on GitHub and merges it; this merge-side check
addresses the concern in joshuafolkken/kit#6067.

The former file-tool denies and lane-child write guard are removed. `josh sync` also removes the
retired deny entries from existing consumer settings, so the next sync opens workflow editing there.

## The Bash output cap

**The same file caps what one command's output contributes to the context.** Its `env` block sets
`BASH_MAX_OUTPUT_LENGTH`, which Claude Code applies by middle-truncating a longer result, so the
limit sits in the harness rather than in an agent's judgement. The 30,000-character default never
fired on a measured result, which is why the distributed value is lower;
`prompts/collaboration-workflow/output-bounds.md` holds the value and its measurement, and
`scripts/lib/bash-output-cap.test.ts` fails a value that would not fire.

## The Artifact tool is switched off in kit only

**kit's own `.claude/settings.json` sets `"enableArtifact": false` (joshuafolkken/kit#3140)**,
because the Artifact tool adds roughly 12k tokens to every API call of an interactive session.
`"disableClaudeAiConnectors": true` saved nothing there, so it is not set.

**The key is kit-only because it cannot be undone below the layer that sets it.** Claude Code
switches the tool off when any settings layer sets `enableArtifact` to `false`, and a `true` in
`.claude/settings.local.json` or on `--settings` does not bring it back. A shipped `false` would
take the tool from every consumer with no way back, so `claude-kit-only-settings.ts` removes the key
from the copy `josh init` and `josh sync` write; a consumer who wants the saving sets it themselves.

## The verify-ui skill

**`.claude/skills/verify-ui/` is the UI gate's implementation** (joshuafolkken/kit#853). It picks the
routes, calls the toolkit's own screenshot command and opens the images. Where no such command
exists it says so and leaves the gate open — a skill that returned success there would read as
closed while verifying nothing. Whether a command exists is read from the command list the toolkit
prints, never assumed.

It is named `verify-ui`, not `verify`, because a project skill at `.claude/skills/verify/` replaces
Claude Code's bundled `/verify`, which records its own recipe at that path — `josh sync` and the
recording would overwrite each other on every run. A unit test keeps every `.github/workflows` path
out of the directory-copy list, which skips the pin-and-stamp transform.

## Skills that hold what the AI documents used to inline

**`.claude/skills/workflow-commands/` and `.claude/skills/dependency-update/` hold what the AI
documents used to inline** (joshuafolkken/kit#854). The rule document is read in full every turn,
so workflow procedure most turns never enter is kept in skills and the document keeps the trigger.
**What stays resident is decided by one question — must the rule fire on a turn where no skill was
loaded?** `.claude/skills/workflow-commands/SKILL.md` → "What stays resident, and what is read from
here" holds the criterion and the list; a unit test asserts each listed rule in `CLAUDE.md` and
headroom under its ceiling. `AGENTS.md` and `GEMINI.md` only point to `CLAUDE.md`, and
`scripts/document/ai-document-pointers.test.ts` fails if a rule body reappears in either.

The skill directory copy runs the same `prompts/…` path rewrite the file copies do, over markdown
only — which is also why no workflow may live there. **The copy merges and never prunes**: a file
dropped upstream stays until someone deletes it, and a file a consumer adds survives every sync.
Deleting the destination first would take the consumer's own files with it, so a removed file is
announced in the release notes rather than cleaned up by sync.

## The hooks in .claude/settings.json

**The post-edit formatter runs on `PostToolUse`**: `pnpm josh format:edited` formats the one file an
`Edit` or `Write` changed, so an agent sees the result of a single edit without a whole-project lint.

**The guards run on `PreToolUse`, because by `PostToolUse` the round trip has already been spent.**
One process, `pnpm josh pretool:guard`, runs all three, each switchable off by its own variable;
`docs/josh-commands-automation.md` carries their conditions and bounds.

- **The batching guard** (joshuafolkken/kit#1390) refuses the call that would make a third
  consecutive single-call turn, on `Edit` and `Read` as well as `Bash` since edits are the largest
  share of recoverable round trips. It **withholds the refusal when the call names a file the
  sequence already touched**, and a refusable edit is content-addressed, so a reissue applies where
  meant or fails visibly. **`Write` earns only a notice**: a reissued whole-file write has no match
  check and could overwrite a sibling's edit. `pnpm josh` commands, commits and Issue writes are
  never refused.
- **The investigation guard** (joshuafolkken/kit#1460) refuses a file read once the run has read a
  threshold's worth of files it has not edited **since its last delegated unit**, counted off the
  transcript so it fires again rather than once per run. On `Bash` it refuses only a line that
  **writes nothing**, under a test of its own so the two guards cannot be moved together by accident.
- **The rule guard** (joshuafolkken/kit#1524) dispatches the rules `scripts/rules/delivered-rules.ts`
  enumerates — those whose trigger is one tool call. **This is what makes a rule cheaper to ship than
  to carry**: `CLAUDE.md` costs every turn, a refusal only at the call that binds it. It reads the
  command string, so a rule keeps a one-line trigger resident for the calls it cannot see.
  `prompts/collaboration-workflow/rule-delivery.md` is the enumeration and its criterion.

## The self-sync refusal

Inside the source repository every copy runs backwards. The mapped workflows are written from
`templates/workflows/` over `.github/workflows/`, the authoritative side the pins are resolved from
(joshuafolkken/kit#747); the path transformation rewrites the package's own `` `prompts/…` ``
references to `node_modules/@joshuafolkken/kit/prompts/…`, where nothing resolves; and
`tsconfig.json` is pointed at a copy of kit inside kit. joshuafolkken/kit#868 reproduced it on a
clean checkout: 14 files, `CLAUDE.md`, `AGENTS.md`, `GEMINI.md` and both mapped workflows among them.

The name carries the check because the incident ran a globally installed copy against the source
repository, so the two directories were unrelated and only the name matched. Only a project root
inside the package directory refuses; the reverse is the ordinary consumer layout. `josh init` calls
the sync writers directly, so the guard on the sync entry point never covered it, and it also rewrites
`package.json` (joshuafolkken/kit#879). An empty directory has no readable manifest, so only the
location fallbacks apply there. The detection is an export so app-kit and game-kit apply the same rule
rather than re-implementing it.

## The merged config files

- **`.secretlintrc.json` is created when missing.** The pre-commit secret scan ships to every
  consumer through `lefthook/base.yml` and cannot run without the config. `.vscode/tasks.json` is
  not: its board task is started by hand, so a project without the file loses nothing it runs.
- **The `.npmrc` credential line is kept.** kit does not distribute it — pnpm ignores an env-var
  credential in a project `.npmrc` unless `npmrcAuthFile` trusts the file — but a consumer that opted
  in owns a live credential there, often configured in a deploy platform invisible to sync. The four
  settings lines are removed because pnpm 12 reads them only from `pnpm-workspace.yaml`
  (joshuafolkken/kit#3267).
- **Object-valued `.vscode/settings.json` keys merge entry by entry** because they are registries of
  independent entries (`files.associations`, `editor.codeActionsOnSave`, `[typescript]`); otherwise a
  project that customized one would never receive a later kit addition inside it. Arrays stay
  create-only, since combining a list like `eslint.validate` would guess at intent.
- **Formatting is per filename.** prettier prints `package.json` with its `json-stringify` printer,
  one array element per line, and `tsconfig.json` / `.vscode/*.json` with the `json` printer, which
  keeps a short array inline (joshuafolkken/kit#797).
- **A merge rewrites only the value it changes.** Until joshuafolkken/kit#798 these merges wrote the
  whole parsed object back, deleting every comment — including the block `sv create` ships. A file
  that arrives badly formatted keeps its layout, the same trade that keeps the comments.
- **`.jsonc` presets are rewritten to `.json`.** Playwright ≥ 1.62 appends `.json` to any `extends`
  entry not ending in it, so a `.jsonc` preset resolved to `*.jsonc.json` and `playwright.config.ts`
  failed to load. The presets ship as `*.json` since kit 1.23.
- **The kit base is added only once.** Every `@joshuafolkken/*` preset embeds, imports or extends kit
  base, so a second reference is redundant for cspell / tsconfig and a hard crash for lefthook
  ("possible recursion in extends"). The check reads the consumer's config, not its dependency tree,
  so it works for any overlay without a hard-coded package name.

## The pnpm-workspace.yaml and .aikido merge

pnpm 12 reads `minimumReleaseAge` and `engineStrict` only from `pnpm-workspace.yaml`
(joshuafolkken/kit#3267). The block-style `allowBuilds` merge is joshuafolkken/kit#2710; a flow-style
`{ … }` map is left whole. The workspace's `minimumReleaseAge` is copied into `.aikido` so Safe Chain
accepts every version pnpm resolved instead of applying its own 48-hour default; an explicit `0`
writes `0`. Older Safe Chain shims (1.2.2, the former CI pin 1.5.1) ignore the project setting.
`trustLockfile: true` skips the install-time re-verification pnpm 11.5 introduced, which clean CI
environments such as Cloudflare Workers Builds fail when they cannot authenticate GitHub Packages.

## The package.json migrations

Each is there so a project initialized before a fix receives it without re-running `josh init`.
pnpm compares `packageManager` and `devEngines.packageManager` as raw strings, so any drift — a
stripped `+sha512…` suffix included — brings back its "Cannot use both" warning. `onFail: "download"`
is joshuafolkken/kit#3388. The tool list is the one `josh init` reads, at kit's own development
ranges (joshuafolkken/kit#3711); `lefthook` is the tool that prompted it. kit's optional ESLint peers
are not added because pnpm does not install optional peers on its own.
