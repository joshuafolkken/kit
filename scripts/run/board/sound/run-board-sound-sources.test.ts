import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { run_board_sound_sources } from './run-board-sound-sources'

// The digest of every source a cached sound's rendering depends on.

const { digest, sources } = run_board_sound_sources

describe('run_board_sound_sources.sources', () => {
	it('reaches past the sound modules to what a palette reads', () => {
		const names = sources().map((file) => path.basename(file))

		expect(names).toContain('run-board-theme-defs.ts')
		expect(names).toContain('run-board-sound-synth.ts')
		expect(names).toContain('run-board-theme-host-state.ts')
		expect(names).toContain('run-board-theme-rk800-notice.ts')
	})
})

describe('run_board_sound_sources.digest', () => {
	it('changes with a source’s text or place, and not otherwise', () => {
		const files = sources()

		expect(digest(files)).toBe(digest(files))
		expect(digest(files.slice(1))).not.toBe(digest(files))
		expect(digest([...files, `${files[0] ?? ''}.missing`])).not.toBe(digest(files))
	})
})
