import { describe, expectTypeOf, it } from 'vitest'
import type {
	IntroDefinition,
	Score,
	ThemeAddonNames,
	ThemeDefinition,
} from './run-board-theme-host-addon'

// The theme definitions' contract: types only, checked as types.

describe('run-board-theme-host-addon', () => {
	it('gives a row its name, intro, sounds and score', () => {
		expectTypeOf<ThemeDefinition['intro']>().toEqualTypeOf<IntroDefinition>()
		expectTypeOf<ThemeDefinition['score']>().toEqualTypeOf<Score>()
		expectTypeOf<ThemeDefinition['typed_end']>().toEqualTypeOf<() => string | undefined>()
	})

	it('names an add-on by its value and aliases', () => {
		expectTypeOf<ThemeAddonNames<'x'>['value']>().toEqualTypeOf<'x'>()
		expectTypeOf<ThemeAddonNames['aliases']>().toEqualTypeOf<ReadonlyArray<string>>()
	})
})
