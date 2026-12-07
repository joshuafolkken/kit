import { describe, expect, it } from 'vitest'
import { run_board_sound_flux_kyu } from './run-board-sound-flux-kyu'

// A "kyu" set: a lead glide, then two units, each placed at its moment from the set's start.

const { kyu_layers, unit_layers } = run_board_sound_flux_kyu
const LEAD = { from_hz: 1100, to_hz: 650, ms: 40, partials: [[1, 0.06]] as const }

describe('run_board_sound_flux_kyu', () => {
	it('places each unit’s layers at its own moment', () => {
		const layers = unit_layers([100, 200], 1)
		const half = layers.length / 2

		expect(layers.length % 2).toBe(0)
		expect(layers[0]?.[0]).toStrictEqual({ rest: 100 })
		expect(layers[half]?.[0]).toStrictEqual({ rest: 200 })
	})

	it('leads the set with its glide, then the units', () => {
		const set = kyu_layers({ lead_at_ms: 30, lead: LEAD, units_at_ms: [100, 200], scale: 1 })

		expect(set[0]?.[0]).toStrictEqual({ rest: 30 })
		expect(set).toHaveLength(unit_layers([100, 200], 1).length + 1)
	})
})
