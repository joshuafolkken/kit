# josh CLI — Command Catalog

Auto-generated — do not edit.
Run `pnpm josh command:derive` to regenerate.

## Development

| Command | Arguments | Audience | Side effects | Description |
| --- | --- | --- | --- | --- |
| `josh behavior` · `josh bh` | — | developer | files | Check the current run's recorded transcript against the behavior assertions (no model call) |
| `josh bytes` · `josh by` | `<files...>` | developer | none | Print an agent-read document's byte size against its ceiling and the headroom left |
| `josh check` · `josh c` | `[arguments...]` | developer | processes | Type-check with tsc (skips a basic project with no TypeScript to check) |
| `josh check:related` · `josh cr` | — | developer | processes | Run related lint, type and dotfile spelling checks in parallel, and the unit tests once lint passes |
| `josh codex:hook-adapter` | `<pretool\|posttool>` | automation | none | Codex hook: run the pretool or posttool guard on a Codex payload (reads the tool call on stdin) |
| `josh completion` | `--names \| <zsh\|bash\|fish>` | automation | none | Print command names and aliases, or a shell completion script |
| `josh cspell:dot` · `josh sd` | — | developer | processes | Run spell check including dotfiles |
| `josh e2e:retry-check` | — | automation | none | Report whether the preview server crashed during a failed E2E attempt (CI) |
| `josh exports:unused` · `josh eu` | — | developer | none | Report exported namespace members nothing reads (kit only; a consumer project skips it) |
| `josh format` · `josh f` | — | developer | files, processes | Format code with prettier and eslint (skips a tool a basic project lacks) |
| `josh format:edited` | — | automation | files, processes | Claude Code hook: format the file just edited (reads the tool call on stdin) |
| `josh gate` · `josh ga` | `[--verbose\|--force\|--no-unit\|--whole-tree\|--static-group=<group>]` | developer | files, processes | Run lint, type check, spell check and unit tests concurrently |
| `josh hook:ledger` · `josh hkl` | `--period <days> [--demote [--apply]] \| --restore <rule>` | maintainer | network, files | Print Claude Code hook refusals per hook and rule over a period: refusals, the refused call passing unchanged next, and route:interrupt issues naming the rule; list, demote or restore rules that mostly refuse allowed work |
| `josh lines` · `josh ln` | `<files...>` | developer | none | Print a file's code lines against the max-lines limit and the headroom left |
| `josh lint` · `josh l` | `[--changed]` | developer | processes | Check code with prettier and eslint, or Oxlint where configured (skips a tool a basic project lacks) |
| `josh lint:related` · `josh lr` | `[files...]` | developer | processes | Apply eslint fixes and prettier to the resolved scope, then check remaining errors and in kit the source guard tests (whole tree on fallback) |
| `josh lint:rule` · `josh lrr` | `<rule> [--config <path>] [--output <path>] [--paths <path>...]` | developer | files, processes | Run one rule of the project's linter over the whole repository, or with --paths a subset, and write the rule's violations to a file |
| `josh measure:weekly` | `<issue>` | automation | network, files | Comment the hook ledger's last 7 days beside last week's and the prospects that fell short on the standing weekly measurement issue, then move its start time a week on without closing it |
| `josh metrics` · `josh mt` · **kit only** | `[--no-startup \| --totals-only [--rerecord] \| --accept --reason "<why>" \| --expect <total>=<growth> --reason "<why>"]` | developer | files | Print repository-wide quality totals and durations, and fail when a total grew past the merge-base or a duration past its baseline |
| `josh port` · `josh pt` | `<dev\|preview>` | developer | none | Print the PORT_SEED-resolved dev or preview port |
| `josh pr:classification` | — | automation | none | Require one release classification on a pull request |
| `josh pretool:guard` | — | automation | none | Claude Code hook: the batch, investigation and rule guards in one process (reads the tool call on stdin) |
| `josh refactor:scan` | — | automation | processes | List refactoring candidates in the changed scope by category and answer clear/candidates |
| `josh refactor:single-importer` | — | automation | processes | List non-test files exactly one other non-test file imports — candidates to keep as one file |
| `josh rename` | `<old-identifier> <new-identifier> [--import <old-specifier> <new-specifier>] <file...>` | automation | files, processes | Rename an identifier, and the import specifier it moved with, across files through the TypeScript parse tree |
| `josh role:rules` | — | automation | files | Print each role's first refusals and same-agent repeats since the last run and whether the ranked rule files under docs/maintainers/role-rules are stale; --write rewrites them from the hook ledger (kit only) |
| `josh session:lang` | — | automation | files | Claude Code hook: print a non-default JOSH_SESSION_LANG for the session context, the run:board reply rule while a backlogrun is live, and the run:handoff line for a workflow keyword on a consultation model (otherwise nothing) |
| `josh session:resume` | — | automation | files | Claude Code SessionStart hook (resume): end the session’s no-filing declaration (reads the SessionStart payload on stdin; prints nothing) |
| `josh stop:guard` | — | automation | none | Claude Code Stop hook: send the hold notify and release the hold itself; block on the rules that need the model (reads the Stop payload on stdin) |
| `josh stop:stall-check` | — | automation | none | The Stop hook's backlog stall check, started detached at most once a minute so the stop does not wait on its backlog read; leaves the stall marker on the run stream and prints nothing |
| `josh subagent:model-notice` | — | automation | none | Claude Code PostToolUse hook on the Agent tool: hand the main line the subagent name with the model and version that ran (reads the tool call on stdin) |
| `josh subagent:stop` | — | automation | none | Claude Code SubagentStop hook: refuse a producer report while its worktree has uncommitted changes (reads the SubagentStop payload on stdin) |
| `josh test` · `josh t` | — | developer | processes | Run unit and E2E tests |
| `josh test:declared` · `josh td` | `[--match]` | developer | processes | Report whether the working-tree change needs a test (required/exempt/satisfied); --match checks Step 0 declarations on stdin |
| `josh test:durations` · `josh tdu` · **kit only** | `[--runs <n>] [--dry-run]` | maintainer | network, files | Rewrite the unit shards' duration record from the per-file median test time of the latest successful pull-request CI runs |
| `josh test:e2e` · `josh te` | `[filters...]` | developer | processes | Run E2E tests with Playwright (skips when absent or no e2e files) |
| `josh test:pinned` · `josh tpn` | `[--max <n>] [--record <token>] [--origin <run-review\|pre-detach\|manual>] [--first-unpinned] [--continue-cut] [--reasoned]` | developer | git, processes | Revert each changed hunk outside tests and fixtures only they reach, and replace each added file's top-level function bodies with a throw, in a HEAD worktree, run the related tests, and list what no test went red on |
| `josh test:reach` | `<files...> \| --count <file>` | automation | none | Print how many test files a change to each file selects — the count test:related sizes its claim by — one '<count> <file>' line per file, or with --count one file's count alone |
| `josh test:red` · `josh trd` | — | developer | git, processes | Run the changed unit tests against the pre-fix tree (merge-base worktree) and report red/green/no-test/stopped/test-only |
| `josh test:related` · `josh tr` | `[files...]` | developer | processes | Run only the unit tests related to the changed files (full suite on fallback) |
| `josh test:unit` · `josh tu` | `[filters...]` | developer | processes | Run unit tests with Vitest (without Vitest: a basic project runs its own test script, others skip; fails when Vitest has no tests) |
| `josh usage:tee` | — | automation | files | Record account-wide Claude statusLine rate limits without printing output |
| `josh worktree:seed` | — | automation | files | Copy the main checkout’s warm gate caches (`.eslintcache`, `.tsbuildinfo`, `.cspellcache`, `.eslintcache.untyped`) into this linked worktree, install its dependencies (`--frozen-lockfile`) and build `dist` (a kit consumer installs only), then print whether `run:board --serve` finds its bundle (best-effort; a producer’s first step) |

## Project

| Command | Arguments | Audience | Side effects | Description |
| --- | --- | --- | --- | --- |
| `josh adopt` · `josh ad` | `[--dry-run]` | developer | files, git, network, processes | Upgrade the @joshuafolkken toolkits and other dependencies here, open the PR |
| `josh auth:setup` · `josh as` | `[--check]` | maintainer | network, processes | Save the long-lived Claude Code token `claude setup-token` prints in the macOS keychain, for josh fresh:run |
| `josh dogfood:commit` · **kit only** | `<dir>` | automation | files, git | Make the first commit of a dogfood run's own kit-test-* project |
| `josh fresh:run` · `josh fr` | `<pattern> \| --spec <file.json> [--package-version <version>] [--log-dir <dir>] [--rebuild] \| --list` | maintainer | files, network, processes | Run an install scenario in a Docker container of a machine with nothing installed, and keep the log |
| `josh init` · `josh i` | `[--profile basic\|full] [--no-install] [--dry-run]` | developer | files, network, processes | Initialize config in a new project |
| `josh profile` · `josh pf` | `[--profile basic\|full]` | developer | files | Show the project profile and the reason for it |
| `josh propagate` · `josh pg` | `[--dry-run] [--skip-publish-wait] [--target <repo>]` | maintainer | files, network | Carry the published release into every consumer repository next to this one |
| `josh sonar:hotspots` | `<PR>` | automation | network | Fetch SonarCloud hotspots on a pull request and print each one's Step B disposition |
| `josh sonar:new-code` | `<PR>` | automation | network | Fail when a pull request adds any new SonarCloud issue or duplicated block |
| `josh start` · `josh st` | `[--profile basic\|full] [--yes] [--github] [--public] [--dry-run] [--init-command <command>] [--push-preflight-command <command>]` | developer | files, git, network, processes | Set a project up for the GitHub Issue workflow, from git init to the setup PR |
| `josh sync` · `josh sy` | `[--force]` | developer | files, network | Sync config files |
| `josh sync:scope` | `[--staged] [--json]` | automation | none | Say whether this change touches a file josh sync distributes |
| `josh ui:routes` | `[--staged]` | automation | none | List the screenshot-target routes the current change touches |
| `josh ui:shot` | `<route> [route...]` | automation | processes | Capture routes with this project's own screenshot command |
| `josh uninstall` · `josh un` | `[--profile basic\|full] [--yes]` | developer | files, processes | Remove what kit added to a project and list what is left to review by hand |

## Workflow

| Command | Arguments | Audience | Side effects | Description |
| --- | --- | --- | --- | --- |
| `josh checks:failed` · `josh ckf` | `[<PR\|sha>]` | developer | network | List the failing CI checks of a pull request or commit, required or not (check runs and commit statuses) |
| `josh followup` | `<title> [--notify-message <text>]` | automation | git, network, notifications | Follow-up git workflow |
| `josh git` · `josh g` | `[-y] <message>` | developer | git, network | Git workflow helper |
| `josh git:checkpoint` | `<name> <what>` | automation | git | Commit the worktree as a WIP checkpoint and point wip/<name> at it |
| `josh git:remove` | `<path>` | automation | git | Delete one file inside this linked worktree for the next WIP checkpoint |
| `josh main:merge` · `josh mm` | — | developer | git, network | Merge origin default branch into the current branch |
| `josh main:sync` · `josh ms` | — | developer | git, network | Checkout default branch, pull latest, and prune merged remote-gone branches (refuses inside a lane) |
| `josh measure:rerun` | `<issue-number>` | automation | network, processes, files | Re-run a merged issue’s baseline command and print the before/after pair |
| `josh notify` | `[--task-type <type>] [--body <text> \| --body-file <path>] [--issue-url <url>] [--pr-url <url>] [--issue-title <text>] [--repo-name <name>] [--recommended <text>] [--alternative <text>]... [--reason <human-stop key>]` | automation | notifications | Send Telegram notification |
| `josh observation:depth` | `<path>` | automation | none | Print the depth test's depth for a subject path |
| `josh observation:record` | `<key> <depth> <where> <what> [--checkout <path>]` | automation | files | Record an observation sighting and answer whether it is now filed |
| `josh observations:flush` | — | automation | git, network | Commit the observation ledger as a pull request of its own, and merge it |
| `josh pr` · `josh gp` | `<message>` | developer | network | Create PR only (skip commit and push) |
| `josh pr:human-merge` | `<N> --prompted-at <time>` | automation | network | Merge a kit lane PR waiting on needs-human-merge, at the head it had when the person asked |
| `josh producer:brief` | `<name> [--tests-now-quote <words> \| --finish-quote <words>] [--owns <files> --others <files>] [--request-quote <words>]…` | automation | none | Print the standing part of a no-filing producer brief for wip/<name> |
| `josh review:findings` · `josh rvf` | `[--period <days>]` | developer | files | Count review findings by category from the observation ledger |
| `josh review:record` | `--issue <N> [--interaction] [<category>:<severity>:<file>[ — <reason>] ...] \| --from-slot --issue <N> [--interaction] [<n>=<disposition> ...] \| --check [--interaction] --issue <N>` | automation | files | Record a review round’s findings, or check a round was recorded |
| `josh review:stops` · `josh rvs` | `[--period <days>]` | developer | none | List the review findings that stopped a josh ship over a period, by kind, file:line and first sentence |

## Versioning

| Command | Arguments | Audience | Side effects | Description |
| --- | --- | --- | --- | --- |
| `josh bump` · `josh bp` | `[major\|minor\|patch]` | maintainer | files | Bump package version |
| `josh ranges` · `josh r` | — | developer | network | Check that every published dependency range still resolves for a consumer and no peer range falls below an installed toolkit |
| `josh release` · `josh re` | `[--dry-run]` | maintainer | git, network, release | Release the merges main has taken since the version last changed |
| `josh release:bundle` | `<out-file>` | automation | none | Build release:github into one file that plain node runs |
| `josh release:github` | — | automation | network, release | Create the GitHub Release for a published tag, with generated notes |
| `josh release:scope` | `[--json]` | automation | none | Say whether a release is owed, from the unreleased merges on main |
| `josh release:tag` | `<version> <latest>` | automation | none | Print the npm dist-tag a version publishes under, given the current latest |
| `josh version` · `josh v` | `[--upgrade]` | developer | files, network, processes | Show kit versions; --upgrade updates the global and project install |
| `josh version:gh-packages` | — | automation | files, network | Rewrite GitHub Packages tarball URLs in pnpm-lock.yaml for the scopes .npmrc routes there |
| `josh version:peer-floor` | `<package>` | automation | files | Raise the package's peerDependencies floor to the version the install left in node_modules |

## Maintenance

| Command | Arguments | Audience | Side effects | Description |
| --- | --- | --- | --- | --- |
| `josh audit` · `josh a` | — | developer | processes | Run security audit |
| `josh audit:provision` | — | automation | files, network | Install the pinned osv-scanner when the audit cannot find one (no-op if present) |
| `josh ci:timing` · `josh cit` | `<pr\|branch\|run-id> [--json]` | developer | network | Print the job and step durations and conclusions of a run id's GitHub Actions run, or of every run on a pull request's or a branch's latest commit |
| `josh command:derive` · `josh cdv` · **kit only** | `[--check]` | maintainer | files | Write every artifact the command map derives — usage spans and catalog — and print page bytes against their ceilings |
| `josh doctor` · `josh dr` | `[--fix]` | developer | files | Diagnose PATH shadowing of the global josh and show the discovered repository map (--fix reclaims a stale shim) |
| `josh gh:usage` · `josh ghu` | `[--since <instant>]` | developer | none | Tally the josh processes' logged GitHub API usage per command — runs, calls, 304 answers and core used — most calls first, under the period the lines cover |
| `josh latest` · `josh u` | — | developer | files, network, processes | Update dependencies, run security audit, then update pnpm |
| `josh latest:corepack` · `josh lc` | — | developer | files, network | Update pnpm on the current major while preserving the integrity pin |
| `josh latest:guard` | — | automation | files | Refuse josh latest inside a lane (the update stamp is keyed to the project root) |
| `josh latest:if-required` | — | automation | files, network, processes | Run josh latest only when latest:scope answers required, stashing around it |
| `josh latest:scope` | `[--record] [--json]` | automation | files | Say whether this run has to update dependencies, from when josh latest last finished (--record notes a run) |
| `josh latest:update` · `josh lu` | — | developer | files, network | Update all dependencies to latest |
| `josh lockfile:policy` · **kit only** | — | automation | network | Verify the lockfile against pnpm's supply-chain policy (minimumReleaseAge) when it or the policy moved from the merge-base |
| `josh notices` · `josh nt` · **kit only** | `[--check]` | developer | files | Write THIRD-PARTY-NOTICES from the installed packages: every package installed with kit or beside it as a peer, with the license and notice files each ships |
| `josh overrides` · `josh ov` | `[--save] [--diff <base>[...<head>]]` | developer | files | Check pnpm overrides for drift |
| `josh reconcile-templates` · `josh rt` | — | maintainer | files | Record template source hashes (--check to verify drift) |
| `josh repo:apply` · `josh ra` | `[--enforce] [--apply]` | maintainer | network | Compare the repository's GitHub settings, security toggles, Actions permissions and rulesets with kit's definition, and write them on --apply |

## Git hooks

| Command | Arguments | Audience | Side effects | Description |
| --- | --- | --- | --- | --- |
| `josh check-commit-message` | `[<message-file>]` | automation | none | Git hook: validate commit message |
| `josh pre-commit-lint` | `<cspell\|prettier\|eslint> [paths...]` | automation | files | Git hook: run cspell, prettier or eslint over staged files from a content cache |
| `josh pre-commit-type-check` | — | automation | processes | Git hook: type-check, reusing a green gate recorded on the committed tree |
| `josh prevent-main-commit` | — | automation | none | Git hook: block commits to main |
| `josh reserved-run` | `<weight> [--memory <MB>] -- <command...>` | automation | processes | Git hook: run a command while holding a place in the machine-wide core budget |
| `josh secretlint-scan` | `[paths...]` | automation | none | Git hook: scan staged files for secrets |

## AI tools

| Command | Arguments | Audience | Side effects | Description |
| --- | --- | --- | --- | --- |
| `josh acceptance:check` | — | automation | network, files | Settle, then check, the ship body draft's acceptance map before the review: adds a pending row to the draft for each criterion with none and ticks on the Issue each open criterion a met row claims |
| `josh auto-ok:judge` | `[--apply <n> (--lane \| --solo --defect yes --verification yes --every-run yes) \| --decline <n> --reason <text>]` | automation | network | List the open issues backlogrun owes an auto-ok judgement, or record one (--apply / --decline) |
| `josh auto-ok:next` | `[--exclude <n>[,<n>...]] [--label <name>]` | automation | network | Print the next opted-in issue an unattended run may pick up outside an epic |
| `josh backlog:budget` | `[options]` | automation | none | Say whether a backlogrun may start more work, keep watching, or finish |
| `josh backlog:drive` | `[--owner <pid>] [options]` | automation | network | Drive backlogrun through offer, launch and merge; restore this run’s lanes and report when complete |
| `josh backlog:next` | `[--exclude <n>[,<n>...]]` | automation | network | Order the whole opted-in backlog: auto-ok issues and the descendants of auto-ok epics, transitively through nested epics |
| `josh backlog:offer` | `[options]` | automation | files, git, network, processes | Collapse a backlogrun loop-head event into one call: read backlog:next, ask backlog:budget, return the verdict and any issues to start |
| `josh backlog:plan` | `[issue...] [--only] [--waves] [--pending-publication] [--exclude <n>[,<n>...]]` | automation | network | Print the whole backlog as a plan: ready now, waiting on what, waiting on a person, out of scope |
| `josh backlog:triage` | `--pass [--exclude <n>] \| --decide --defect yes\|no\|unknown --verification yes\|no\|unknown --every-run yes\|no\|unknown \| --apply <n> [--lane \| --solo --defect yes --verification yes --every-run yes] [--blocked-by <m>[,<m>…] \| --unblock <m>] --reason <text> [--clear] \| --apply <n> --adopt <k> --reason <text> [--done <text>] \| --adopt-all <n>:<k>[,<n>:<k>…] --reason <text>` | automation | files, network | Run a parent triage pass, decide solo/lane from three conditions, or apply one issue's verdict |
| `josh backlogrun` · `josh blr` | `[<n>...] [--only] [--max <n>] [--idle <minutes>] [--agent claude\|codex] \| --stop \| --restart` | developer | files, network, processes | Start a backlogrun in the background and show its board; with one already running, only show the board, or replace it when it is idle and the invocation differs; --stop stops it; --restart replaces its processes and keeps its record |
| `josh board:bench` · `josh bbn` · **kit only** | `[--columns <n>] [--rows <n>] [--frames <n>] [--ticks <n>] [--switches <n>] [--theme <theme>] [--smooth]` | developer | files, processes | The board's frame budget on a stress board: CPU ms per frame kind and stage (median/max), bytes, and a sha256 of every frame's bytes |
| `josh board:compare` · **kit only** | `<demo.mjs> --theme <theme> [--scene <n>] [--seed <n>] [--steps <n>] [--loose] [--columns <n>] [--rows <n>]` | automation | files, network, processes | Compare a theme demo and the replayed board cell by cell per beat; exit 1 at the first divergence |
| `josh board:ear` | `clip\|render\|map\|check\|spectrum\|track\|pitch\|frames\|top\|shape <args…> [--from <ms> --to <ms>]` | automation | files | Ear-review yardsticks for fitting a codec cue: cut a reference clip, render a cue, compare them band by band, class a cue against its clip, or read one WAV’s lines, pitch, frames, top band or shape |
| `josh board:loop-repeat` | `<clip.wav> [--band <low_hz>:<high_hz>] (--at <ms> --from <ms> --to <ms> [--stretch <share>] \| --end <ms> --after <ms,ms,…>)` | automation | none | Measure a looped sound on a WAV clip: how far it repeats one loop later, or its tail’s levels and decay time |
| `josh board:replay` | `[--theme wopr\|trace\|flux\|codec\|skynet\|rk800] [--icons emoji\|letters\|shapes] [--seed <n>] [--at <epoch ms>] [--ticks <n>] [--mute] [--columns <n>] [--rows <n>]` | automation | files, network | Replay the live board on a virtual clock, one JSON beat line per beat it writes; `--seed` is taken and ignored |
| `josh board:smooth-check` · `josh bsc` · **kit only** | `[--theme <theme,…\|none>] [--scene <scene,…>] [--seconds <n>] [--cells] [--save <file>] [--against <file>]` | developer | files, processes | Replay each theme × scene with smoothness on and off on a virtual clock; exit 1 where a 50 ms boundary differs |
| `josh cases` | `<path...>` | automation | files | Read changed paths and print the boundaries crossed and their mandatory abnormal cases: network \| process \| fs \| time \| state \| env \| none |
| `josh clone:scan` | — | automation | files | Count code duplication across files and first-party repositories, printing each clone as file:line pairs |
| `josh code:symbol` | `<file> <name> \| <name>` | automation | none | Print one TypeScript declaration by name, numbered, or list where a name is declared |
| `josh cost` | `(--cut \| --over <tokens-per-request>) [--path <dir>]` | automation | none | Say whether the next turn of a run crosses the context-cut threshold (--cut) or a given tokens-per-request figure (--over) |
| `josh cost:audit` · `josh ca` · **kit only** | `[--period <days> \| --since <YYYY-MM-DD> --until <YYYY-MM-DD>] [--density \| --read-chars <path> \| --lane-read-chars]` | maintainer | none | Report AI cost over a period by session kind, tool category and guard, with cost per merge and regressions against the period before |
| `josh defect:origin` | `<N>` | automation | network | List the merged pull requests that last changed or first added what a defect issue names, as candidates for its origin line |
| `josh defect:report` | `[--since <days>]` | automation | network | Count defects by the origin pull request their issue declares, by change kind and by area |
| `josh delegate` | `<step> \| --list` | automation | none | Say whether a run step may go to a cheaper execution tier |
| `josh diff:summary` | `[<base>]` | automation | files | Print the diff from the change base as one table — lines, hunks, ranges and declarations per file — and save it whole |
| `josh disposition` | `<path...> \| --batch <findings-file>` | automation | none | Say whether a review finding reaches a runtime path (runtime) or is inert (non-runtime) |
| `josh doc:read` | `<file>` | automation | none | Read a whole document safely: print it, or point at the Read tool when over the Bash cap |
| `josh doc:section` | `<file> <heading>` | automation | none | Print one section of a markdown document, for a `file.md` → "Heading" reference |
| `josh edit:files` | `<plan-path \| ->` | automation | none | Apply several content-addressed edits from a plan in one call |
| `josh effect:audit` | `[--days <N>] [--draft <issue>]` | automation | network, files | List closed run-time-shortening issues with their expected effect, follow-up measurement and result |
| `josh epic` | `<title> <issue...> --rationale-file <path> [--ordered \| --chain <chain>...] [--order-reason "<chain>: <kind> — <reason>"...]` | automation | network | Create an epic issue from its child issue numbers |
| `josh epic:audit` | `<epic>` | automation | network | Audit an epic's children against each other for contradictions |
| `josh epic:bundle` | `<issue> [--apply]` | automation | network | Say whether a newly filed issue belongs with ones already in the backlog |
| `josh epic:check` | `<epic>` | automation | network | Check an epic issue against the tracking requirements |
| `josh epic:next` | `<epic>... [--repo <owner/repo>] [--lanes]` | automation | network | List an epic's runnable children, bundled per repository |
| `josh eval` · `josh ev` · **kit only** | `[scenario...]` | maintainer | processes, network | Run the agent rule-compliance scenarios (real Claude sessions) |
| `josh fanout` | `<unit-files> <unit-files> [<unit-files> …]` | automation | none | Say whether proposed implementation units are file-disjoint, so they may run in parallel |
| `josh http:local` | `<url>` | automation | network | GET a URL on this machine (127.0.0.1, localhost, [::1]) and print its status and body; other hosts are refused |
| `josh issue:ack` | `<issue>` | automation | network | Record that the run read a person's update to its issue, printing the update it acknowledges |
| `josh issue:already-done` | `<issue> --evidence-file <path>` | automation | network, files | Exit an issue whose work is already merged: post the evidence, apply already-done, close it when a cited PR is merged or a cited commit is on main, release the hold |
| `josh issue:body` | `<issue> --body-file <path>` | automation | network | Replace an issue's body with a file that passes issue:lint |
| `josh issue:cite` | `<issue...> [--repo <owner/repo>]` | automation | network | Print the paste-ready number-link citation line for each issue, in one call |
| `josh issue:close` | `<issue> --reason-file <path>` | automation | network, files | Close an issue whose measurement or decision is done, once a person approved it: post the reason, close it as completed |
| `josh issue:comment` | `<issue> --body <text> \| --body-file <path> [--from-user]` | automation | network | Post one comment to an issue from a file, so no shell expands the body |
| `josh issue:consolidate` | `<target> <duplicate>... [--title <title>] [--body-file <path>] [--demote]` | automation | network | Fold duplicates into a target: untrack, close as not planned; a failed write lists the writes done |
| `josh issue:defer` | `<issue> <ac-id> <target> <reason>` | automation | network | Mark an acceptance criterion moved to another issue, which gains a reference to it |
| `josh issue:file` | `<title> --body-file <path> \| --batch <dir\|file> [--route <route>] [--label <name>] [--defect yes\|no\|unknown] [--verification yes\|no\|unknown] [--every-run yes\|no\|unknown] [--repo <owner/repo>] [--distinct <N,…>] [--found-during <N>] [--over-cap] [--no-auto-ok] [--release] [--blocks-finder] [--check]` | automation | network | File an Issue: filing cap, fold, one pass naming each refusal (lint, Origin, auto-ok, start condition, WIP cap, scout), labels, epic:bundle |
| `josh issue:fold` | `<title>... [--not-separable] [--json]` | automation | none | Before a second filing: say whether findings from this session fold into one issue |
| `josh issue:fold-existing` | `<assessment.json> [--json \| --apply <N> [--blocked <M> \| --found-during <M>]] \| --fingerprint <N>` | automation | network | Assess whether a complete draft can join an unstarted issue |
| `josh issue:kind` | `<issue> bug --origin <#PR\|不明（reason）> \| non-bug --purpose <feature\|improvement\|time-saving> \| non-bug --release-class other-change` | automation | network | Switch an issue between bug and non-bug: the body's kind declarations, then its bug/enhancement labels |
| `josh issue:lint` | `<path>` | automation | files | Check an issue body file for the template's required headings |
| `josh issue:measured` | `<issue> --evidence-file <path> [--unmet]` | automation | network, files | Complete a measurement-only issue: post the result, label it measured, close it, release the hold |
| `josh issue:plan` | `<issue> --body-file <path> [--title <title>] [--planned] [--no-notify] [--repo <owner/name>]` | automation | network | Record a plan: normalize the title, fill a blank body or comment, apply run:planned |
| `josh issue:premise-unmet` | `<issue> --evidence-file <path>` | automation | network, files | Exit an issue whose declared close condition holds: post the verdict, close it as not planned, release the hold |
| `josh issue:priority` | `<issue> [--critical\|--high\|--normal --reason <text>]` | automation | network | Raise an issue to the priority its body declares or reaches, or set the one a person instructs |
| `josh issue:read` | `<issue...> [--repo <owner/repo>] [--json <fields> [--jq <expr>]]` | automation | network | Print each issue's title, body and every comment on it, in one call |
| `josh issue:release` | `<issue> [--wait]` | automation | network | Link an Issue to the repository's open release Issue as its blocker (or, with --wait, as waiting on it), filing one when none is open |
| `josh issue:release-class` | `<issue> <enhancement\|other-change>` | automation | network | Write the issue body's one release classification line, replacing any earlier one |
| `josh issue:rework-candidates` | `--since <days>` | automation | network | List closed enhancements that rework delivered work, each with the merged pull request or closed Issue it cites — read-only |
| `josh issue:scout` | `<title> [--body <summary> \| --body-file <path>]` | automation | network | Before filing: say whether an issue like this exists and which epic it belongs to |
| `josh issue:spill` | `<issue> --estimate "<F> ファイル / <L> 行" [--reason "<理由>"] [--distinct <N,…>]` | automation | network | Move an issue's unchecked acceptance criteria into a follow-up filed by `issue:file --route split`, placed after it in its epic (or a new one), leaving one link line |
| `josh issue:state` | `<issue...> [--repo <owner/repo>]` | automation | network | Print each issue's state and labels, in the spelling the documents compare against |
| `josh issue:tick` | `<issue> <ac-id>...` | automation | network | Tick selected acceptance checkboxes by their plan identifiers |
| `josh issue:wip` | `<issue> --wip <name>` | automation | network | Rewrite an issue's adopt-branch row to the commit a wip branch names now |
| `josh lane:adopt` · `josh lad` | `<issue> \| --all` | developer | files, git, processes, network | Give an open lane that lost its state record a record again, read from its process, work tree, unpushed commits, pull request and issue — its work untouched |
| `josh lane:await` | `<issue> [<issue>...] [--owner <pid>]` | automation | files, processes | Block until any of the named in-flight lane children completes; prints which one finished |
| `josh lane:breakdown` · `josh lbd` | `<issue> [--timeline] \| --period <days>` | maintainer | none | Print a merged lane's net time by stage, longest first, the implementation split by its tool calls |
| `josh lane:close` | `<issue>` | automation | files, git | Close a lane, leaving no work tree, branch or directory behind |
| `josh lane:dispatch` | `<issue> <prompt>` | automation | processes | Start a lane’s child as a detached process that outlives this session |
| `josh lane:fold` · `josh lfd` | `<issue> --into <issue> --reason <text>` | developer | files, git, processes, network | Hand a component issue over to the issue that wires it: withdraw its lane with the work stashed, tell the taker how to bring the stash in and to close it, and remove the taker’s blocked-by on it — a re-run finishes only the steps left |
| `josh lane:launch` | `<issue> [--stash <message>]` | automation | files, git, processes | Collapse a backlogrun lane-start event into one call: open the lane, pop and re-install on the first, dispatch the child |
| `josh lane:limit` · `josh lli` | `[<limit>] [--reset]` | developer | files | Change a live backlogrun’s lane limit without stopping it, or print the limit, lanes in use and free lanes |
| `josh lane:list` | — | automation | none | List the open lanes: which issue, which ports, and where each one is |
| `josh lane:net` · `josh lnt` | `<issue>` | maintainer | none | Print a lane's net minutes: its issue's first dispatch to its merge, less the waits its parks, outages, usage-limit stops and yields stood, the host's stops (sleeps and network outages) and the ship's followup |
| `josh lane:open` | `<issue> [options]` | automation | files, git | Open a lane: a linked work tree with its own branch and its own port seed |
| `josh lane:output` | `<issue> [path]` | automation | files | Record, or read back, where the unit running a lane’s child writes |
| `josh lane:pause` · `josh lps` | `<issue> \| --all` | developer | processes | Suspend a running lane child’s process tree (SIGSTOP) in place, leaving its work tree, branch and issue untouched, and record the pause in the lane’s state and the run’s event stream |
| `josh lane:phases` · `josh lph` | `<issue>... \| --since <date> [--until <date>]` | maintainer | none | Print the lanes' median minutes and sample count by phase, across Issues or a date range |
| `josh lane:plan` | `<issue> <path>... [--probe] [--single "<reason>"] [--estimate <json-file>] [--size-approval <json-file>] [--imports <path>...]` | automation | files, network | Record a lane child's planned files; yield its lane, naming file and holder, when an earlier-planned running lane declares or plans one; `--size-approval` bounds lines/files |
| `josh lane:prune` | — | automation | files, git | Close every lane an interruption left without its work tree and every spent lane, then sweep unregistered leftovers under the lanes root |
| `josh lane:resolve` · `josh lrv` | `<issue> [--record [<path>...]]` | developer | git, network, files | Merge the default branch into a lane's branch and print one verdict — resolved, conflict <paths>, or step-back 2 (overlapping hunks, merge aborted) / 3 (a resolution already recorded on the issue); --record posts that resolution comment once the lane is pushed. Run it in the lane's directory, on the lane's branch — a main checkout is refused |
| `josh lane:restart` · `josh lrs` | `<issue>` | developer | files, git, processes, network | Stop a running lane child, stash its uncommitted work and re-dispatch its issue in a fresh session — not counted as an outage or a failure |
| `josh lane:resume` · `josh lru` | `<issue> \| --all` | developer | processes | Let a paused lane child carry on from where it stopped (SIGCONT) |
| `josh lane:sample` · `josh lsm` | `[--every <seconds>]` | maintainer | files | Record the machine load (load average, swap, free memory, working lanes) to the lane ledger — a backlogrun samples itself, this is for a reading outside one |
| `josh lane:stats` · `josh lst` | `(--period <days> \| --since <instant>) [[--limit <lane-limit>] [--all] \| --sinks [<minutes>] \| --over <min-per-100-lines> \| --why <minutes> \| --pairs]` | maintainer | none | Print period lane throughput, stage, stop (by failed CI check, longest first), check, runnable-to-dispatch wait and machine-load statistics; the per-lane core-budget wait and pre-split miss tables show their first 10 rows and a count of the rest unless --all; --sinks shows stage totals, --over slow lane chains, --why cause groups above a net-minute threshold, and --pairs scoped pair runs |
| `josh lane:value` · `josh lva` | `<metric> --since <instant>` | maintainer | none | Print one lane measurement since an instant as a single number: cell (a lane:stats table cell, --table --row --where --column --item --zero), lint-unmoved (median s of a lint:related that found nothing moved), metrics-stops (pre-detach metrics stops per lane), lint-core-wait (lint:related core-budget wait, min per lane), edit (median s of one Edit) |
| `josh lane:why` · `josh lwy` | `<issue>` | maintainer | processes, network | Print a merged lane's stages over budget, one row each, beside the records that say why |
| `josh lane:withdraw` · `josh lwd` | `<issue> --reason <text>` | developer | files, git, processes, network | Stop a running lane child, stash its uncommitted work and close the lane, leaving its issue open for the next run — booked withdrawn, not as an outage or a failure |
| `josh oracle:list` | — | automation | none | Print the decision oracles — commands that answer a rule question mechanically |
| `josh pin:verify` | `<owner/repo> <tag> <sha>` | automation | none | Check that a tag resolves to the commit a SHA pin names, printing a line a bypass reason cites |
| `josh pkg:scout` | `<keywords> [--size <n>] [--issue <n>]` | automation | network | Rank package candidates by measured metrics so the Package-First tier decision is read, not judged |
| `josh plan:consumers` | `<identifier...>` | automation | none | List every existing reference to each identifier a plan adds or changes, by kind, and draft the plan's existing-consumers section |
| `josh plan:scaffold` | `<issue> [<path>...] [--estimate <json-file>]` | automation | network | Print a work summary's inputs in one call: the run:prep skeleton, planned files near the line limit, the test:declared verdict, the owed cases and the plan:consumers draft |
| `josh preflight:check` | — | automation | none | Ask ship's preflight judgments that need no PR — classification, removed-tests, unplanned — before the review |
| `josh prose:stale` | — | automation | none | List each removed declared or exported name, josh command, UPPER_CASE constant or .md heading that docs, prompts or comments still name |
| `josh read:files` | `<path> [<path> ...]` | automation | none | Read several files in one call so edit targets fold into one turn |
| `josh read:set` | `[<entry>] [--json \| --bytes]` | automation | none | Print what an entry point reads before it starts, and what that read costs |
| `josh repo:party` | `[<owner/repo>]` | automation | none | Say whether a repository is first-party or third-party by owner equality (computed, not judged) |
| `josh report:lint` | `[--child-summary] (reads stdin)` | automation | none | Check a two-layer work summary, or with --child-summary a lane child's summary, on stdin against its mechanical format rules |
| `josh report:template` | `summary\|done\|child [<path>...]` | automation | files | Print the work summary, completion report or lane child's summary skeleton in the session language: summary \| done \| child |
| `josh retrospective` · `josh rtr` · **kit only** | — | maintainer | none | Aggregate a finished run's cost, review findings, observation ledger and events into one digest |
| `josh review:attest` | `<nonce> \| --check` | automation | files | Record, or verify, which checkout a /code-review actually read |
| `josh review:brief` | `[--round <1\|2\|3\|4\|5> \| --full-change] \| --interaction \| --level-only [--staged] [--json]` | automation | files, check-records | Print the whole /code-review invocation: level, what the gate already proved, target (--level-only for the level alone) |
| `josh review:pair` | `--issue <N> --opus-agent <id> --sonnet-agent <id> \| --stats` | automation | files | Record a paired comparison under JOSH_REVIEWER_PAIRED=1: the Opus and Sonnet round-1 findings with severity and each agent cost; never gates |
| `josh review:round2` | `[--record <N>] [--json]` | automation | network | Say whether the second /code-review round is due, or may be skipped entirely |
| `josh review:selfcheck` | `[--interaction-answered] [--dismiss <path>:<line>[:<word>]=<reason>]...` | automation | files, processes | Answer the pre-commit self-check questions 2, 4 and 10 — stale prose, untouched readers, new command examples run — in one command |
| `josh review:submit` | `[--interaction] [--review <absolute-path> [--round <1\|2\|3\|4\|5>]] < findings \| … --none` | automation | files | Write a reviewer's findings, read from stdin, where the ship or review:record --from-slot reads them; --review lints the review in the same call |
| `josh rule:list` | `[<id>...]` | automation | none | Print the trigger-delivered rules — each one's source, firing call and silent turn — from the guard rows |
| `josh rule:value` · `josh ruv` | `[--fresh \| --refresh \| --period <days> \| --weekly <rule-id>... \| --prose]` | developer | files | Print each delivered rule's unaided compliance — runs reached, kept rate, refusals — and its verdict: retire, demote, condense, automate or keep |
| `josh run:add` | `<issue...> [--no-priority] [--retry] [--withdrawn]` | automation | network, files | Add issues to a live backlogrun in rank order, ahead of the queue unless --no-priority; epics become roots; --withdrawn re-admits every issue a person withdrew |
| `josh run:board` | `[--once \| --chat [--fresh] \| --every <minutes> \| --frame [<frame flags>] \| --serve <port> [--host <address>] [--allow-host <name>]…] [--theme wopr\|trace\|flux\|codec\|skynet\|rk800] [--icons emoji\|letters\|shapes] [--sound on\|off] [--timing]` | automation | files, network | Draw a live board of the running backlogrun, redrawn every second |
| `josh run:board:build` | — | automation | files | Rebuild the web board with the theme add-ons this project installs, for `run:board --serve` |
| `josh run:carry` | `<operation> [arguments...]` | automation | files | Carry one invocation’s budget across its own session cuts |
| `josh run:chain` | `<issue> [--from <stage>] [--unpinned-ok "<reason>"] [--accept-metrics "<reason>"] \| <issue> --join [--fixing] [--from <stage>] [--ship "<title> #<N>"] [--unpinned-ok "<reason>"]` | automation | processes, files, git, network | Open the review, or --join to join, attest, record and recheck it; --ship then ships a clean recheck. Stops at the first refusal with its next action |
| `josh run:cut` | `[--resume] <issue> [--impl] [--handoff <path>]` | automation | files | Cut a lane child before the gate and resume a fresh process |
| `josh run:ending` | `<issue> --output <path> [--repo <owner/repo>]` | automation | network | Classify how a dispatched lane child ended (merged, cut, abandoned, unreadable) |
| `josh run:entry` | `<issue> [--to <command>] [--adopt]` | automation | git, network, files | Open a run in one call: claim the tree, read the budget, bundle the reads, decide the pre-implementation step |
| `josh run:event` | `--append <kind> <text> \| --from\|--follow <n> \| --watch [<n>] \| --last` | automation | files | Append to, read or watch the run’s append-only event stream (--append <kind> <text> \| --from\|--follow <n> \| --watch [<n>] \| --last) |
| `josh run:handoff` | `<keyword> [N\|new ...] --brief-file <path> [--wip <name>] [--held <name>]... [--again] \| brief-path` | automation | processes, files | Hand a workflow keyword typed in a consultation session to a child on the role profile model |
| `josh run:handoff-lanes` | — | automation | processes, files, network | Chain a backlogrun hand-off: cost --cut, the lane reading, run:carry --cut, run:board --chat and run:report --handoff, answering under, cut, blocked or capped |
| `josh run:hold` | `[<issue> [--fullrun \| --prrun \| --halfrun-stop \| --halfrun-round \| --human-review-stop \| --prrun-stop]] \| --adopt <issue>` | automation | files | Claim this working tree for a run, or say which run already holds it |
| `josh run:liveness` | `<issue> --output <path> [options]` | automation | processes | Say whether a delegated unit is still working, or stopped without reporting |
| `josh run:merge` | `<issue> [options]` | automation | git, network | Collapse a backlogrun merge event into one call: confirm the child, do the post-merge steps, offer the next child |
| `josh run:next` | `<issue>` | automation | network | Print the next step a fullrun takes, computed from the run’s state |
| `josh run:observe` | `start <issue> --at <offset>... --sample "<command>" -- <command...> \| sample <issue>` | automation | network, files, processes | Sample a process at times hours apart without holding a lane |
| `josh run:park` | `<issue> --body-file <path> --outcome <next action> \| <issue> --clear \| <issue> --escalate <reason>` | automation | files, network | Park a lane child for a decision or an escalation, or clear the park |
| `josh run:pause` | `<issue> --for <prerequisite>` | automation | git, network, files | Set a run aside while its prerequisite lands first |
| `josh run:pickup` | `[<epic>...]` | automation | processes | Pick the lanes up after a manual cut: launch what the epics offer, then each liveness and the watcher line |
| `josh run:prep` | `<issue> [--summary]` | automation | network | Bundle a run’s pre-edit reads: body, comments, state, dependency scope |
| `josh run:prime` | — | automation | git, network, files, processes | Prepare the primary checkout once before a backlogrun’s first lane: main:sync, latest:if-required, the update stashed, lane:prune, run:tidy |
| `josh run:progress` | `[--once \| --wait] [--interval <minutes>] [--hours <hours>] [--repo <owner/repo>] [--output <path>] \| --mark \| --path` | automation | files | Report an unattended run’s progress once it has gone quiet for an interval |
| `josh run:release` | `[issue\|--force]` | automation | files | Release this working tree's run record |
| `josh run:report` | `[--handoff \| --end [--stopped "<reason>"]]` | automation | files, network, processes | Generate the session-facing report for this invocation from the run’s event stream (merges, parks, cuts) with the release tail — the same text josh notify sends |
| `josh run:review` | `[--code-only] [--unpinned-ok "<reason>"] [--accept-metrics "<reason>"] \| --join [--fixing] [--chunk] \| --pinned \| --push [<slots>]` | automation | processes, files, git, network | Start test:pinned in the background, run the gate and, once it is green, write the /code-review brief to a file, printing its path (--join to join them; it stops on an unpinned change) |
| `josh run:split` | `<issue> (--children <N1,N2,...> [--ordered \| --chain <chain>...] [--order-reason "<chain>: <kind> — <reason>"...] \| --prerequisite <P>) [--title <title>]` | automation | git, network, files | Set a run aside and place its split or prerequisite into an epic in one call |
| `josh run:stale` | — | automation | git, network, files | Remove a stale `in-progress` label no checkout still holds |
| `josh run:status` | `<issue> [--repo <owner/repo>]` | automation | network | Bundle a run’s read-only status: issue state, cost verdict, carry counters |
| `josh run:step` | `[<issue>]` | automation | network, files | Print the run’s next single action, computed from the event stream, carry record and issue state |
| `josh run:tail` | `[<issue> ...]` | automation | git, network | Close a run in one call: return to the default branch, commit the observation ledger, read the citations, decide the release scope |
| `josh run:tidy` | — | automation | git, network, files | Close merged lanes and drop stashes whose issues are all merged |
| `josh run:wake` | `[options]` | automation | processes, notifications | Wake the next session of a cut backlogrun from outside the conversation |
| `josh run:watcher:guard` | — | automation | none | Guard: exits non-zero when lane children are in-flight but the watcher has not pinged recently |
| `josh scratch:path` | `<name>` | automation | files | Print a fresh path of its own for a working file a session passes to a *-file argument |
| `josh scratch:run` | `<path> [args…]` | automation | files, processes | Run a scratch script that may write only to the scratch directory, with no network or child |
| `josh ship` | `"<title> #<N>" [<follow-up-N> ...] [--cite <N>] [--review [--unpinned-ok "<reason>"]] [--detach] [--body-file <path>] [--notify-message <text> \| --notify-message-file <path>] \| --log <N>` | automation | git, network | Ship a change in one call: gate, commit/push/PR, the CI-wait merge and the report bookkeeping, stopping at the first failed step |
| `josh ship:evidence` | `<N> [--fresh] -- <command...>` | automation | files, processes | Run a command and append its invocation and output tail to the ship body draft’s live-evidence section (exits with the command’s code) |
| `josh ship:wait` | `<N>` | automation | files, processes | Wait on a detached ship through its gate and review round 1, so a stop there returns to this session (returned \| passed \| ended \| pending) |
| `josh split:assess` | `[--json]` | automation | none | Measure the branch change size (tests included) and answer the split assessment size question: split \| single |
| `josh split:recover` | `<origin> <child-issue-url>` | automation | network, files | Recover split-child evidence after verifying an existing child URL, split route and parent |
| `josh stash:drop` | `<message>` | automation | git | Drop the stash matching this message, not whichever a shared stack has on top, printing the line that restores it |
| `josh stash:pop` | `<message>` | automation | git | Pop the stash matching this message, not whichever a shared stack has on top |
| `josh stash:push` | `<message>` | automation | git | Stash the working tree, untracked files included, leaving the observation ledger |
| `josh theme:build` | — | automation | files | Bundle a theme add-on repository’s `src/index.ts` into the one `dist/index.js` it exports |
| `josh theme:launch` | `[--dry-run]` | automation | files, git, network, release | Publish a theme add-on repository: kit release, GitHub repository, first npm publish, `publish.yml`, repository settings, Trusted Publisher and, once a pull request has merged into main, the first release, resuming where a run stopped |
| `josh theme:new` | — | automation | files | Start a theme add-on repository, `josh-theme-<name>`, beside the project’s main checkout |
| `josh time` · `josh tm` · **kit only** | `[options]` | maintainer | none | Report where a run's wall clock went: model wait, tool execution, human wait |
| `josh time:density` · `josh tmd` · **kit only** | `[--lanes <n>] [--path <dir>]` | maintainer | none | Report tool calls per round trip across the recent lane sessions |
| `josh tree:status` | — | automation | git, files | Bundle the working tree’s read-only pre-check: branch, status, stash list, run hold |
| `josh tree:sweep` | — | automation | git, files | List the producer work trees under .claude/worktrees/agent-* that can go; --apply removes them |
| `josh upstream:interrupt` | `<finder> <title> --repo <owner/repo> --body-file <path> [--blocks-finder]` | automation | git, network, notifications | Stop for a defect in another package in one call: stash, file the upstream issue, backlink it on the finder, send the confirmation |
| `josh wait` | `[--pid <pid> \| --process <pattern> \| --file <path> \| --result <dir>]` | automation | processes, files | Wait until a pid or process ends or a file exists, or one ship:wait chunk (done \| pending) |
| `josh wip:finish` | `<name> [--after-go \| --no-confirm] [--round <1\|2\|3\|4\|5>] [--accept-metrics <why>]` | automation | processes, files, git, network | Run a wip branch's finish steps in one call — main:merge, metrics totals, check:related, checkpoint; --after-go: lane:limit, gate --whole-tree, review:selfcheck, review:brief. Stops at the first refusal with its next action |
| `josh wip:verdict` | `--record <name> --rounds <1\|2\|3\|4\|5> [--interaction <n>=<disposition>...] [<finding>...]` | automation | files | Record a finished wip branch's gate and review verdicts for the run taking it in |
| `josh ws:local` | `<url> [--seconds <n>] [--keys <key,key…>]` | automation | network | Join a served board's socket on this machine, send draw, and print each message's arrival, size and kind; other hosts are refused |
