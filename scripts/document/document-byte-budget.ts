// The byte ceiling for every agent-read document NO entry reads — the fallback budget, a ratchet.
//
// **This is the secondary budget.** The primary one is the entry total (`entry-read-budget.ts`): a
// document a workflow entry reads is held by that entry's total and carries no ceiling here, so
// neither budget holds it twice. What is left for this list is the documents no entry reads — the
// reference documents a human browses, drawn by `document-reachability.ts` from `read:set`'s output
// rather than by a hand-written table.
//
// Agent-read documents (`.claude/skills/**/*.md`, `prompts/**/*.md` and the `docs/josh-commands*.md`
// references) swell when nothing holds their size — a PR that adds a few lines at a time goes unseen.
// This list is that hold for the unreached ones: `document-byte-budget.test.ts` fails
// `pnpm josh gate` when such a document grows past its recorded ceiling, when the list names a file
// that no longer exists, or when an unreached file has no entry here.
//
// THE RECORDED CEILING IS BLOCK-QUANTIZED — this is what stops parallel command-adding lanes from
// serializing on this file. Each entry's `bytes` is not the document's exact size but the smallest
// multiple of `BLOCK_BYTES` at or above it, and that value IS the ceiling. A document that grows
// within its current block needs no edit here, so most command-adding PRs leave this file untouched
// rather than bumping a shared line; a document that crosses a block boundary bumps to the next
// multiple — the same value from every lane, an identical change git auto-merges, not a hand-picked
// slack unit two branches fight over. Growth is still bounded: the block is the whole of a document's
// headroom, so it cannot swell without a visible, deterministic bump in the diff.
//
// HOW TO RAISE (or LOWER) A CEILING — this file is the only place, on purpose. When the gate reports a
// document over its ceiling, copy the exact value the message names (the next block multiple) into
// that document's entry, in the same PR, so the reason for the growth is visible in the diff a
// reviewer reads. A reduction epic that shrinks a document below a block lowers its entry the same
// way, to the multiple the stale-ratchet message names. Do NOT widen `BLOCK_BYTES` to dodge a bump —
// that loosens every ceiling at once, which is the opposite of the ratchet's purpose.
//
// It is a list of records rather than a path-keyed object because file paths are not valid object
// property names under the naming-convention lint rule.

interface DocumentBudget {
	path: string
	bytes: number
}

// The quantization block. A recorded ceiling is a multiple of this, so a document growing within a
// block needs no edit and one crossing a boundary bumps to the same next multiple from every lane —
// the property that keeps parallel lanes from conflicting on this file. Kept small enough that the
// ratchet still holds growth tightly: the block is the entire headroom a document has before its next
// deterministic bump. Widening it to dodge a bump is the workaround the ratchet exists to forbid, so
// its value is pinned by a test.
const BLOCK_BYTES = 4096

// The smallest multiple of `BLOCK_BYTES` at or above `size` — the recorded ceiling for a document of
// that size. Two lanes that grow the same document into the same block compute the same ceiling, so
// the edit they both make is identical and merges cleanly; a document growing within its block
// computes the ceiling it already has, so it needs no edit at all.
function block_ceiling(size: number): number {
	return Math.ceil(size / BLOCK_BYTES) * BLOCK_BYTES
}

// Recorded byte ceiling of each unreached document — the block multiple at or above its size. Must
// name exactly the documents `document_reachability.unreached_documents()` derives: the test fails on
// a stale entry (a file that no longer exists or that an entry now reads) and on an un-budgeted
// unreached file, so the definition cannot rot as documents move on or off the execution path.
const DOCUMENT_BYTE_BUDGET: ReadonlyArray<DocumentBudget> = [
	// The gate's golden replay check (joshuafolkken/kit#8766) crossed the 4096 block. The row for
	// theme-finish.md crossed the 8192 one: the user authorised raising the skill's ceiling rather
	// than trimming it (2026-11-29, as relayed to the producing agent).
	{ path: '.claude/skills/board-theme/SKILL.md', bytes: 12_288 },
	{ path: '.claude/skills/board-theme/render-cost.md', bytes: 4096 },
	// The rules for serving the board to a remote client (the user's, 2026-11-29).
	{ path: '.claude/skills/board-theme/serve-design.md', bytes: 4096 },
	// Reproducing the original: one scene an event, the audit and its closing list. Crossed the 4096
	// block with each stage's scope (work tree only; what lands on main), under the user's standing
	// permission to raise rather than trim (2026-11-29).
	// The theme authors' skill, shipped as the josh-theme plugin (S8).
	{ path: '.claude-theme/skills/board-theme-author/SKILL.md', bytes: 8192 },
	{ path: '.claude-theme/skills/board-theme-author/theme-fidelity.md', bytes: 8192 },
	// An effect's time, motion and frame rate (the user's rules, 2026-12-05). Crossed the 4096 block
	// with periods of an effect's own (`next_change`) and the boundary rules, its checking split out.
	{ path: '.claude-theme/skills/board-theme-author/theme-motion.md', bytes: 8192 },
	// Checking and reporting a motion change, split out of theme-motion.md (2026-12-06).
	{ path: '.claude/skills/board-theme/theme-motion-check.md', bytes: 4096 },
	// The finish stage's rules: wording, reading time, placing, working (the user's, 2026-11-29).
	{ path: '.claude-theme/skills/board-theme-author/theme-finish.md', bytes: 4096 },
	// The theme rules, sound and wiring split out of SKILL.md (joshuafolkken/kit#8917). The rules,
	// the sound and the video file each crossed a block when the sentences shortened to make room
	// for the session's rules went back to their wording: the user authorised raising the skill's
	// ceilings rather than trimming (2026-11-29, as relayed to the producing agent).
	{ path: '.claude-theme/skills/board-theme-author/theme-rules.md', bytes: 12_288 },
	// The sound-fitting rules split out of theme-video.md verbatim at the user's request (2026-12-10):
	// judging, slots and reporting here, measuring and building in the fit file. The check file
	// crossed the 8192 block with the lessons from ear reviews (2026-12-10).
	{ path: '.claude-theme/skills/board-theme-author/theme-sound-check.md', bytes: 12_288 },
	// The fit file crossed the 12288 block with the strong-room checks and the ratio pass criteria
	// (2026-12-12, approved by the user).
	{ path: '.claude-theme/skills/board-theme-author/theme-sound-fit.md', bytes: 16_384 },
	// The pre-hand-back checklist and the report table split out of theme-sound-check.md (2026-12-10).
	{ path: '.claude-theme/skills/board-theme-author/theme-sound-report.md', bytes: 8192 },
	// Crossed the 8192 block with the scene rules' precedence over the per-event shape (2026-12-06),
	// the 12288 one with the voice-masking rule (2026-12-13).
	{ path: '.claude-theme/skills/board-theme-author/theme-sound.md', bytes: 16_384 },
	// Exporting a theme to an add-on repository (2026-12-13). Crossed the 4096 block with D's hand-over
	// of add-on step 4 and the merge to the add-on's main (2026-12-13), raised one block per
	// `residency.md` → "at-ceiling".
	{ path: '.claude/skills/board-theme/theme-export.md', bytes: 8192 },
	// The add-on session's steps and prompts, split out of theme-export.md B (2026-12-13); back under
	// the 8192 block after its later edits, so lowered to it (2026-12-13).
	{ path: '.claude/skills/board-theme/theme-export-addon.md', bytes: 8192 },
	// The add-on session's pitfalls, split out of theme-export-pitfalls.md (2026-12-13). Crossed the
	// 8192 block with D's release, PR-label, npm trust and Trusted Publisher entries (2026-12-13),
	// raised one block per `residency.md` → "at-ceiling".
	{ path: '.claude/skills/board-theme/theme-export-addon-pitfalls.md', bytes: 12_288 },
	// Its step 4 and older-repository entries, split out at the 8192 ceiling (2026-12-13). Crossed the
	// 4096 block with the release-age, test-script, main-commit and osv-scanner entries (2026-12-13),
	// raised one block per `residency.md` → "at-ceiling".
	{ path: '.claude/skills/board-theme/theme-export-addon-pitfalls-upkeep.md', bytes: 8192 },
	// One entry per theme export failure, growing with each export (2026-12-13).
	{ path: '.claude/skills/board-theme/theme-export-pitfalls.md', bytes: 4096 },
	{ path: '.claude/skills/board-theme/theme-split.md', bytes: 4096 },
	// Building a theme from a gameplay video (joshuafolkken/kit#9096); its sound rules moved to
	// theme-sound-fit.md and theme-sound-check.md (2026-12-10).
	{ path: '.claude-theme/skills/board-theme-author/theme-video.md', bytes: 8192 },
	// Crossed the 4096 block with demo mode's switches, the served page's FPS entry and the colour of a
	// new mark (2026-12-06), raised one block per `residency.md` → "at-ceiling".
	{ path: '.claude/skills/board-theme/theme-wiring.md', bytes: 8192 },
	{ path: '.claude/skills/dependency-update/SKILL.md', bytes: 4096 },
	{ path: '.claude/skills/epic-commands/SKILL.md', bytes: 8192 },
	{ path: '.claude/skills/epic-commands/epic-bundle.md', bytes: 4096 },
	{ path: '.claude/skills/epic-commands/execution-waves.md', bytes: 4096 },
	{ path: '.claude/skills/verify-ui/SKILL.md', bytes: 4096 },
	{ path: '.claude/skills/workflow-commands/backlogrun-handoff-report.md', bytes: 4096 },
	{ path: '.claude/skills/workflow-commands/fullrun-steps.md', bytes: 8192 },
	{ path: '.claude/skills/workflow-commands/into-target.md', bytes: 4096 },
	{ path: '.claude/skills/workflow-commands/issue-comments.md', bytes: 8192 },
	{ path: '.claude/skills/workflow-commands/issue-fold-existing.md', bytes: 4096 },
	{ path: '.claude/skills/workflow-commands/needs-human-review.md', bytes: 4096 },
	// Crossed the 8192 block with the one-shot filing word's carry past unrelated prompts (joshuafolkken/kit#10010).
	{ path: '.claude/skills/workflow-commands/observation-filing.md', bytes: 12_288 },
	{ path: '.claude/skills/workflow-commands/observation-ledger.md', bytes: 8192 },
	{ path: '.claude/skills/workflow-commands/prerequisite.md', bytes: 8192 },
	{ path: '.claude/skills/workflow-commands/target-repository.md', bytes: 4096 },
	{ path: '.claude/skills/workflow-commands/working-tree-hold.md', bytes: 8192 },
	// `command:derive`'s usage section (joshuafolkken/kit#4970) crossed the 45056 block.
	// `ui:shot`'s usage section (joshuafolkken/kit#5633) crossed the 49152 block.
	// `usage:tee`'s usage section (joshuafolkken/kit#6316) crossed the 53248 block.
	// `issue:consolidate`'s usage section (joshuafolkken/kit#6609) crossed the 57344 block.
	// `session:resume`'s usage section (joshuafolkken/kit#9076) crossed the 61440 block.
	// `producer:brief`'s `--owns` / `--others` (2026-12-05, no-filing F28) crossed the 65536 block.
	// `measure:weekly`'s usage section (joshuafolkken/kit#9568) crossed the 65536 block.
	// The release bundle's install-free `create-release` job (joshuafolkken/kit#9793) crossed the 69632 block.
	// Main arrived over the 69632 block (the #9793 checkpoint); raised one block in joshuafolkken/kit#9815's
	// lane, the value any lane would copy.
	{ path: 'docs/josh-commands-automation.md', bytes: 73_728 },
	// The run reference crossed a block in eleven lanes (joshuafolkken/kit#4775 …
	// joshuafolkken/kit#6540), so joshuafolkken/kit#6676 split its board, lane and session commands
	// into pages of their own, each at its smallest block.
	// The drive's own `run:stalled` retry under `run:add --retry` (joshuafolkken/kit#7076) crossed the 53248 block.
	// `run:park`'s required `--outcome` in its example (joshuafolkken/kit#7850) crossed the 57344 block.
	// `run:add --retry --withdrawn` (joshuafolkken/kit#8619) crossed the 61440 block.
	// `run:park`'s design-consultation refusal (joshuafolkken/kit#9546) crossed the 65536 block.
	{ path: 'docs/josh-commands-run.md', bytes: 69_632 },
	// The finished rows' icons, `⏩` already done among them (joshuafolkken/kit#7095), crossed the 20480 block.
	// The parked row's next action from `run:park --outcome` (joshuafolkken/kit#7850) crossed the 24576 block.
	// `run:board --timing` (joshuafolkken/kit#7929) crossed the 28672 block.
	// `run:board --theme matrix` (joshuafolkken/kit#8354) crossed the 32768 block.
	// `run:board --icons` (joshuafolkken/kit#8505) crossed the 36864 block.
	// `josh board:compare` (joshuafolkken/kit#8754) crossed the 40960 block.
	// The old themes' options gave way to the theme host's (joshuafolkken/kit#8917), back under 40960.
	// `run:board --serve` / `--host`, the board drawn in a browser (joshuafolkken/kit#9182), crossed the
	// 40960 block again: the user approved raising the ceiling for its usage text.
	// Main's page grew past 45056 through joshuafolkken/kit#9304, so #9300's sync met it over the ceiling;
	// the recorded block is raised to the next multiple, the same value any lane would copy. The board's
	// sound preparer (design F) then stated the prune's size-cap bound and its staging-file pass there.
	// The frame ceiling, demo mode's `f` / `c` switches and the no-theme typing (2026-12-06) crossed the
	// 53248 block, raised one block per `residency.md` → "at-ceiling"; `board:ear pitch` (2026-12-13)
	// crossed the 57344 block, raised one more; back under it after the take-in of main (2026-12-13),
	// so lowered to it. The release gate's `📅 <PR>` row (2026-12-15) crossed it again, raised one block;
	// removing the built-in magi theme (#9651) took it back under, so lowered to it.
	// `run:handoff`'s settled-brief removal line (joshuafolkken/kit#9815) crossed it again, raised one block.
	{ path: 'docs/josh-commands-board.md', bytes: 61_440 },
	// The `concurrent lanes` table's core-wait columns (joshuafolkken/kit#7550) crossed the 32768 block.
	// `josh lane:phases` (joshuafolkken/kit#8287) crossed the 36864 block.
	{ path: 'docs/josh-commands-lane.md', bytes: 45_056 },
	// `cost:audit`'s dated period and usage breakdown (joshuafolkken/kit#7042) crossed the 16384 block.
	// `josh scratch:run` (joshuafolkken/kit#8263) crossed the 20480 block.
	// `josh http:local` (joshuafolkken/kit#9425) crossed the 24576 block.
	{ path: 'docs/josh-commands-session.md', bytes: 28_672 },
	// `josh effect:audit` (joshuafolkken/kit#4958) and `issue:priority`'s usage section (joshuafolkken/kit#4960) crossed the 57344 block;
	// `josh prose:stale` (joshuafolkken/kit#5287) crossed the 61440 block; `josh diff:summary`
	// (joshuafolkken/kit#5547) crossed the 65536 block; solo evidence in `backlog:triage`
	// (joshuafolkken/kit#6463) crossed the 73728 block; the drive's sample wait (joshuafolkken/kit#6503)
	// crossed the 77824 block; `issue:fold-existing --found-during` (joshuafolkken/kit#6641) crossed the 81920 block;
	// `--adopt`'s park loop (joshuafolkken/kit#7820) crossed the 86016 block;
	// `backlog:plan --pending-publication` (joshuafolkken/kit#8087) crossed the 90112 block;
	// `issue:rework-candidates` and `issue:file`'s rework check (joshuafolkken/kit#8799) crossed the 94208 block;
	// `backlog:triage --adopt-all` (joshuafolkken/kit#9485) crossed the 98304 block;
	// `stash:drop` crossed the 102400 block.
	{ path: 'docs/josh-commands-backlog.md', bytes: 106_496 },
	// `run:merge` withdrawing a lane closed without a merge (joshuafolkken/kit#4916) crossed the 53248 block;
	// `gate --static-group` (joshuafolkken/kit#5215) crossed the 57344 block; `lint:rule`'s usage span
	// (joshuafolkken/kit#5664) crossed the 61440 block; `test:related`'s own-change hub
	// (joshuafolkken/kit#6193) crossed the 65536 block; project gate steps narrowed by `paths`
	// (joshuafolkken/kit#7205) crossed the 69632 block; one gate per worktree (joshuafolkken/kit#8846)
	// crossed the 73728 block; `board:smooth-check` (the smooth board's on/off boundary check) crossed
	// the 77824 block.
	{ path: 'docs/josh-commands.md', bytes: 81_920 },
	// The auto-retry of every `run:stalled` cause (joshuafolkken/kit#7076) crossed the 8192 block; the
	// single source of what to type to start an Issue crossed the 12288 block.
	{ path: 'docs/labels-and-run-states.md', bytes: 16_384 },
	// Crossed the 4096 block with the scripts/tools distribution boundary and its per-pair sources
	// (joshuafolkken/kit#9555).
	{ path: 'prompts/coding-standards.md', bytes: 8192 },
	{ path: 'prompts/collaboration-workflow/file-edits.md', bytes: 4096 },
	{ path: 'prompts/collaboration-workflow/gh-rest.md', bytes: 4096 },
	{ path: 'prompts/collaboration-workflow/glossary.md', bytes: 4096 },
	{ path: 'prompts/collaboration-workflow/issue-citation.md', bytes: 4096 },
	// The priority declaration and its criteria (joshuafolkken/kit#4383) crossed the 8192 block; the
	// causing-lane declaration and criteria F / G (joshuafolkken/kit#4749) crossed the 12288 one; the
	// premise row (joshuafolkken/kit#7021) crossed the 16384 one; the before-merge criterion of the
	// human-judgement declaration (joshuafolkken/kit#8246) crossed the 20480 one.
	// The template's en column (joshuafolkken/kit#7211); the declared-order kind rows
	// (joshuafolkken/kit#8636) crossed the 8192 one — the table mirrors every key, so it cannot shrink.
	{ path: 'prompts/collaboration-workflow/issue-template.en.md', bytes: 12_288 },
	// The release gate's declaration row (2026-12-15) crossed the 24576 block, raised one block.
	{ path: 'prompts/collaboration-workflow/issue-template.md', bytes: 28_672 },
	{ path: 'prompts/collaboration-workflow/lane-instructions.md', bytes: 4096 },
	// The standing weekly measurement Issue's section (joshuafolkken/kit#9568) crossed the 4096 block.
	{ path: 'prompts/collaboration-workflow/measurement.md', bytes: 8192 },
	// The work-branches split-off bullet, the in-session root-cause proposal and the pending decisions
	// asked with the finish go (2026-12-15) crossed the 8192 block (residency.md → "at-ceiling").
	// The table-then-hand-over rule for a Tier A recommendation and the pointer to the mid-work bug
	// routing (2026-12-19) crossed the 12288 block (residency.md → "at-ceiling").
	{ path: 'prompts/collaboration-workflow/no-filing.md', bytes: 16_384 },
	// decision-autonomy took the no-wait Tier A item for no-filing and bug-fix work (2026-12-19);
	// raised one block (residency.md → "at-ceiling").
	{ path: 'prompts/collaboration-workflow/operating-rules.md', bytes: 16_384 },
	{ path: 'prompts/collaboration-workflow/output-bounds.md', bytes: 8192 },
	{ path: 'prompts/collaboration-workflow/overview.md', bytes: 4096 },
	{ path: 'prompts/collaboration-workflow/plan-comment.md', bytes: 4096 },
	// #7854: concise-reply's hand-back and recommendation lines, durable-rules' guard line.
	// #9004: concise-reply's close line names when the nothing-left close may be written.
	// #9300: the keyword-during-in-flight-work confirmation rule crossed the 20480 block; raised one
	// block rather than compacting adjacent sentences (owner decision), whose loss it was meant to avoid.
	// #9305: the no-filing procedure moved to no-filing.md, read when a no-filing request arrives.
	// measured-figures took the paired speed comparison, the relayed-fact check and the remaining-time
	// answer; raised one block (residency.md → "at-ceiling").
	// consult-vs-execute took the rule that a question about running work changes nothing until
	// ordered; the document sat at its ceiling, so raised one block (residency.md → "at-ceiling").
	// concise-reply's command line took the check of a command's usage and documented procedure
	// before handing it; the document sat at its ceiling, so raised one block (residency.md → "at-ceiling").
	// concise-reply took the agent-instruction gap check and the command-block placement (2026-12-15);
	// raised one block (residency.md → "at-ceiling").
	// concise-reply's pending-decision table (shown above the close each reply) met main's
	// design-consultant table line in one merge; the document sat at its ceiling, so raised one block.
	// concise-reply took the reply-URL line (the Stop rule `reply-url`); the document sat at its
	// ceiling, so raised one block (residency.md → "at-ceiling").
	// #9867: concise-reply's close shrank to the next-step line alone; the section halved, so lowered.
	// concise-reply's in-progress Tier A rows and consult-vs-execute's single-recommendation hand-over
	// and mid-work bug routing (2026-12-19); raised one block (residency.md → "at-ceiling").
	{ path: 'prompts/collaboration-workflow/principles.md', bytes: 32_768 },
	{ path: 'prompts/collaboration-workflow/proposal-request.md', bytes: 4096 },
	// The no-filing progress report's format moved here from the hook's progress rule, which now points
	// at it; the document sat at its ceiling, so raised one block (residency.md → "at-ceiling").
	// The progress report's A and D tables joined the A rows' checking material (2026-12-06), raised
	// one block (residency.md → "at-ceiling").
	{ path: 'prompts/collaboration-workflow/report-format.md', bytes: 20_480 },
	{ path: 'prompts/collaboration-workflow/residency.md', bytes: 8192 },
	// The trigger-plus-pointer line the rule-body refusal names (2026-12-06), raised one block.
	{ path: 'prompts/collaboration-workflow/rule-delivery.md', bytes: 8192 },
	{ path: 'prompts/collaboration-workflow/shell-body.md', bytes: 4096 },
	{ path: 'prompts/collaboration-workflow/turn-batching.md', bytes: 4096 },
	{ path: 'prompts/collaboration-workflow/upstream-interrupt.md', bytes: 8192 },
	{ path: 'prompts/collaboration-workflow/wip-cap.md', bytes: 8192 },
	{ path: 'prompts/performance.md', bytes: 4096 },
	{ path: 'prompts/refactoring.md', bytes: 8192 },
	{ path: 'prompts/review-rubric.md', bytes: 12_288 },
	{ path: 'prompts/review.md', bytes: 16_384 },
	{ path: 'prompts/sonar-hotspot-handling.md', bytes: 8192 },
	{ path: 'prompts/testing-guide.md', bytes: 12_288 },
]

// The recorded ceiling for one path, or undefined when it carries no budget entry.
function recorded_bytes_for(relative_path: string): number | undefined {
	return DOCUMENT_BYTE_BUDGET.find((entry) => entry.path === relative_path)?.bytes
}

// The bytes an entry has left before its ceiling — the recorded ceiling minus the document's current
// size. Negative when the document is already over. `josh bytes` prints it as the headroom before an
// edit, the same number `josh lines` prints for code lines.
function remaining_bytes(recorded_bytes: number, current_bytes: number): number {
	return recorded_bytes - current_bytes
}

// The failure message the size test raises — names the file, its current byte size, its recorded
// ceiling, and where to raise it (this file), per the acceptance criteria.
//
// **It names the exact value to record**: the recorded ceiling is the block multiple at or above the
// document's size, so the number to write is `block_ceiling(current)` — a reader raising the ceiling
// copies it rather than computing it by hand. Two lanes that both cross into the same block copy the
// same value, so the edit they make merges without conflict.
// The way out never trims existing sentences to make room (`residency.md` → "at-ceiling").
const SPLIT_HINT = 'Split a section into a new document read when it is used'
const NO_TRIM_HINT =
	'never trim or merge existing sentences to make room (prompts/collaboration-workflow/residency.md → "at-ceiling")'

function over_budget_message(
	relative_path: string,
	current_bytes: number,
	recorded_bytes: number,
): string {
	const ceiling = recorded_bytes.toString()
	const current = current_bytes.toString()
	const next = block_ceiling(current_bytes).toString()
	const raise_hint = `raise its recorded size to ${next} in scripts/document/document-byte-budget.ts so the reason shows in the PR diff`

	return `${relative_path} is ${current} bytes, over its ${ceiling}-byte ceiling. ${SPLIT_HINT}, or ${raise_hint}; ${NO_TRIM_HINT}.`
}

// The failure message the staleness test raises. A recorded ceiling more than a block above the
// document's actual size is a stale-loose ratchet: the document shrank across a block boundary and
// its record was never lowered, so the ceiling no longer holds the reduction. It names the file,
// its recorded ceiling, its actual size, and the block multiple to lower the record to.
function stale_budget_message(
	relative_path: string,
	recorded_bytes: number,
	current_bytes: number,
): string {
	const recorded = recorded_bytes.toString()
	const current = current_bytes.toString()
	const next = block_ceiling(current_bytes).toString()
	const lower_hint = `lower its recorded size to ${next} in scripts/document/document-byte-budget.ts so the ratchet holds the reduction`

	return `${relative_path} records ${recorded} bytes but is ${current}, more than a block above actual. ${lower_hint}.`
}

const document_byte_budget = {
	DOCUMENT_BYTE_BUDGET,
	BLOCK_BYTES,
	block_ceiling,
	over_budget_message,
	recorded_bytes_for,
	remaining_bytes,
	stale_budget_message,
}

export type { DocumentBudget }
export { document_byte_budget }
