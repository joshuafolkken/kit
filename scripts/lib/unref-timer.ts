// A timer that holds no Node process open (joshuafolkken/kit#9182). Node's `setTimeout` / `setInterval`
// return a `Timeout` with `unref`; a browser's return a number, which has none, so shared code that
// calls `timer.unref()` stops the browser's frame loop. `detached` calls `unref` where the timer has it
// and returns the timer either way, so one call site serves the terminal and the served board alike.

// `setTimeout`'s and `setInterval`'s handle, one type in Node's typings and a number in a browser's.
type Timer = ReturnType<typeof setTimeout>

interface Detachable {
	unref: () => unknown
}

function is_detachable(timer: unknown): timer is Detachable {
	return (
		typeof timer === 'object' &&
		timer !== null &&
		'unref' in timer &&
		typeof timer.unref === 'function'
	)
}

function detached<Handle extends Timer>(timer: Handle): Handle {
	if (is_detachable(timer)) timer.unref()

	return timer
}

const unref_timer = { detached }

export { unref_timer }
