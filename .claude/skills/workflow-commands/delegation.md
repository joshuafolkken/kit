# Delegation decisions — the procedure

**Ask before delegating any step of a run**, and use what it answers:

```bash
pnpm josh delegate <step>   # → delegate | keep ; the reason on stderr
pnpm josh delegate --list   # the enumeration, and what was rejected and why
```

**Never decide it yourself. Anything not on the list is `keep`.** A step earns its place by naming
**how a wrong result is caught** cheaply in the parent tier, not merely by being unlikely to fail
(`docs/josh-commands-backlog.md` → "`josh delegate`").

**The mechanism is not the unit.** `pnpm josh delegate` covers a run step, a file-disjoint Step 0
implementation unit (`pnpm josh fanout`), and `epic-child` — an epic's child and a named issue of a
`backlogrun` alike. Do not add a second batch-child mechanism. Read `backlogrun-child.md` → "Each child
runs in a delegated unit" at child dispatch; `backlogrun-steps.md` → "Named issues run first, in parallel"
applies to named issues. `docs/josh-commands-backlog.md` → "`josh fanout`" carries file-disjoint dispatch.

**`followup-filing` delegates the late review-finding filing chain** with the parent's finding text;
the parent verifies the new Issue using `pnpm josh issue:state <new>`. For `epic-child`, the parent
likewise verifies `pnpm josh issue:state <N>` after the unit returns. Read `human_review:` too: an open
`needs-human-review` child is the authorized stop (`needs-human-review.md`), not a failed child. The per-entry
classification lives in `backlogrun-child.md` → "Each child runs in a delegated unit".

## The pre-implementation reading — what goes to a unit, and from which file

**Delegate reading that explains the Issue's subject; keep reading files this run will edit in the
main line.** The unit returns conclusions with `file:line` citations, never file text. It runs only
a probe script the brief names, its output returned (`.claude/agents/investigator.md`).

**Subject reading beyond the edit targets → dispatch the unit before the first read**
(`pnpm josh run:prep` → `=== investigation ===`). **The threshold is 3 files, and it is a count, not a
forecast** — where the guard refuses, not a budget. Brief the unit on what was already read.
**A delegation resets the counter rather than spending it**; the `investigation` row of
`pnpm josh rule:list` refuses the threshold call, in a lane child too (`pnpm josh delegate --list`).

**Dispatch the unit as the `investigator` agent** (`kit:investigator` in a consumer) — read-only, on
the `model` its definition names, briefed with the planned change and tests (what it returns:
`.claude/agents/investigator.md`). A `general-purpose` or `Explore` dispatch that investigates is
briefed to return what that file asks for too. `producer`'s model: its definition.

**The main line does not idle while the unit reads** — the reads of files this run will edit go in
the same message; the hook moves a background dispatch to the foreground (the
`investigator-foreground` row of `pnpm josh rule:list`); then verify the unit's
cited lines. Independent units launch together; one needing another's answer waits.

**When the Issue already names the file, function or rule, read that edit target in the main line.**
It is not `survey`, and it is not `diagnosis`: the unit describes how the subject works;
the main line decides what that means and what to change.

## A `general-purpose` subagent names its model

**A `general-purpose` dispatch sets `model`** — `sonnet` for routine work, `opus` for judgment. One
with no `model` is given `sonnet` by the hook (the `agent-model` row of `pnpm josh rule:list`).

## A consultation main line hands its investigation to a unit

**With no launcher role, broad reading → an investigation-model unit** — Claude
`JOSH_INVESTIGATION_MODEL`, Codex `gpt-6.1-sol` (`consultation-investigation` rows).
Narrow checks of its own: up to 2 files read and not edited and 2 search turns per unit (a
one-file `grep -n` is free; a dispatch resets both); the 3rd goes in the next brief — the
`investigation` guard refuses it (`scripts/delegation/delegation-policy.ts`).
A tree search printing file names only (`grep -rl` / `rg -l` / `--files-with-matches`, `| head`
included) counts in that window: the 1st and 2nd pass, the 3rd is refused. Any other tree search
(a directory argument or a recursive flag) is refused from the first call
(`scripts/rules/consultation-investigation.ts`). To extract from or rewrite a temp
file you wrote, use `Read` / `Write`; `node -e` always counts as broad.
Terminal UI render → `verify-ui` (narrow).
Design on `claude-opus-5-5` → `kit:design-consultant` (`.claude/agents/design-consultant.md`).
A launched session's `### 方式の選択` plan or `needs-decision` park → the same unit first
(`scripts/agent/design-consultation.ts`).

### A design-consultant brief names its evidence and a reply limit

A brief to `kit:design-consultant` states the `file:line` places the decision rests on and a reply line limit.
A question that needs reading goes to `investigator` (Sonnet) first; its `file:line` conclusion goes into the brief.
No hook caps the consultant's reads (`.claude/agents/design-consultant.md`).
One week after merge, repeat the design-consultant cost measurement of `joshuafolkken/kit#10044` (its method is on that Issue) and record calls per consultation (was 10.24) and read cache write per consultation (was $0.196).

## A design decision goes to the design model

A line starting `Auto-decided:`, a table column named exactly `推奨と理由`, or a prompt request word
(`JOSH_DESIGN_PROMPT_WORDS`) → `kit:design-consultant` on `JOSH_DESIGN_MODEL` in the same turn, from
a main line not on that model (`scripts/rules/design-consultation.ts`). Free prose, an operational
`Auto-decided（運用）:` line and an operational `推奨と理由（運用）` column are not caught. Dispatch it
before writing the table and hold the table until it returns (`principles.md` → "concise-reply").
