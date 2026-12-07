import type { createServer, RequestListener, Server } from 'node:http'
import { run_board_fixture } from '#scripts/run/board/run-board-fixture'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_serve, type Served } from './run-board-serve'
import { run_board_serve_bundle } from './run-board-serve-bundle'
import { run_board_serve_hub } from './run-board-serve-hub'
import { run_board_serve_wire, type Wired } from './run-board-serve-wire'

// joshuafolkken/kit#9341: the served board registers its `stop` — said to every browser — with the
// exit guard, so a clean signal plays each browser's ending before the process exits.

const opened = vi.hoisted(() => {
	const servers: Array<Server> = []

	return { servers }
})

vi.mock('node:http', async (import_original) => {
	const actual = await import_original<{ createServer: typeof createServer }>()

	return {
		...actual,
		createServer: (listener: RequestListener) => {
			const server = actual.createServer(listener)

			opened.servers.push(server)

			return server
		},
	}
})

const COLOR_NAMES = ['FORCE_COLOR', 'NO_COLOR', 'NODE_DISABLE_COLORS'] as const
const saved_colors = COLOR_NAMES.map((name) => [name, process.env[name]] as const)

function restore_colors(): void {
	for (const [name, value] of saved_colors) {
		if (value === undefined) Reflect.deleteProperty(process.env, name)
		else process.env[name] = value
	}
}

async function close_servers(): Promise<void> {
	const servers = opened.servers.splice(0)

	await Promise.all(
		servers.map(
			async (server) =>
				await new Promise<void>((resolve) => {
					server.close(() => {
						resolve()
					})
				}),
		),
	)
}

afterEach(async () => {
	vi.restoreAllMocks()
	restore_colors()
	await close_servers()
})

function wired_stub(): Wired {
	const wired: Wired = {
		join: vi.fn(),
		leave: vi.fn(),
		round: vi.fn(),
		stop: vi.fn(async () => {
			await Promise.resolve()
		}),
	}

	vi.spyOn(run_board_serve_wire, 'wired_of').mockReturnValue(wired)

	return wired
}

// The server bound on a free port, its bundle, its round reading and its wire stubbed.
async function served(): Promise<Served> {
	vi.spyOn(run_board_serve_bundle, 'bundle_of').mockResolvedValue(undefined)
	vi.spyOn(run_board_serve_hub, 'shared_of').mockReturnValue({
		listen: vi.fn(),
		pump: vi.fn(async () => {
			await Promise.resolve()
		}),
	})
	const started = await run_board_serve.start({ port: 0, host: '127.0.0.1', allow_hosts: [] })

	if ('failure' in started) throw new Error(started.failure)

	return started
}

describe('run_board_serve.start watch, the stop', () => {
	it('registers the wire’s stop with the board', async () => {
		const wired = wired_stub()
		const board = {
			...run_board_fixture.harness(run_board_fixture.LOCAL, []).ports,
			on_stop: vi.fn(),
		}

		const { watch } = await served()

		await watch(board, undefined)

		expect(board.on_stop).toHaveBeenCalledExactlyOnceWith(wired.stop)
	})

	it('watches a board that takes no stop', async () => {
		wired_stub()
		const { ports, leaves } = run_board_fixture.harness(run_board_fixture.LOCAL, [])

		const { watch } = await served()

		await watch(ports, undefined)

		expect(leaves).toHaveLength(1)
	})
})
