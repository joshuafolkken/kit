import { describe, expect, it } from 'vitest'
import { run_board_draw_ask, type DrawSink } from './run-board-draw-ask'
import type { SectionKey } from './run-board-fit'
import type { HitMap } from './run-board-hit'
import type { DrawPorts } from './run-board-tick-draw'

// joshuafolkken/kit#9216: what a board's draw ports read crosses to the worker as data, and the ports
// the worker builds from it read the same again, writing the base and the click spans into the answer;
// they sound no cue, which the board sounds itself.

const { is_ask, is_reply, key_of, rebuilt, setting_of } = run_board_draw_ask
const HITS: HitMap = { hits: [], columns: 1 }
const FOLDED: ReadonlySet<SectionKey> = new Set(['lanes'])
const DEMO = { value: 'wopr' as const, effect: 'q IDLE' }

function link(text: string): string {
	return text
}

// A themed board's ports, its no-theme ones beside them, in demo mode.
const PORTS: DrawPorts = {
	write: () => undefined,
	link,
	hits: { current: HITS },
	is_tty: true,
	is_live: true,
	form: 'screen',
	theme: 'wopr',
	types_rows: true,
	footer: ['', 'keys'],
	size: () => ({ rows: 50, columns: 160 }),
	folded: () => FOLDED,
	opened_ms: 1,
	sound: () => false,
	demo: DEMO,
	plain_ports: {
		write: () => undefined,
		link,
		is_tty: true,
		form: 'screen',
		types_rows: false,
		footer: ['', 'keys'],
	},
}

function sink_of(): DrawSink {
	return { hits: { current: HITS } }
}

describe('run_board_draw_ask.rebuilt', () => {
	it('builds ports that read what the board read, after crossing a thread', () => {
		const setting = structuredClone(setting_of(PORTS))
		const ports = rebuilt(setting, sink_of(), link)

		expect(setting_of(ports)).toStrictEqual(setting_of(PORTS))
		expect(ports.folded?.()).toStrictEqual(FOLDED)
	})

	it('writes the base into the answer in the look that drew it, and sounds no cue', () => {
		const sink = sink_of()
		const ports = rebuilt(setting_of(PORTS), sink, link)
		const text = 'plain base'

		ports.plain_ports?.write(text)

		expect(sink).toMatchObject({ written: { text, look: 'plain' } })
		expect(ports.cue).toBeUndefined()
	})

	it('hands demo mode its stat row as the board read it', () => {
		expect(rebuilt(setting_of(PORTS), sink_of(), link, '60 fps').frame_stat).toBe('60 fps')
	})
})

describe('run_board_draw_ask.key_of', () => {
	it('tells a fold apart', () => {
		const unfolded = { ...PORTS, folded: () => new Set<SectionKey>() }

		expect(key_of(setting_of(unfolded))).not.toBe(key_of(setting_of(PORTS)))
	})

	it('tells a resize apart', () => {
		const resized = { ...PORTS, size: () => ({ rows: 50, columns: 159 }) }

		expect(key_of(setting_of(resized))).not.toBe(key_of(setting_of(PORTS)))
	})
})

describe('run_board_draw_ask messages', () => {
	it('tells an ask and a reply from a round the worker posts', () => {
		expect([is_ask({ ask: 1 }), is_reply({ answer: 1 }), is_ask({ read: {} })]).toStrictEqual([
			true,
			true,
			false,
		])
	})
})
