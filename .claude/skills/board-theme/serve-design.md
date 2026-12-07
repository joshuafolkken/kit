# Serve the board to a remote client

Read from `SKILL.md` before proposing or changing how `run:board` reaches a client over a network —
a browser (`run:board --serve`), and later a Mac or phone app.

## State

- The server holds no per-client state: none on disk, none in memory for the life of a connection.
- Per-client settings live only in the client: folded sections, screen size, theme, icons, demo
  mode, sound, zoom.

## Payload

- Every client gets the same payload; a hundred clients get the same message.
- Send only the source data the screen is built from. Never a drawn screen, and nothing shaped by
  one client's settings.
- The client builds the whole screen, base included, from that data and its own settings.

## Bytes and messages

- Send only when something changed. Nothing on a timer for its own sake; no frame stream.
- A value that changes only with the clock (time, ages, countdowns, spinner phases) → send the
  timestamp it derives from; the client computes it.
- A time on the wire → a UTC instant (epoch ms), never formatted text; the client converts to the
  viewer's zone and formats it. The current time is never sent; each client uses its own clock.
  Aggregates bucketed by calendar (throughput) are computed in the server's zone, the same for every
  viewer.
- Fast-changing small data (gauges) beside slow-changing large data (lanes, issues, titles, notes) →
  each sent only when it changed, so a gauge's change never carries the rest.
- After a client's first whole snapshot → send only what changed, row by row
  (`run-board-wire-diff.ts`).
- A message → plain JSON, readable as it is: no substitution tables, no tags, no numeric ids.
- The snapshot → one flat shape with one name for each thing a person would name; the server's own
  structure (which part changes every second) never shows in it. A list of rows → an object by each
  row's own key, its order beside it.
- A change → the changed part of the snapshot, in the snapshot's shape; a removed field or row →
  `null`.
- The client sends nothing in steady state.
- Adding a message kind (`hello`, change, `pong`, `stop` on a clean stop) is a wire change:
  `scripts/run/board/wire/run-board-wire-message.ts` (header).

## Start

- A step between the user's gesture and the first frame → it waits on no network round trip (a
  tunnel's is ~370 ms): the socket, the first snapshot and a local store are taken before the
  gesture; the gesture starts only audio, the opening and the frame loop (`run-board-web-main.ts`).
- A file the page loads → answered under a digest of its content and kept `immutable`; only the page
  and the manifest stay `no-store` (`run-board-serve-digest.ts`).

## One renderer

- The client runs the board's existing code — frame loop, effects, sound, the screen's layout —
  from the same sources as the terminal board. No second implementation of a look.
- Sound synthesis in a browser → the terminal's preparer in a `Worker`: `run-board-web-sound-prepare.ts`.
- A new kind of client reuses that code and the same payload.
- The terminal board and every client share one path from received data to drawn base: the same
  projection of the round, the same reassembly, the same tick. Only transport and port
  implementations differ.

## What may leave the server

- Only data the board displays. The payload is an allow-list, masked as the terminal masks it.
- A new field needs an explicit decision.

## Departures

- A design that departs from a rule here says so explicitly and gets the user's decision before it
  is built. An implementation obstacle is no reason to change the architecture silently.
