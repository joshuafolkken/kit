import {
	run_board_base,
	type Base,
	type BaseParameters,
	type Hello,
	type ParametersMessage,
} from './run-board-base'
import type { SectionKey } from './run-board-fit'
import { run_board_serve_base_ports, type Capture } from './run-board-serve-base-ports'
import type { Shared } from './run-board-serve-hub'
import type { Viewer } from './run-board-serve-view'
import type { CueName } from './run-board-sound-cues'
import { run_board_state, type BoardPorts, type BoardState, type Tick } from './run-board-state'
import type { Theme } from './run-board-theme-defs'

// joshuafolkken/kit#9182: the seconds a served board's server draws for the browsers that draw the board
// themselves (`run-board-web-tick.ts`). The browsers that say the same params share one group: one
// state, one tick a second, one base. A group's tick is the board's own (`run-board-tick.ts`), drawn
// through the ports a browser's board would have handed it (`run-board-serve-base-ports.ts`), each
// second the round is read (`run-board-serve-hub.ts` → `listen`), and at once for a browser whose
// params name a group with nothing drawn yet. A browser is sent its group's base only when it differs
// from the last one sent it, with the cue of a round it has not heard yet; a browser's params are
// answered at once, with the base drawn at them. A group no browser is in is dropped; one a browser
// moves to from another starts from that one's state, so the rows it typed are not typed again.
//
// No frame loop, frame or sound runs here: the browsers run them.

type Failed = (cause: unknown) => void

interface Group {
	parameters: BaseParameters
	state: BoardState
	ports: BoardPorts
	capture: Capture
	base: Base | undefined
	clients: Set<Client>
}

// One drawing browser: the params it said last, its group, and the base last sent it.
interface Client {
	viewer: Viewer
	seq: number
	group: Group | undefined
	sent: string | undefined
}

// What draws the bases: the server's ports and tick, when the board opened, the round the views share,
// who is told of a failed draw, and every group by its params.
interface Producing {
	board: BoardPorts
	tick: Tick
	opened_ms: number
	shared: Shared
	failed?: Failed | undefined
	groups: Map<string, Group>
	queue: Promise<void>
}

// What a browser's seat works its client by.
interface Drawing {
	take: (message: ParametersMessage) => void
	close: () => void
}

interface Producer {
	join: (viewer: Viewer) => Drawing
}

type ProducerHost = Pick<Producing, 'board' | 'shared' | 'failed'>

const NO_TICK = 'run:board: a served board needs its `tick` port'

// Every change runs after the one before it, so a second is never drawn twice at once.
function queued(producing: Producing, work: () => Promise<void>): void {
	const previous = producing.queue

	producing.queue = (async (): Promise<void> => {
		await previous

		try {
			await work()
		} catch (error) {
			producing.failed?.(error)
		}
	})()
}

// A new group at `parameters`, starting from `seed`, its rounds read as a view of its own.
function made(producing: Producing, parameters: BaseParameters, seed: BoardState): Group {
	const capture = run_board_serve_base_ports.capture_of()
	const host = { board: producing.board, opened_ms: producing.opened_ms }
	const ports = run_board_serve_base_ports.ports_of(host, parameters, capture)
	const group: Group = {
		parameters,
		state: seed,
		ports,
		capture,
		base: undefined,
		clients: new Set(),
	}

	group.ports = { ...ports, gather: async () => await producing.shared.read(group) }

	return group
}

function group_of(producing: Producing, parameters: BaseParameters, seed: BoardState): Group {
	const key = JSON.stringify(parameters)
	const group = producing.groups.get(key) ?? made(producing, parameters, seed)

	producing.groups.set(key, group)

	return group
}

// The group's second drawn by the board's tick, its base kept.
async function drawn(producing: Producing, group: Group): Promise<void> {
	// eslint-disable-next-line require-atomic-updates -- the queue draws one second at a time
	group.state = await producing.tick(group.state, group.ports, 'background')
	group.base = run_board_serve_base_ports.base_of(group.capture, group.state)
}

// Whether the client is to be sent `key`: it differs from the one sent last, a cue rides on it, or a
// base is due.
function is_news(client: Client, key: string, cue: CueName | undefined, is_due: boolean): boolean {
	return is_due || cue !== undefined || key !== client.sent
}

// The client's group's base, where it is news to the client.
function sent_to(client: Client, now_ms: number, cue: CueName | undefined, is_due = false): void {
	const base = client.group?.base

	if (base === undefined) return
	const key = run_board_base.key_of(base)

	if (!is_news(client, key, cue, is_due)) return
	client.sent = key
	const message = { type: run_board_base.BASE_KIND, seq: client.seq, now: now_ms, ...base, cue }

	client.viewer.send(JSON.stringify(message))
}

function left(producing: Producing, client: Client): void {
	const { group } = client

	group?.clients.delete(client)
	if (group === undefined || group.clients.size > 0) return
	producing.groups.delete(JSON.stringify(group.parameters))
}

// A client's params: it moves to their group — a new one starting from its old group's state — and is
// sent the base drawn at them at once.
async function took(
	producing: Producing,
	client: Client,
	message: ParametersMessage,
): Promise<void> {
	const seed = client.group?.state ?? run_board_state.FRESH_STATE
	const group = group_of(producing, run_board_base.parameters_in(message), seed)

	client.seq = message.seq
	if (group !== client.group) left(producing, client)
	group.clients.add(client)
	client.group = group
	if (group.base === undefined) await drawn(producing, group)
	sent_to(client, producing.board.now(), undefined, true)
}

// Each round: every group's second drawn, and every client sent what changed with its new cue.
async function stepped(producing: Producing): Promise<void> {
	const groups = [...producing.groups.values()]

	await Promise.all(
		groups.map(async (group) => {
			await drawn(producing, group)
		}),
	)
	const clients = groups.flatMap((group) => [...group.clients])
	const now_ms = producing.board.now()

	await Promise.all(
		clients.map(async (client) => {
			const round = await producing.shared.read(client)

			sent_to(client, now_ms, round.display?.cue)
		}),
	)
}

function joined(producing: Producing, viewer: Viewer): Drawing {
	const client: Client = { viewer, seq: 0, group: undefined, sent: undefined }

	// The client's first read takes no cue of a round before it joined.
	queued(producing, async () => {
		await producing.shared.read(client)
	})

	return {
		take: (message) => {
			queued(producing, async () => {
				await took(producing, client, message)
			})
		},
		close: () => {
			queued(producing, async () => {
				await Promise.resolve()
				left(producing, client)
			})
		},
	}
}

function tick_of(board: BoardPorts): Tick {
	if (board.tick === undefined) throw new Error(NO_TICK)

	return board.tick
}

// The bases of a served board, drawn on every round from here on.
function producer_of(host: ProducerHost): Producer {
	const producing: Producing = {
		...host,
		tick: tick_of(host.board),
		opened_ms: host.board.now(),
		groups: new Map(),
		queue: Promise.resolve(),
	}

	host.shared.listen(async () => {
		queued(producing, async () => {
			await stepped(producing)
		})
		await producing.queue
	})

	return { join: (viewer) => joined(producing, viewer) }
}

type Store = NonNullable<BoardPorts['keys']>['store']

function sound_kept(store: Store): boolean {
	return store?.load_sound?.() ?? true
}

function folded_kept(store: Store): Array<SectionKey> {
	return [...(store?.load() ?? [])]
}

// What the launch says a drawing browser starts from where it kept nothing: its theme, icons, sound
// switch and folds — the server's own store's, as a served view starts from them
// (`run-board-serve-view.ts` → `store_of`).
function hello_of(board: BoardPorts, theme: Theme | undefined): Hello {
	const store = board.keys?.store

	return {
		type: run_board_base.HELLO_KIND,
		theme: theme ?? '',
		icons: board.icons,
		sound: sound_kept(store),
		folded: folded_kept(store),
	}
}

const run_board_serve_base = { hello_of, producer_of }

export { run_board_serve_base }
export type { Drawing, Producer }
