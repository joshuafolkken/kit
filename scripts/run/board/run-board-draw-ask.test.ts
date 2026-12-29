import { afterEach, describe, expect, it } from 'vitest'
import { run_board_draw_ask, type DrawSink } from './run-board-draw-ask'
import type { SectionKey } from './run-board-fit'
import { run_board_frame_pace } from './run-board-frame-pace'
import type { HitMap } from './run-board-hit'
import { run_board_tick } from './tick/run-board-tick'
import { run_board_tick_draw, type DrawPorts } from './tick/run-board-tick-draw'

// joshuafolkken/kit#9216: what a board's draw ports read crosses to the worker as data, and the ports
// the worker builds from it read the same again, writing the base and the click spans into the answer;
// they sound no cue, which the board sounds itself.

const { is_ask, is_reply, key_of, rebuilt, setting_of, sink_scroll, view_of } = run_board_draw_ask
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

// The frame ceiling the throughput rule marks crosses with the setting: the one in force, or what the
// ports were handed (a served page's server ceiling), and the ports rebuilt hand it on.
describe('run_board_draw_ask.setting_of — the frame ceiling', () => {
	afterEach(() => {
		run_board_frame_pace.set_max_fps()
	})

	it('reads the ceiling in force where the ports were handed none', () => {
		run_board_frame_pace.set_max_fps(60)

		expect(setting_of(PORTS).ceiling_fps).toBe(60)
		expect(run_board_tick_draw.ceiling_of({})).toBe(60)
	})

	it('reads the ceiling the ports were handed, and the rebuilt ports hand it on', () => {
		const setting = setting_of({ ...PORTS, ceiling_fps: 144 })

		expect(setting.ceiling_fps).toBe(144)
		expect(rebuilt(setting, sink_of(), link).ceiling_fps).toBe(144)
	})
})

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

	it('tells a scroll apart, never the target the last frame found', () => {
		const scroll = { current: { active: 'queued' as const, offsets: { queued: 1 } } }
		const scrolled = { ...PORTS, scroll }
		const targeted = {
			...PORTS,
			scroll: { current: { ...scroll.current, target: 'done' as const } },
		}

		expect(key_of(setting_of(scrolled))).not.toBe(key_of(setting_of(PORTS)))
		expect(key_of(setting_of(targeted))).toBe(key_of(setting_of(scrolled)))
	})
})

describe('run_board_draw_ask scroll', () => {
	it('reads none where the board scrolls none, and a rebuilt draw clamps none', () => {
		const setting = setting_of(PORTS)

		expect([setting.scroll, sink_scroll(setting)]).toStrictEqual([undefined, undefined])
	})

	it('hands the worker a holder of its own that starts at the scroll asked for', () => {
		const scroll = { current: { active: 'done' as const, offsets: { done: 2 } } }
		const setting = setting_of({ ...PORTS, scroll })
		const sink: DrawSink = { ...sink_of(), scroll: sink_scroll(setting) }

		expect(sink.scroll?.current).toStrictEqual(scroll.current)
		expect(sink.scroll?.current).not.toBe(scroll.current)
		expect(rebuilt(setting, sink, link).scroll).toBe(sink.scroll)
	})
})

// The codec ROW pickup reads `lanes_full` on the worker, so the view a state keeps carries it.
describe('run_board_draw_ask.view_of', () => {
	it('keeps whether the lanes are full', () => {
		const full = { ...run_board_tick.FRESH_STATE, lanes_full: true }

		expect(view_of(full).lanes_full).toBe(true)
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
