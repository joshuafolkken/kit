import { describe, expect, it } from 'vitest'
import { run_board_control_characters } from './run-board-control-characters'
import type { SectionKey } from './run-board-fit'
import type { ScrollHolder, ScrollState } from './run-board-fit-scroll'
import type { HitMap } from './run-board-hit'
import { run_board_scroll } from './run-board-scroll'

const { ESC } = run_board_control_characters

// What scrolls a live board's sections: ↑ and ↓ step the arrows' section, a wheel or a click over a
// section makes it the active one, and a fold puts a flipped section back at the top.

const { pointed, refolded, scrolled, section_at } = run_board_scroll
const UP = `${ESC}[A`
const DOWN = `${ESC}[B`
// Heads: decision at row 1, processes at row 5, queued at row 9.
const MAP: HitMap = {
	columns: 80,
	hits: [
		{ row: 1, from: 0, to: 4, action: 'h', is_head: true },
		{ row: 3, from: 0, to: 4, action: 'https://github.com/o/r/issues/1' },
		{ row: 5, from: 0, to: 4, action: 'p', is_head: true },
		{ row: 9, from: 0, to: 4, action: 'q', is_head: true },
	],
}

interface Counted {
	holder: ScrollHolder
	redraws: () => number
}

function holder_with(current: ScrollState): Counted {
	let redraws = 0
	const holder: ScrollHolder = {
		current,
		redraw: () => {
			redraws += 1
		},
	}

	return { holder, redraws: () => redraws }
}

describe('run_board_scroll.scrolled', () => {
	it('steps the active section by each arrow, takes the arrows out and redraws once', () => {
		const { holder, redraws } = holder_with({ active: 'queued', offsets: {} })
		const keys = scrolled(holder, `${DOWN}q${DOWN}${DOWN}${UP}`)

		expect([keys, holder.current.offsets, redraws()]).toStrictEqual(['q', { queued: 2 }, 1])
	})

	it('steps the target where no section is active, never above its top', () => {
		const { holder } = holder_with({ target: 'done', offsets: {} })

		scrolled(holder, `${UP}${UP}`)

		expect(holder.current.offsets).toStrictEqual({ done: 0 })
	})

	it('hands a chunk without arrows on as it came, with no redraw', () => {
		const { holder, redraws } = holder_with({ active: 'queued', offsets: {} })

		expect([scrolled(holder, 'qs'), redraws()]).toStrictEqual(['qs', 0])
	})

	it('reads the arrows as nothing on a board that scrolls none', () => {
		expect(scrolled(undefined, `a${DOWN}`)).toBe(`a${DOWN}`)
	})

	it('steps by an arrow already read as its key, as a wheel hands it', () => {
		const { holder } = holder_with({ active: 'waiting', offsets: { waiting: 1 } })

		scrolled(holder, '↓')

		expect(holder.current.offsets).toStrictEqual({ waiting: 2 })
	})
})

describe('run_board_scroll.section_at', () => {
	it('finds the section whose heading stands on the row or nearest above it', () => {
		expect([section_at(MAP, 1), section_at(MAP, 4), section_at(MAP, 12)]).toStrictEqual([
			'decision',
			'decision',
			'queued',
		])
	})

	it('finds none above every heading', () => {
		const map = { columns: 80, hits: [{ row: 3, from: 0, to: 4, action: 'q', is_head: true }] }

		expect(section_at(map, 2)).toBeUndefined()
	})

	// A demo footer's `q`, `w`, `d`, `f` keys are spans of the same letters as the heads they never are.
	it('reads no key span but a section head’s as a head', () => {
		const footer = { row: 2, from: 0, to: 1, action: 'q' }
		const map = { columns: 80, hits: [MAP.hits[0], footer].flatMap((hit) => hit ?? []) }

		expect(section_at(map, 2)).toBe('decision')
	})

	it.each<[SectionKey, string]>([
		['processes', 'p'],
		['usage', 'u'],
		['throughput', 't'],
	])('finds none in %s, a section that never scrolls', (_section, key) => {
		const map = { columns: 80, hits: [{ row: 1, from: 0, to: 4, action: key, is_head: true }] }

		expect(section_at(map, 2)).toBeUndefined()
	})
})

describe('run_board_scroll.pointed', () => {
	it('makes the section under the cell active and redraws', () => {
		const { holder, redraws } = holder_with({ offsets: {} })

		pointed(holder, MAP, { row: 10, column: 3 })

		expect([holder.current.active, redraws()]).toStrictEqual(['queued', 1])
	})

	it('leaves the active section as it was over a section that never scrolls', () => {
		const { holder, redraws } = holder_with({ active: 'queued', offsets: {} })

		pointed(holder, MAP, { row: 6, column: 3 })

		expect([holder.current.active, redraws()]).toStrictEqual(['queued', 0])
	})

	it('redraws nothing where the section was already active', () => {
		const { holder, redraws } = holder_with({ active: 'decision', offsets: {} })

		pointed(holder, MAP, { row: 2, column: 3 })

		expect(redraws()).toBe(0)
	})
})

describe('run_board_scroll.refolded', () => {
	it('puts each section a fold flipped back at the top, keeping the rest', () => {
		const { holder } = holder_with({ active: 'queued', offsets: { queued: 2, done: 3 } })

		refolded(holder, new Set(['lanes']), new Set(['lanes', 'done']))

		expect(holder.current.offsets).toStrictEqual({ queued: 2 })
		expect(holder.current.active).toBe('queued')
	})

	it('releases the active section once it is folded, the arrows left to the target', () => {
		const { holder } = holder_with({ active: 'queued', offsets: { queued: 2 } })

		refolded(holder, new Set(), new Set(['queued']))

		expect(holder.current).toStrictEqual({ active: undefined, offsets: {} })
	})

	it('keeps the active section once it is opened', () => {
		const { holder } = holder_with({ active: 'queued', offsets: {} })

		refolded(holder, new Set(['queued']), new Set())

		expect(holder.current.active).toBe('queued')
	})

	it('does nothing on a board that scrolls none', () => {
		expect(() => {
			refolded(undefined, new Set(), new Set(['done']))
		}).not.toThrow()
	})
})
