import { run_step } from '#scripts/run/step/run-step'
import { run_step_section_table } from '#scripts/run/step/run-step-section-table'
import { describe, expect, it } from 'vitest'
import { backlogrun_parent_read_set } from './backlogrun-parent-read-set'
import { document_section } from './document-section'
import { entry_read_set } from './entry-read-set'
import { lane_child_read_set } from './lane-child-read-set'

// joshuafolkken/kit#2256. The `backlogrun` parent reads a trimmed set the way the lane child does:
// the `SKILL.md` sections only an implementing entry uses are read at the section level, not whole.
// What is pinned here is that the trim is real and derived — built off `backlogrun`'s own entry
// figures — and, above all, that the parent does not drop a section it actually needs.

const ROOT = process.cwd()
const BACKLOGRUN = 'backlogrun'
const NOTHING = 0

// The sections the parent genuinely uses, so dropping any of them would be a bug the resolution test
// cannot catch (a real heading reads fine yet the parent still needs it). §0 carries the parent's
// session-cut / resume paragraph, and §2's table the triggers of the parent's delegation, prefix,
// filings, backgrounded children and human-review classification (joshuafolkken/kit#3174).
const PARENT_NEEDS: ReadonlyArray<string> = [
	'0. The rule that fires before any of them — explicit invocation',
	'2. What every one of them shares',
]

function skill_bytes(report: ReturnType<typeof backlogrun_parent_read_set.costed>): number {
	return report.files.find((one) => one.file === entry_read_set.SKILL_FILE)?.cost.bytes ?? NOTHING
}

describe('backlogrun_parent_read_set.costed — the SKILL.md section trim', () => {
	const skill = document_section.read_optional(
		entry_read_set.document_path(ROOT, entry_read_set.SKILL_FILE),
	)

	// Every unused section must resolve: a miss would silently under-count the saving and leave the
	// parent reading the section whole, so this pins that every heading is one the document carries.
	it.each([...backlogrun_parent_read_set.UNUSED_SKILL_SECTIONS])(
		'resolves the unused section %j',
		(heading) => {
			expect(document_section.section(skill ?? '', heading)).toBeDefined()
		},
	)

	// The core guard: a section the parent needs must never be in the dropped set. If a later edit
	// moves one of these into UNUSED_SKILL_SECTIONS, this fails — which is the "dropped a needed
	// section" case the resolution test above cannot see.
	it.each([...PARENT_NEEDS])('keeps the section %j the parent needs', (heading) => {
		// Resolve it first, so a mistyped heading here cannot pass the drop guard trivially.
		expect(document_section.section(skill ?? '', heading)).toBeDefined()
		expect(backlogrun_parent_read_set.UNUSED_SKILL_SECTIONS).not.toContain(heading)
	})

	it('keeps the interactive entry while the lane child uses its dedicated entry', () => {
		expect(skill_bytes(backlogrun_parent_read_set.costed(ROOT))).toBeGreaterThan(NOTHING)
		expect(skill_bytes(lane_child_read_set.costed(ROOT))).toBe(NOTHING)
	})
})

describe('backlogrun_parent_read_set.costed — the reduction', () => {
	it('charges the parent less for SKILL.md than a full backlogrun read', () => {
		const base = entry_read_set.costed(ROOT, BACKLOGRUN)
		const base_skill = base.files.find((one) => one.file === entry_read_set.SKILL_FILE)?.cost.bytes

		expect(skill_bytes(backlogrun_parent_read_set.costed(ROOT))).toBeLessThan(base_skill ?? NOTHING)
	})

	it('drops the entry read below the untrimmed backlogrun entry', () => {
		const trimmed = backlogrun_parent_read_set.costed(ROOT).scoped.tokens
		const base = entry_read_set.costed(ROOT, BACKLOGRUN).scoped.tokens

		expect(trimmed).toBeLessThan(base)
	})

	it('keeps the scoped read at or below the whole read', () => {
		const report = backlogrun_parent_read_set.costed(ROOT)

		expect(report.scoped.tokens).toBeLessThanOrEqual(report.whole.tokens)
	})

	it('reports under the backlogrun label, and drops only the child stages documents', () => {
		const report = backlogrun_parent_read_set.costed(ROOT)
		const reached = backlogrun_parent_read_set.REACHED_POINT_OF_USE
		const skipped = new Set(['background-commands.md', 'chain-rule.md', 'fullrun.md'])
		const base = entry_read_set.costed(ROOT, BACKLOGRUN, reached)

		expect(report.entry).toBe(BACKLOGRUN)
		expect(report.point_of_use.map((one) => one.file)).toEqual(
			base.point_of_use.map((one) => one.file).filter((file) => !skipped.has(file)),
		)
	})
})

// joshuafolkken/kit#7139: the sections `run:step` prints at the parent's stages are the ones
// `read:set backlogrun` charges, and a child stage's document is the lane child's, not the parent's.
describe('backlogrun_parent_read_set — the stages match run:step', () => {
	const report = backlogrun_parent_read_set.costed(ROOT)
	const child = lane_child_read_set.costed(ROOT)
	const CHILD_STAGE_KEYS = [run_step.IMPLEMENT, 'ship', 'run:review']

	it.each(backlogrun_parent_read_set.printed_sections())(
		'charges the printed section $file → $heading',
		({ file, heading }) => {
			const row = report.point_of_use.find((one) => one.file === file)

			expect(row?.heading.split('" + "')).toContain(heading)
			expect(row?.is_resolved).toBe(true)
		},
	)

	it.each(CHILD_STAGE_KEYS)('leaves the child stage %j to the lane child', (key) => {
		const file = run_step_section_table.GOVERNING_SECTIONS.get(key)?.document ?? ''
		const charged = [...child.files, ...child.point_of_use].map((one) => one.file)

		expect(report.point_of_use.map((one) => one.file)).not.toContain(file)
		expect(charged).toContain(file)
	})
})
