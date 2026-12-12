import { describe, expect, it } from 'vitest'
import { firing_point } from './firing-point'

describe('firing_point.classify', () => {
	it('matches a hook-deliverable tool call name', () => {
		expect(firing_point.classify('Bash')).toBe('delivered')
	})

	// joshuafolkken/kit#3927: the `agent-model` row binds on the subagent tool, in both spellings.
	it.each([['Agent'], ['Task']])('matches the %s subagent tool', (name) => {
		expect(firing_point.classify(name)).toBe('delivered')
	})

	// joshuafolkken/kit#5351: the `consultation-investigation` rows bind on the search tools.
	it.each([['Glob'], ['Grep'], ['WebFetch']])('matches the %s search tool', (name) => {
		expect(firing_point.classify(name)).toBe('delivered')
	})

	// joshuafolkken/kit#5328: `stop:guard` delivers on the Stop hook.
	it('matches the Stop hook', () => {
		expect(firing_point.classify('Stop')).toBe('delivered')
	})

	// joshuafolkken/kit#9581: no row binds on the interactive ask any more, so the matcher dropped it.
	it.each([['WebSearch'], ['AskUserQuestion']])(
		'reports the real but undeliverable %s as a mismatch',
		(name) => {
			expect(firing_point.classify(name)).toBe('not-delivered')
		},
	)

	it('reports a name that is not a tool call at all as not in the table', () => {
		expect(firing_point.classify('SomethingMadeUp')).toBe('unknown')
	})

	it('ignores surrounding whitespace', () => {
		expect(firing_point.classify('  Edit  ')).toBe('delivered')
	})

	it('keeps the deliverable and undeliverable sets disjoint', () => {
		const overlap = firing_point.HOOK_DELIVERABLE_TOOLS.filter((name) =>
			firing_point.KNOWN_UNDELIVERABLE_TOOLS.includes(name),
		)

		expect(overlap).toEqual([])
	})
})
