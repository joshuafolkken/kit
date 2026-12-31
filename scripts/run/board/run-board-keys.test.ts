import { afterEach, describe, expect, it } from 'vitest'
import { run_board_control_characters } from './run-board-control-characters'
import { run_board_fit_scroll } from './run-board-fit-scroll'
import { run_board_keys, type KeyInput } from './run-board-keys'
import { run_board_sound_prepare_book, type Link } from './sound/run-board-sound-prepare-book'

const { CSI, ESC } = run_board_control_characters

// joshuafolkken/kit#4172: a live board reads its keys in raw mode, folds a section per key, quits on
// Ctrl-C and puts the terminal back when it leaves.

const { CTRL_C, read_keys } = run_board_keys

interface FakeKeys {
	input: KeyInput
	calls: Array<string>
	type: (chunk: string) => void
}

function fake_keys(is_tty = true): FakeKeys {
	const calls: Array<string> = []
	let on_data: ((chunk: string) => void) | undefined

	const input: KeyInput = {
		is_tty,
		raw: (is_raw) => {
			calls.push(`raw ${String(is_raw)}`)
		},
		listen: (listener) => {
			on_data = listener
		},
		close: () => {
			calls.push('close')
		},
		interrupt: () => {
			calls.push('interrupt')
		},
	}

	return { input, calls, type: (chunk) => on_data?.(chunk) }
}

describe('run_board_keys.read_keys', () => {
	it('reads no key where stdin is not a terminal or there is no keyboard', () => {
		const keys = fake_keys(false)

		expect(read_keys(keys.input).folded).toBeUndefined()
		expect(read_keys(undefined).folded).toBeUndefined()
		expect(keys.calls).toStrictEqual([])
	})

	it('starts every section unfolded and folds the ones typed, in the order typed', () => {
		const keys = fake_keys()
		const reading = read_keys(keys.input)

		expect(keys.calls).toStrictEqual(['raw true'])
		expect(reading.folded?.().size).toBe(0)
		keys.type('qwq')
		expect([...(reading.folded?.() ?? [])]).toStrictEqual(['waiting'])
	})

	it('quits on Ctrl-C, folding nothing, and leaves raw mode once it stops', () => {
		const keys = fake_keys()
		const reading = read_keys(keys.input)

		keys.type(CTRL_C)
		expect(reading.folded?.().size).toBe(0)
		reading.stop?.()
		expect(keys.calls).toStrictEqual(['raw true', 'interrupt', 'raw false', 'close'])
	})
})

// ↑ and ↓ scroll the arrows' section and are taken out before the folds read the chunk; a fold puts
// the section it flips back at the top.
describe('run_board_keys.read_keys scroll', () => {
	it('scrolls by the arrows, folding only by the keys left, and redraws for each', () => {
		const keys = fake_keys()
		const scroll = run_board_fit_scroll.holder_of()
		let redraws = 0

		scroll.current = { active: 'queued', offsets: {} }
		const reading = read_keys(keys.input, {
			scroll,
			redraw: () => {
				redraws += 1
			},
		})

		keys.type(`${CSI}B${ESC}OBw`)

		expect(scroll.current.offsets).toStrictEqual({ queued: 2 })
		expect([...(reading.folded?.() ?? [])]).toStrictEqual(['waiting'])
		expect(redraws).toBe(2)
	})

	it('puts a section back at the top once it is folded', () => {
		const keys = fake_keys()
		const scroll = run_board_fit_scroll.holder_of()

		scroll.current = { active: 'queued', offsets: { queued: 2 } }
		read_keys(keys.input, { scroll })
		keys.type('q')

		expect(scroll.current.offsets).toStrictEqual({})
	})
})

// The queued section's offset, from 2, after `chunk`, and the sections it folded.
function jumped(chunk: string): [number | undefined, number | undefined] {
	const keys = fake_keys()
	const scroll = run_board_fit_scroll.holder_of()

	scroll.current = { active: 'queued', offsets: { queued: 2 } }
	const reading = read_keys(keys.input, { scroll })

	keys.type(chunk)

	return [scroll.current.offsets.queued, reading.folded?.().size]
}

// A jump steps past the end; the frame clamps it to the section's cut rows (`run-board-fit-scroll.ts`).
describe('run_board_keys.read_keys jump', () => {
	it.each([`${CSI}H`, `${CSI}1;5A`, `${CSI}1~`])(
		'jumps to the top by %j, folding nothing',
		(chunk) => {
			expect(jumped(chunk)).toStrictEqual([0, 0])
		},
	)

	it.each([`${CSI}F`, `${CSI}1;5B`, `${CSI}4~`])(
		'jumps past the bottom by %j, folding nothing',
		(chunk) => {
			expect(jumped(chunk)).toStrictEqual([Number.MAX_SAFE_INTEGER, 0])
		},
	)

	// Jumps in one chunk land before the frame clamps them, so each starts from a clamped offset.
	it.each([`${CSI}F${CSI}H`, `${CSI}F${CSI}F${CSI}H`])(
		'ends at the top for %j, the last jump Home',
		(chunk) => {
			expect(jumped(chunk)).toStrictEqual([0, 0])
		},
	)
})

// A served page's power button: the controls are handed Ctrl-C's own interrupt, once, before listening.
describe('run_board_keys.read_keys quit', () => {
	it('hands the controls the interrupt Ctrl-C calls as the quit switch', () => {
		const keys = fake_keys()
		const switches: Array<() => void> = []

		read_keys({
			...keys.input,
			controls: {
				quit: (quit) => {
					switches.push(quit)
				},
			},
		})
		switches[0]?.()

		expect(switches).toStrictEqual([keys.input.interrupt])
		expect(keys.calls).toStrictEqual(['raw true', 'interrupt'])
	})
})

// joshuafolkken/kit#7213: the folds are kept across launches through the keyboard's store.
describe('run_board_keys.read_keys store', () => {
	it('starts from the stored folds and saves each fold that changes them', () => {
		const keys = fake_keys()
		const saved: Array<Array<string>> = []
		const reading = read_keys({
			...keys.input,
			store: {
				load: () => new Set(['usage']),
				save: (folded) => {
					saved.push([...folded])
				},
			},
		})

		expect([...(reading.folded?.() ?? [])]).toStrictEqual(['usage'])
		keys.type('q')
		keys.type('x')
		keys.type('u')
		expect(saved).toStrictEqual([['usage', 'queued'], ['queued']])
	})

	it('neither loads nor saves where stdin is not a terminal', () => {
		const calls: Array<string> = []
		const store = {
			load: (): ReadonlySet<never> => {
				calls.push('load')

				return new Set()
			},
			save: () => {
				calls.push('save')
			},
		}

		read_keys({ ...fake_keys(false).input, store })
		expect(calls).toStrictEqual([])
	})
})

// joshuafolkken/kit#7927: the key that skips the intro is spent on it, neither folding nor saving.
describe('run_board_keys.read_keys intercept', () => {
	it('hands intercepted keys to the taker, not the folds, until released', () => {
		const keys = fake_keys()
		const saved: Array<Array<string>> = []
		const taken: Array<string> = []
		const reading = read_keys({
			...keys.input,
			store: {
				load: () => new Set(),
				save: (folded) => {
					saved.push([...folded])
				},
			},
		})
		const release = reading.intercept?.(() => {
			taken.push('key')
		})

		keys.type('q')
		keys.type(CTRL_C)
		release?.()
		keys.type('q')
		expect([taken, saved, keys.calls]).toStrictEqual([
			['key'],
			[['queued']],
			['raw true', 'interrupt'],
		])
	})
})

// joshuafolkken/kit#8917: a themed board's demo mode reads the keys it takes, and claims its own key
// before the folds see it.
describe('run_board_keys.read_keys claim', () => {
	it('hands the taker each chunk typed', () => {
		const keys = fake_keys()
		const taken: Array<string | undefined> = []
		const reading = read_keys(keys.input)

		reading.intercept?.((chunk) => {
			taken.push(chunk)
		})
		keys.type('3w')

		expect(taken).toStrictEqual(['3w'])
	})

	it('folds only the chunks the claim leaves', () => {
		const keys = fake_keys()
		const reading = read_keys(keys.input, { claim: (chunk) => chunk === '/' })

		keys.type('/')
		keys.type('q')

		expect([...(reading.folded?.() ?? [])]).toStrictEqual(['queued'])
	})
})

// The sound demo steps by the arrows: they reach its claim and its taker before the scroll reads them.
describe('run_board_keys.read_keys arrows in demo mode', () => {
	it('hands the arrows the claim takes to it, scrolling nothing', () => {
		const keys = fake_keys()
		const scroll = run_board_fit_scroll.holder_of()
		const claimed: Array<string> = []

		scroll.current = { active: 'queued', offsets: {} }
		read_keys(keys.input, {
			scroll,
			claim: (chunk) => {
				claimed.push(chunk)

				return true
			},
		})
		keys.type(`${CSI}B`)

		expect([claimed, scroll.current.offsets]).toStrictEqual([[`${CSI}B`], {}])
	})

	it('hands the arrows to the taker holding the keys, scrolling nothing', () => {
		const keys = fake_keys()
		const scroll = run_board_fit_scroll.holder_of()
		const taken: Array<string | undefined> = []

		scroll.current = { active: 'queued', offsets: {} }
		read_keys(keys.input, { scroll }).intercept?.((chunk) => {
			taken.push(chunk)
		})
		keys.type(`${CSI}A`)

		expect([taken, scroll.current.offsets]).toStrictEqual([[`${CSI}A`], {}])
	})
})

// joshuafolkken/kit#8355: the reveal released under the exit wipe leaves keys with the wipe.
describe('run_board_keys.read_keys intercept release', () => {
	it('leaves keys going to a later taker when an earlier intercept is released', () => {
		const keys = fake_keys()
		const taken: Array<string> = []
		const reading = read_keys(keys.input)
		const release_first = reading.intercept?.(() => {
			taken.push('first')
		})

		reading.intercept?.(() => {
			taken.push('second')
		})
		release_first?.()
		keys.type('q')
		expect([taken, reading.folded?.().size]).toStrictEqual([['second'], 0])
	})
})

// joshuafolkken/kit#7953: `s` flips the sound, saving each flip; switching it on plays launch once, and
// while it is off the board's cue plays nothing.
interface SoundRig {
	keys: FakeKeys
	saved: Array<boolean>
	played: Array<string>
	reading: ReturnType<typeof read_keys>
}

function sound_rig(is_on: boolean, played: Array<string> = []): SoundRig {
	const keys = fake_keys()
	const saved: Array<boolean> = []
	const store = {
		load: (): ReadonlySet<never> => new Set(),
		save: () => undefined,
		load_sound: () => is_on,
		save_sound: (next: boolean) => {
			saved.push(next)
		},
	}
	const reading = read_keys(
		{ ...keys.input, store },
		{
			cue: (name) => {
				played.push(name)
			},
		},
	)

	return { keys, saved, played, reading }
}

describe('run_board_keys.read_keys sound', () => {
	it('flips on → off → on with s, saving each flip and folding nothing', () => {
		const { keys, saved, reading } = sound_rig(true)

		keys.type('s')
		expect(reading.sound?.()).toBe(false)
		keys.type('s')
		expect([reading.sound?.(), saved, reading.folded?.().size]).toStrictEqual([
			true,
			[false, true],
			0,
		])
	})

	it('plays launch once at the moment the sound is switched on', () => {
		const { keys, played } = sound_rig(false)

		keys.type('s')
		expect(played).toStrictEqual(['launch'])
	})

	it('plays no cue while the sound is off, and the cue passed on while it is on', () => {
		const { keys, played, reading } = sound_rig(true)

		reading.cue?.('drain')
		keys.type('s')
		reading.cue?.('alert')
		expect(played).toStrictEqual(['drain'])
	})
})

// A sound-on live board has its preparer started — switched on with `s` too, in no theme as in one — so
// its cues are made; the launch cue of that very flip plays as the store holds it then: one not stored
// yet rings the bell (`run-board-sound-player.test.ts` → `play_cue`).
describe('run_board_keys.read_keys sound switched on', () => {
	afterEach(() => {
		run_board_sound_prepare_book.reset()
	})

	// The first preparer gone before the flip off, so a start there would show as a second one.
	it('starts the preparer, then plays launch, and starts none as it is switched off', () => {
		const order: Array<string> = []
		const links: Array<Link> = []

		run_board_sound_prepare_book.offer(() => {
			const link = { post: () => undefined, close: () => undefined }

			order.push('preparer')
			links.push(link)

			return link
		})
		const { keys } = sound_rig(false, order)

		keys.type('s')
		for (const link of links) run_board_sound_prepare_book.gone(link)
		keys.type('s')

		expect(order).toStrictEqual(['preparer', 'launch'])
	})
})

// joshuafolkken/kit#8250: switching the sound off silences the trill sounding then; switching it on
// leaves the trill to the next typing.
describe('run_board_keys.read_keys trill', () => {
	it('switches the trill off with the sound, and not on with it', () => {
		const keys = fake_keys()
		const switched: Array<boolean> = []
		const store = { load: (): ReadonlySet<never> => new Set(), save: () => undefined }

		read_keys(
			{ ...keys.input, store },
			{
				trill: {
					set: (is_on) => {
						switched.push(is_on)
					},
				},
			},
		)
		keys.type('s')
		keys.type('s')
		expect(switched).toStrictEqual([false])
	})
})

// joshuafolkken/kit#8939: a fold or the sound switch shows at once, so each asks a redraw.
function redrawn(...chunks: Array<string>): number {
	const keys = fake_keys()
	let count = 0

	read_keys(keys.input, { redraw: () => (count += 1) })
	for (const chunk of chunks) keys.type(chunk)

	return count
}

describe('run_board_keys.read_keys redraw', () => {
	it('asks a redraw for each chunk that changes the folds', () => {
		expect(redrawn('w', 'w')).toBe(2)
	})

	it('asks none for a chunk that leaves the folds as they were', () => {
		expect(redrawn('ww', 'x')).toBe(0)
	})

	it('asks a redraw for each flip of the sound', () => {
		expect(redrawn('s', 's')).toBe(2)
	})
})
