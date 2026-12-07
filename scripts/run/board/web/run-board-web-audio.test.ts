import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { run_board_web_audio as WebAudio } from './run-board-web-audio'

// joshuafolkken/kit#9182: the browser's audio for the board's sounds — nothing sounds before the
// gesture that unlocks it or where the browser has no audio; after it, each sound plays from a buffer
// made once, until its stop or its end.

const FULL_SCALE = 32_768
const HALF = FULL_SCALE / 2
const RATE = 8000

class FakeSource {
	buffer: unknown
	loop = false
	is_started = false
	is_stopped = false
	stop_at: number | undefined = undefined
	readonly ends: Array<() => void> = []

	connect(): void {
		// the destination is the context's alone
	}

	addEventListener(_name: string, listener: () => void): void {
		this.ends.push(listener)
	}

	start(): void {
		this.is_started = true
	}

	stop(at_seconds?: number): void {
		this.is_stopped = true
		this.stop_at = at_seconds
	}

	// The audio reports the sound played to its end.
	end(): void {
		for (const listener of this.ends) listener()
	}
}

// A gain node: the level ramps it was told, as [level, at seconds].
class FakeGain {
	readonly ramps: Array<[number, number]> = []
	readonly gain = {
		setValueAtTime: (level: number, at: number): void => {
			this.ramps.push([level, at])
		},
		linearRampToValueAtTime: (level: number, at: number): void => {
			this.ramps.push([level, at])
		},
	}

	connect(): void {
		// the destination is the context's alone
	}
}

// The contexts the module made, newest last.
const MADE: Array<FakeContext> = []

class FakeContext {
	state = 'suspended'
	readonly destination = {}
	readonly sources: Array<FakeSource> = []
	readonly buffers: Array<Float32Array> = []
	readonly gains: Array<FakeGain> = []
	currentTime = 0

	constructor() {
		MADE.push(this)
	}

	async resume(): Promise<void> {
		await Promise.resolve()
		this.state = 'running'
	}

	createBuffer(_channels: number, length: number): { getChannelData: () => Float32Array } {
		const data = new Float32Array(length)

		this.buffers.push(data)

		return { getChannelData: () => data }
	}

	createBufferSource(): FakeSource {
		const source = new FakeSource()

		this.sources.push(source)

		return source
	}

	createGain(): FakeGain {
		const gain = new FakeGain()

		this.gains.push(gain)

		return gain
	}

	addEventListener(): void {
		// no state change is driven here
	}
}

const SOUND = { sample_rate: RATE, samples: new Int16Array([HALF, -HALF]) }

// The module loaded afresh, so its one context and its buffers start empty.
async function audio(): Promise<typeof WebAudio> {
	vi.resetModules()
	const loaded = await import('./run-board-web-audio')

	return loaded.run_board_web_audio
}

// The page's context, and the sound sources it made.
function context(): FakeContext {
	const [made] = MADE

	if (made === undefined) throw new Error('no audio context made')

	return made
}

function first_source(): FakeSource {
	const [source] = context().sources

	if (source === undefined) throw new Error('no sound source made')

	return source
}

// The audio loaded afresh, the gesture already unlocking it.
async function unlocked(): Promise<typeof WebAudio> {
	const web = await audio()

	web.unlock()

	return web
}

function played(
	web: typeof WebAudio,
	key = 'a',
	is_loop = false,
): { stop: () => void; ended: ReturnType<typeof vi.fn> } {
	const ended = vi.fn()

	return { stop: web.play({ key, sound: SOUND, is_loop, ended }), ended }
}

beforeEach(() => {
	MADE.length = 0
	vi.stubGlobal('AudioContext', FakeContext)
})

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('run_board_web_audio — before the gesture, or with no audio', () => {
	it('drops a sound told before the unlock, ending it at once', async () => {
		const web = await audio()
		const { ended } = played(web)

		expect(ended).toHaveBeenCalledOnce()
		expect(context().sources).toStrictEqual([])
		expect(web.is_locked()).toBe(true)
	})

	it('sounds nothing and is never locked where the browser has no audio', async () => {
		vi.unstubAllGlobals()
		const web = await audio()

		web.unlock()
		const { ended } = played(web)

		expect(ended).toHaveBeenCalledOnce()
		expect(web.is_locked()).toBe(false)
	})
})

describe('run_board_web_audio — after the gesture', () => {
	it('resumes the context inside the gesture', async () => {
		const web = await unlocked()

		await Promise.resolve()
		await Promise.resolve()

		expect(web.is_locked()).toBe(false)
	})

	it('plays from a buffer made once per key, its samples scaled to the full range', async () => {
		const web = await unlocked()

		played(web)
		played(web)
		const { buffers, gains, sources } = context()

		expect(buffers).toHaveLength(1)
		expect(gains).toHaveLength(2)
		expect([...(buffers[0] ?? [])]).toStrictEqual([HALF / FULL_SCALE, -HALF / FULL_SCALE])
		expect(sources.map((source) => source.is_started)).toStrictEqual([true, true])
	})
})

describe('run_board_web_audio — a sound’s end', () => {
	it('loops where asked and stops at its stop, telling no end', async () => {
		const { stop, ended } = played(await unlocked(), 'loop', true)
		const source = first_source()

		stop()
		source.end()

		expect([source.loop, source.is_stopped]).toStrictEqual([true, true])
		expect(ended).not.toHaveBeenCalled()
	})

	it('tells a sound’s end once, as the audio reports it', async () => {
		const { ended } = played(await unlocked())
		const source = first_source()

		source.end()
		source.end()

		expect(ended).toHaveBeenCalledOnce()
	})
})

describe('run_board_web_audio — a sound stopped mid-play', () => {
	it('fades it out over 10 ms rather than cutting it', async () => {
		const { stop } = played(await unlocked(), 'loop', true)
		const source = first_source()

		context().currentTime = 2
		stop()

		expect(context().gains[0]?.ramps).toStrictEqual([
			[1, 2],
			[0, 2.01],
		])
		expect(source.stop_at).toBe(2.01)
	})

	it('stops every sound playing at once', async () => {
		const web = await unlocked()

		played(web, 'a')
		played(web, 'b')
		web.stop_all()

		expect(context().sources.map((source) => source.is_stopped)).toStrictEqual([true, true])
		expect(context().sources.map((source) => source.stop_at)).toStrictEqual([undefined, undefined])
	})
})
