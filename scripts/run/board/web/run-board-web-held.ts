// What a person does on the page while its board is not started yet (`run-board-web-main.ts`): each key
// and button press held, and worked in order as the board starts. Otherwise it is worked at once.

interface Held {
	is_holding: boolean
	actions: Array<() => void>
}

function held_of(): Held {
	return { is_holding: false, actions: [] }
}

function hold(held: Held): void {
	held.is_holding = true
}

function work(held: Held, action: () => void): void {
	if (held.is_holding) held.actions.push(action)
	else action()
}

function release(held: Held): void {
	held.is_holding = false
	for (const action of held.actions.splice(0)) action()
}

const run_board_web_held = { held_of, hold, release, work }

export { run_board_web_held }
