import { run_board_fixture } from '#scripts/run/board/run-board-fixture'
import type { BoardPorts } from '#scripts/run/board/run-board-state'
import { run_board_wire_fixture } from '#scripts/run/board/wire/run-board-wire-fixture'
import { describe, expect, it } from 'vitest'
import { run_board_serve_wire, type Viewer } from './run-board-serve-wire'

// joshuafolkken/kit#9182: a served board's server keeps nothing of a viewer — a join and a leave change
// only the socket set; every viewer is sent the same text; a socket that says `draw` again is sent no
// second hello; a round that changed nothing sends nothing.

const { framed_round } = run_board_wire_fixture
const BOARD: BoardPorts = run_board_fixture.harness(run_board_fixture.LOCAL, []).ports

interface Seen extends Viewer {
	texts: Array<string>
}

function viewer(): Seen {
	const texts: Array<string> = []

	return {
		texts,
		send: (text) => {
			texts.push(text)
		},
		send_last: async (text) => {
			await Promise.resolve()
			texts.push(text)
		},
	}
}

function type_of(text: string): unknown {
	return (JSON.parse(text) as { type?: unknown }).type
}

describe('run_board_serve_wire — the same text to every viewer', () => {
	it('sends every viewer the same change text', async () => {
		const { join, round } = run_board_serve_wire.wired_of(BOARD, undefined)
		const [left, right] = [viewer(), viewer()]

		join(left)
		join(right)
		round(await framed_round())

		expect(left.texts.at(-1)).toBe(right.texts.at(-1))
		expect(left.texts).toHaveLength(right.texts.length)
	})

	it('greets a joiner with one hello of the round as it stands, however often it says draw', async () => {
		const { join, round } = run_board_serve_wire.wired_of(BOARD, 'wopr')
		const seen = viewer()

		round(await framed_round())
		join(seen)
		join(seen)

		expect(seen.texts.map((text) => type_of(text))).toStrictEqual(['hello'])
		expect(JSON.parse(seen.texts[0] ?? '{}')).toMatchObject({
			is_posted: true,
			launch: { theme: 'wopr' },
		})
	})
})

// joshuafolkken/kit#9341: a clean stop says `stop` to every viewer still drawing, waited for each.
describe('run_board_serve_wire — stop', () => {
	it('says stop to every viewer that joined and not one that left, once each has it', async () => {
		const { join, leave, stop } = run_board_serve_wire.wired_of(BOARD, undefined)
		const [left, right, gone] = [viewer(), viewer(), viewer()]

		for (const seen of [left, right, gone]) join(seen)
		leave(gone)
		await stop()

		expect(
			[left, right, gone].map((seen) => seen.texts.map((text) => type_of(text))),
		).toStrictEqual([['hello', 'stop'], ['hello', 'stop'], ['hello']])
	})

	it('resolves at once with no viewer', async () => {
		await expect(run_board_serve_wire.wired_of(BOARD, undefined).stop()).resolves.toBeUndefined()
	})
})

describe('run_board_serve_wire — nothing kept of a viewer', () => {
	it('sends nothing for a round that changed nothing, nor to a viewer that left', async () => {
		const { join, leave, round } = run_board_serve_wire.wired_of(BOARD, undefined)
		const [stays, leaves] = [viewer(), viewer()]
		const framed = await framed_round()

		for (const seen of [stays, leaves]) join(seen)
		round(framed)
		leave(leaves)
		round(framed)
		round({ ...framed, read_error: 'gh failed' })

		expect(stays.texts.map((text) => type_of(text))).toStrictEqual(['hello', undefined, undefined])
		expect(leaves.texts).toHaveLength(['hello', 'first change'].length)
	})

	it('takes the launch defaults from the server store, a fresh board sounding', () => {
		expect(run_board_serve_wire.launch_of(BOARD, undefined)).toStrictEqual({
			theme: '',
			icons: undefined,
			sound: true,
			folded: [],
		})
	})
})
