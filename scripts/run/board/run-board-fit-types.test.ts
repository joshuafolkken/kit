import { describe, expectTypeOf, it } from 'vitest'
import type {
	FrameParts as FitFrameParts,
	PlanSection as FitPlanSection,
	SectionKey as FitSectionKey,
} from './run-board-fit'
import type { Foldable, FrameParts, PlanSection, SectionKey } from './run-board-fit-types'

// The parts a frame is fitted from: the fit module hands them on as its own, and a folded section
// carries the count of the rows its heading stands for.

describe('run_board_fit_types', () => {
	it('is what the fit module exports', () => {
		expectTypeOf<FitFrameParts>().toEqualTypeOf<FrameParts>()
		expectTypeOf<FitPlanSection>().toEqualTypeOf<PlanSection>()
		expectTypeOf<FitSectionKey>().toEqualTypeOf<SectionKey>()
	})

	it('counts the rows a folded section holds', () => {
		expectTypeOf<PlanSection['folded_rows']>().toEqualTypeOf<number | undefined>()
		expectTypeOf<PlanSection>().toExtend<Foldable>()
	})
})
