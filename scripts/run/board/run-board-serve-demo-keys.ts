import { run_board_demo_keys } from './run-board-demo-keys'

// joshuafolkken/kit#9182: demo mode's play keys as buttons on a served board's page
// (`run-board-serve-controls.ts`), for a phone with no keyboard. Shown only while the board is in demo
// mode and while the themes are pinned open (joshuafolkken/kit#9371), they stand left of the theme
// button in the keys' own keyboard rows — `Q W E` above `A S D`, the lower row level with the theme
// button — and a tap types the key into the page's terminal, the path a key press takes, so a button
// and its key are one. Which keys play what is the board's
// own table (`run-board-demo-keys.ts`); the page holds only where each key sits on a keyboard. The key
// the board says it last played — a tap's or a keyboard's alike, one key path — stands pressed, in the
// theme menu's checked look, until another is played or demo mode is left; `F`, the smoothness switch,
// stands pressed while the board says it is on (`run-board-serve-controls.ts` → `is_pressed`).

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

// Every row, top to bottom, in one column whose foot stands level with the theme button beside it.
function rows_html(): string {
	return `<div class="demo-column">${DEMO_ROWS.map((row) => row_html(row)).join('')}</div>`
}

const DEMO_KEYS_STYLE = `
.controls-row { display: flex; gap: 8px; align-items: flex-end; justify-content: flex-end; }
.demo-column { display: flex; flex-direction: column; gap: 8px; align-items: flex-end; }
.demo-keys { display: flex; gap: 8px; }
#controls .demo-keys button { width: 44px; padding: 0; }
#controls .demo-keys button[aria-pressed="true"] { background: rgba(255, 255, 255, .16); }
`

const run_board_serve_demo_keys = { DEMO_KEYS_STYLE, DEMO_ROWS, rows_html }

export { run_board_serve_demo_keys }
export type { DemoButton }
