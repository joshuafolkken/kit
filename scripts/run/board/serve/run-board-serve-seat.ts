import { json_value } from '#scripts/lib/json-value'
import { run_board_wire_message } from '#scripts/run/board/wire/run-board-wire-message'
import type { RawData, WebSocket } from 'ws'
import { z } from 'zod'
import type { Viewer, Wired } from './run-board-serve-wire'

// joshuafolkken/kit#9182: one browser's socket at a served board. The page says `draw` as it opens and
// is sent the rounds from then on (`run-board-serve-wire.ts`); a ping — sent only where its page shows
// `?stats` — is answered at once with the time it carries, outside the board, so the page's stats can
// tell the network's part of a lag. Anything else a page says is dropped: no setting of a browser
// reaches the server, and the seat keeps nothing but the socket.

const message_schema = z.discriminatedUnion('type', [
	z.object({ type: z.literal(run_board_wire_message.DRAW_KIND) }),
	z.object({ type: z.literal(run_board_wire_message.PING_KIND), at: z.number() }),
])

function text_of(data: RawData): string {
	return Buffer.isBuffer(data) ? data.toString('utf8') : ''
}

// The last text sent, resolved once the socket has written it, or failed to; a socket no longer open
// is sent nothing.
async function sent_last(socket: WebSocket, text: string): Promise<void> {
	if (socket.readyState !== socket.OPEN) return
	await new Promise<void>((resolve) => {
		socket.send(text, () => {
			resolve()
		})
	})
}

function viewer_of(socket: WebSocket): Viewer {
	return {
		send: (text) => {
			if (socket.readyState === socket.OPEN) socket.send(text)
		},
		send_last: async (text) => {
			await sent_last(socket, text)
		},
	}
}

// A ping answered, a `draw` joined to the rounds; a message that is neither is dropped.
function heard(wired: Wired, viewer: Viewer, text: string): void {
	const message = json_value.parse_with(text, message_schema)

	if (message === undefined) return

	if (message.type === run_board_wire_message.PING_KIND) {
		viewer.send(JSON.stringify({ type: run_board_wire_message.PONG_KIND, at: message.at }))

		return
	}

	wired.join(viewer)
}

// The socket seated: sent the rounds once it says `draw`, until it closes.
function seat(wired: Wired, socket: WebSocket): void {
	const viewer = viewer_of(socket)

	function leave(): void {
		wired.leave(viewer)
	}

	socket.on('message', (data) => {
		heard(wired, viewer, text_of(data))
	})
	socket.on('close', leave)
	socket.on('error', leave)
}

const run_board_serve_seat = { seat }

export { run_board_serve_seat }
