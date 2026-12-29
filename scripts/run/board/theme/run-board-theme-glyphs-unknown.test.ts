import { run_board_control_characters } from '#scripts/run/board/run-board-control-characters'
import { run_board_fit } from '#scripts/run/board/run-board-fit'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_theme_glyphs } from './run-board-theme-glyphs'

const { BEL, ESC } = run_board_control_characters
const EMOJI_PRESENTATION = '\u{FE0F}'
const MEDIUM_SKIN_TONE = '\u{1F3FD}'
const ZERO_WIDTH_JOINER = '\u{200D}'

// joshuafolkken/kit#8974: an emoji the glyph table misses is blanks of its width, not `?`.
const { textual } = run_board_theme_glyphs
const FRAME = 'TY unicorn🦄 |'
const SUBJECT = 'run_board_theme_glyphs.textual of an emoji the table misses'
const OPEN = `${ESC}]8;;https://example.com${BEL}`
const CLOSE = `${ESC}]8;;${BEL}`

describe(SUBJECT, () => {
	beforeEach(() => {
		vi.stubEnv('FORCE_COLOR', '0')
	})

	it('draws it as blanks of its width, mid-line and at the end', () => {
		expect(textual(FRAME)).toBe('TY unicorn   |')
		expect(textual('a🦄b')).toBe('a  b')
	})

	it.each([
		`🦄${EMOJI_PRESENTATION}`,
		`🧑${MEDIUM_SKIN_TONE}`,
		`👨${ZERO_WIDTH_JOINER}👩${ZERO_WIDTH_JOINER}👧`,
		`🏳${EMOJI_PRESENTATION}${ZERO_WIDTH_JOINER}🌈`,
	])('draws the composed emoji %s as one run of blanks of its width', (emoji) => {
		const drawn = textual(`a${emoji}b`)

		expect(drawn).toBe(`a${' '.repeat(run_board_fit.width_of(emoji))}b`)
		expect(run_board_fit.width_of(drawn)).toBe(run_board_fit.width_of(`a${emoji}b`))
	})

	it('keeps drawing a tabled emoji beside one the table misses', () => {
		expect(textual('🦄🔄|')).toBe('  >>|')
	})

	it('draws it as plain blanks, with no color escape, in color', () => {
		vi.stubEnv('FORCE_COLOR', '1')

		expect(textual('a🦄b')).toBe('a  b')
	})
})

describe(SUBJECT, () => {
	it('keeps the frame as it is with `emoji` icons', () => {
		expect(textual(FRAME, { theme: undefined, icons: 'emoji' })).toBe(FRAME)
		expect(textual(FRAME, { theme: 'wopr', icons: 'emoji' })).toBe(FRAME)
	})
})

// joshuafolkken/kit#9189: the blanks of an emoji the table misses stay outside an OSC 8 link.
describe('run_board_theme_glyphs.textual of a link with an emoji the table misses', () => {
	beforeEach(() => {
		vi.stubEnv('FORCE_COLOR', '0')
	})

	it.each([
		['unicorn🦄', 4],
		['unicorn 🦄', 5],
	])('keeps the blanks of %s outside the link, so it covers the word only', (name, blanks) => {
		const drawn = textual(`TY ${OPEN}${name}${CLOSE}  |`)

		expect(drawn).toBe(`TY ${OPEN}unicorn${CLOSE}${' '.repeat(blanks)}|`)
		expect(run_board_fit.width_of(drawn)).toBe(run_board_fit.width_of(`TY ${name}  |`))
	})

	it('keeps the blanks of a leading emoji outside the link', () => {
		expect(textual(`${OPEN}🦄 word${CLOSE}|`)).toBe(`   ${OPEN}word${CLOSE}|`)
	})

	it('keeps an emoji the table has drawn inside the link', () => {
		expect(textual(`${OPEN}📦 What${CLOSE}|`)).toBe(`${OPEN}CM What${CLOSE}|`)
	})
})
