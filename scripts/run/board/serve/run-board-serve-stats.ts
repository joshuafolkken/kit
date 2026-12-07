// joshuafolkken/kit#9182: the numbers a person reads off a served board's page to tell where a lag
// comes from, shown only with `?stats` in the address — without it `board_stats` is undefined, and the
// page measures and draws nothing.
//
// Three parts of one key's way are told apart: the network (`ping`: a message the server answers at
// once, outside the board), the board (`key → message` less the ping) and the browser
// (`message → render`). `key → message` is to the next message of any kind, so on a board whose
// spinners turn it reads low; a still board reads it true.
//
// `click → start` is from the splash passed (`passed`, the page's) to the board's loop started
// (`started`, the bundle's), with the messages that arrived between: none where the page had its rounds
// before the click, so the start waited on no network round trip.

const STATS_SCRIPT = String.raw`
const board_stats = new URLSearchParams(location.search).has('stats') ? (() => {
	const KEEP = 30
	const WINDOW_MS = 5000
	const EVERY_MS = 1000
	const pings = []
	const key_to_message = []
	const key_to_render = []
	const message_to_render = []
	const arrivals = []
	const unrendered = []
	// A board drawn here (joshuafolkken/kit#9182): each frame's compose and write, and the gaps between
	// the frames drawn.
	const frame_ms = []
	const frames = []
	// Its rounds as they arrive — the bytes and the parts each carries — and each second's tick: the
	// round reassembled, its frame composed and written.
	const rounds = []
	const tick_ms = []
	const key = { at: undefined, is_answered: false }
	// A theme switch's way to the screen (run-board-switch-mark.ts), as the terminal's --timing times it.
	const switches = []
	const start = { at: undefined, messages: 0, is_said: false, said: 'click → start     –' }
	const box = document.createElement('pre')
	let renderer = 'dom'
	// The sound worker's line, the bundle's (run-board-web-sound-prepare.ts): read at each draw.
	let sound = undefined

	box.style.cssText = 'position:fixed;left:0;bottom:0;z-index:11;margin:0;padding:6px 10px;' +
		'background:rgba(0,0,0,.8);color:#9f9;font:11px/1.35 Menlo,Monaco,Consolas,monospace;pointer-events:none'
	document.body.append(box)

	function keep(list, value) {
		list.push(value)
		if (list.length > KEEP) list.shift()
	}

	function at_quantile(list, quantile) {
		if (list.length === 0) return undefined
		const sorted = [...list].sort((a, b) => a - b)

		return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * quantile))]
	}

	function ms(value) {
		return value === undefined ? '–' : value.toFixed(0)
	}

	function line(label, list) {
		return label.padEnd(18) + 'p50 ' + ms(at_quantile(list, 0.5)).padStart(4) + '  max ' +
			ms(list.length === 0 ? undefined : Math.max(...list)).padStart(4) + ' ms  (n ' + list.length + ')'
	}

	function draw() {
		const now = performance.now()

		while (arrivals.length > 0 && arrivals[0].at < now - WINDOW_MS) arrivals.shift()
		const gaps = arrivals.slice(1).map((arrival, index) => arrival.at - arrivals[index].at)
		const seconds = WINDOW_MS / 1000
		const bytes = arrivals.reduce((total, arrival) => total + arrival.bytes, 0)

		while (frames.length > 0 && frames[0] < now - WINDOW_MS) frames.shift()
		const frame_gaps = frames.slice(1).map((at, index) => at - frames[index])
		const drawn = frames.length === 0 ? [] : [
			'frames            ' + (frames.length / seconds).toFixed(1) + ' /s  draw p50 ' + ms(at_quantile(frame_ms, 0.5)) +
				'  max ' + ms(frame_ms.length === 0 ? undefined : Math.max(...frame_ms)) + ' ms',
			'frame gap         p50 ' + ms(at_quantile(frame_gaps, 0.5)) + '  p95 ' + ms(at_quantile(frame_gaps, 0.95)) +
				'  max ' + ms(frame_gaps.length === 0 ? undefined : Math.max(...frame_gaps)) + ' ms',
		]
		const parted = (part) => rounds.filter((round) => round[part])
		const sized = (list) => list.length === 0 ? '–' : String(list[list.length - 1].bytes) + ' B'
		const last_switch = switches[switches.length - 1]
		const switched = last_switch === undefined ? [] : [
			line('switch → frame', switches.map((frame) => frame.ms)),
			'last switch       ' + ms(last_switch.ms) + ' ms ' + last_switch.theme + '  compose ' +
				ms(last_switch.compose_ms) + '  before frame ' + ms(last_switch.ms - last_switch.frame_ms) + ' ms',
		]
		const received = rounds.length === 0 ? [] : [
			'rounds            ' + rounds.length + '  fast ' + parted('fast').length + ' (last ' +
				sized(parted('fast')) + ')  slow ' + parted('slow').length + ' (last ' + sized(parted('slow')) + ')',
			line('tick', tick_ms),
		]

		box.textContent = [
			'renderer          ' + renderer,
			start.said,
			line('ping (network)', pings),
			line('key → message', key_to_message),
			line('key → render', key_to_render),
			line('message → render', message_to_render),
			'messages          ' + (arrivals.length / seconds).toFixed(1) + ' /s  ' + (bytes / seconds / 1024).toFixed(1) + ' KiB/s',
			'gap between       p50 ' + ms(at_quantile(gaps, 0.5)) + '  p95 ' + ms(at_quantile(gaps, 0.95)) +
				'  max ' + ms(gaps.length === 0 ? undefined : Math.max(...gaps)) + ' ms',
			...received,
			...drawn,
			...switched,
			...(sound === undefined ? [] : [sound()]),
		].join('\n')
	}

	function rendered() {
		const now = performance.now()

		for (const at of unrendered) keep(message_to_render, now - at)
		unrendered.length = 0
		if (key.at === undefined || !key.is_answered) return
		keep(key_to_render, now - key.at)
		key.at = undefined
	}

	return {
		attach(terminal, send) {
			terminal.onRender(rendered)
			setInterval(() => send({ type: 'ping', at: performance.now() }), EVERY_MS)
			setInterval(draw, EVERY_MS)
		},
		// A key while another still waits for its message is not timed.
		key() {
			if (key.at !== undefined) return
			key.at = performance.now()
			key.is_answered = false
		},
		// The splash passed; the board's start is timed from here, once.
		passed() {
			if (start.at === undefined) start.at = performance.now()
		},
		started() {
			if (start.at === undefined || start.is_said) return
			start.is_said = true
			start.said = 'click → start     ' + ms(performance.now() - start.at) + ' ms  (messages between ' + start.messages + ')'
		},
		message(bytes) {
			const now = performance.now()

			if (start.at !== undefined && !start.is_said) start.messages += 1
			arrivals.push({ at: now, bytes })
			unrendered.push(now)
			if (key.at === undefined || key.is_answered) return
			keep(key_to_message, now - key.at)
			key.is_answered = true
		},
		// A round of the board drawn here (joshuafolkken/kit#9182), counted as a message too.
		round(bytes, parts) {
			rounds.push({ bytes, fast: parts.fast, slow: parts.slow })
			if (rounds.length > KEEP) rounds.shift()
			this.message(bytes)
		},
		tick(spent) {
			keep(tick_ms, spent)
		},
		frame(spent) {
			const now = performance.now()

			keep(frame_ms, spent)
			frames.push(now)
			if (key.at !== undefined && key.is_answered === false) {
				keep(key_to_message, now - key.at)
				key.is_answered = true
			}
		},
		pong(at) {
			keep(pings, performance.now() - at)
		},
		switched(frame) {
			keep(switches, frame)
		},
		renderer(name) {
			renderer = name
		},
		sound(line) {
			sound = line
		},
	}
})() : undefined
`

const run_board_serve_stats = { STATS_SCRIPT }

export { run_board_serve_stats }
