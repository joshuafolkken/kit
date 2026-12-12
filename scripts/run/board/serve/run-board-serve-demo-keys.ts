import { run_board_demo_keys } from '#scripts/run/board/run-board-demo-keys'

// joshuafolkken/kit#9182: demo mode's play keys as buttons on a served board's page
// (`run-board-serve-controls.ts`), for a phone with no keyboard. Shown only while the board is in demo
// mode and while the themes are pinned open (joshuafolkken/kit#9371), they stand with the theme button
// in one grid of four equal columns at the right, in the keys' own keyboard rows — `Q W E` and the
// theme button's icon above `A S D F`, `C` under them — and a tap types the key into the page's terminal, the path a
// key press takes, so a button and its key are one. Which keys play what is the board's
// own table (`run-board-demo-keys.ts`); the page holds only where each key sits on a keyboard. The key
// the board says it last played — a tap's or a keyboard's alike, one key path — stands pressed, in the
// theme menu's checked look, until another is played or demo mode is left; `F`, the smoothness switch,
// stands pressed while the board says it is on, and `C`, the frame ceiling's key, while the board says
// the ceiling is switched off the configured one (`run-board-serve-controls.ts` → `is_pressed`).

// A keyboard's letter rows, top to bottom: a play key's row and place among its row's buttons.
const KEYBOARD_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']

interface DemoButton {
	key: string
	name: string
}

function button_of(key: string): DemoButton | undefined {
	const name = run_board_demo_keys.key_name(key)

	return name === undefined ? undefined : { key, name }
}

// The play keys in keyboard rows, top to bottom; a row with none is left out.
const DEMO_ROWS: ReadonlyArray<ReadonlyArray<DemoButton>> = KEYBOARD_ROWS.map((row) =>
	Array.from(row, (key) => button_of(key)).filter((button) => button !== undefined),
).filter((row) => row.length > 0)

function escaped(text: string): string {
	return text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
}

// A play key's button: its letter, named for what it plays (`W — NOTICE`).
function button_html({ key, name }: DemoButton): string {
	const letter = key.toUpperCase()
	const label = escaped(`${letter} — ${name}`)

	return `<button type="button" data-key="${escaped(key)}" aria-label="${label}" aria-pressed="false">${escaped(letter)}</button>`
}

// One row of the buttons, hidden until the board enters demo mode.
function row_html(row: ReadonlyArray<DemoButton>): string {
	const buttons = row.map((button) => button_html(button))

	return `<div class="demo-keys" role="group" aria-label="Demo effects" hidden>${buttons.join('')}</div>`
}

// Every row, top to bottom; the grid they stand in lays their buttons out (`DEMO_KEYS_STYLE`).
function rows_html(): string {
	return DEMO_ROWS.map((row) => row_html(row)).join('')
}

// The grid's columns: as many as the longest row has buttons.
const COLUMNS = Math.max(...DEMO_ROWS.map((row) => row.length))

// One grid at the right, a button's width to each column, so the columns line up at any page width:
// the rows' groups give it their buttons, filling it row by row around the theme button, which keeps
// the first row's last cell — alone at the right while the keys are hidden.
const DEMO_KEYS_STYLE = `
.controls-row { display: grid; grid-template-columns: repeat(${String(COLUMNS)}, 44px); gap: 8px; justify-content: end; }
.demo-keys { display: contents; }
#controls .controls-row button { width: 44px; padding: 0; }
#theme-button { grid-row: 1; grid-column: -2; }
#controls .demo-keys button[aria-pressed="true"] { background: rgba(255, 255, 255, .16); }
`

const run_board_serve_demo_keys = { DEMO_KEYS_STYLE, DEMO_ROWS, rows_html }

export { run_board_serve_demo_keys }
export type { DemoButton }
