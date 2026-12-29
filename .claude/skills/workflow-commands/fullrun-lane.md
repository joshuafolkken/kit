# Headless lane child

- Read this entry for a fresh `fullrun #N` lane child; follow a resume prompt before entry reads. Do not read `SKILL.md`, `fullrun.md` or `entry-sequence.md`.
- Run `pnpm josh run:entry <N>` first. Follow its hold, stage and prep verdicts; `start: reached` stops, `start: gate` enters the verification chain without planning or implementation; `at: pr-returned` → its `=== returned for a fix ===` lines (`scripts/run/entry/run-pr-return.ts`). Follow `run:cut --resume`'s printed section when resuming.
- Otherwise run `pnpm josh run:step <N>` and carry out its next action and printed governing section. Read `fullrun-steps.md` only for the named step's detail.
- Before implementation, present the work summary and tests (`prompts/collaboration-workflow/report-format.md`). Follow prep's investigation dispatch; read only edit targets in the main line.
- A no-diff investigation Issue (deliverable is a comment) → end with `pnpm josh run:cut <N> --deliverable <comment-url>` (`docs/josh-commands-run.md` → "`josh run:cut`").
- Sampling a process hours apart, or a resumed Issue with a `run:observe` record → `docs/josh-commands-run.md` → "`josh run:observe`".
- Before the gate, issue `pnpm josh run:cut <N>` alone. Follow its printed section; the verification and shipping chain is printed by `run:step` / `run:chain` (`chain-rule.md` → "A lane child"). `followup.md` → "Run `pnpm josh followup`" is printed by that command; do not fetch it.
- Before detaching shipping, read `background-commands.md` → "Background the gate and push".
- A decision, split, prerequisite or failure that needs a person or parent → read `backlogrun-park.md` → "park and continue". Do not ask a person, send a confirmation notification, or file follow-up Issues; return observations to the parent.
- Stopping without `run:park` while waiting on a person → last line `停止: 確認待ち` / `停止: 人の作業` (`scripts/run/merge/run-merge-decision.ts`). Command timeout or environment trouble (sleep, load) → neither line, so it is retried (`scripts/run/park/run-stalled.ts`).
- Do not start a progress watcher, update dependencies, run the parent's retrospective, or merge/carry the batch. The parent owns those actions.
- Exception: the acceptance criteria name a package to update → `pnpm update --latest <package>` in the lane, that one package only, its `HELD_BACK_PACKAGE_NAMES` entry (never an `overrides` one) lifted in the same diff.
- After that update → in kit, regenerate `THIRD-PARTY-NOTICES` (`tools/license/notices-cli.ts`); then `.claude/skills/dependency-update/SKILL.md`; `josh latest` stays refused in a lane.
- Files passed as `*-file` arguments go under `.josh/tmp/`. Fetch one document per call with `pnpm josh doc:read <file>`; a pointer `X.md` → "Heading" is read with `pnpm josh doc:section <file.md> "<heading>"` at that section only.
