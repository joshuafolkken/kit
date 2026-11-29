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
- Send fast-changing small data (gauges) apart from slow-changing large data (lanes, issues,
  titles, notes), each only when it changed.
- After a client's first whole snapshot → send only what changed, row by row
  (`run-board-wire-diff.ts`).
- The client sends nothing in steady state.

## One renderer

- The client runs the board's existing code — frame loop, effects, sound, the screen's layout —
  from the same sources as the terminal board. No second implementation of a look.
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
