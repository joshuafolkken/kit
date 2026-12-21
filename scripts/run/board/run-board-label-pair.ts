import { stripVTControlCharacters } from 'node:util'
import { run_board_fit } from './run-board-fit'
import type { Theme } from './theme/run-board-theme-defs'

// joshuafolkken/kit#8154: an icon drawn beside the label that says what it marks — a column's
// `💪 CPU`, a section's `⌛ queued`, a row's `▶ backlogrun` — is put between two zero-width marks, the
// one place the board tells such an icon from the same icon before a value (`💪 67%`). The WarGames
// theme drops the marked icons, whose text would only repeat the label; every other frame drops the
// marks alone, so it is drawn as before.

const MARK = '\u{2060}'
// joshuafolkken/kit#8224: a zero-width mark before a row's title. Its one reader, the WarGames reveal's
// `run-board-reveal-blocks.ts`, was removed by joshuafolkken/kit#8917, so nothing reads it now; a frame
// kept for the theme still carries it, and every other frame drops it here.
const TITLE_MARK = '\u{2063}'
const RULE = '─'
const BLANK = ' '
const PAIRED = new RegExp(`${MARK}([^${MARK}]*)${MARK}${BLANK}`, 'u')
// A rule's gap before a column's label; what opens a section heading before its label — the arrow
// of a screen that folds, the rule of one that does not, and the one rule character a screen that
// folds leads a section no key folds with (joshuafolkken/kit#8257).
const RULE_GAP = `${RULE}${BLANK}`
// The one place a section heading's marks are named: ▾ open, ▸ folded, and ▼ in place of ▾ for the
// open section the arrows scroll (`run-board-fold.ts`); every one reads as a heading here. A folded
// section has no rows to scroll, so it takes no active mark — and ▶, which the header and rows draw,
// is never read as a heading.
const HEAD_MARKS = { open: '▾', folded: '▸', open_active: '▼' } as const
const HEADING_LEAD = new RegExp(
	String.raw`^(?:[${Object.values(HEAD_MARKS).join('')}]|──?)\s$`,
	'u',
)
// The blanks a row's label is padded with before its cells.
const LABEL_END = `${BLANK}${BLANK}`

// `icon word`, the icon marked as the label's.
function pair(icon: string, word: string): string {
	return `${MARK}${icon}${MARK}${BLANK}${word}`
}

// The text without its marks, as a frame no theme restyles is drawn.
function bare(text: string): string {
	return text.replaceAll(MARK, '')
}

// The text without its title marks, as every write a person or a chat reads draws it.
function untitled(text: string): string {
	return text.replaceAll(TITLE_MARK, '')
}

// A title marked at its start.
function titled(title: string): string {
	return `${TITLE_MARK}${title}`
}

// What a frame's form and theme are read from.
interface Drawn {
	form: 'screen' | 'chat'
	theme?: Theme | undefined
}

// A frame's lines with their marks kept only for the theme that drops their icons — a themed screen;
// a chat and a frame with no theme are drawn bare, as they were before the marks.
function settled(lines: ReadonlyArray<string>, drawn: Drawn): Array<string> {
	if (drawn.theme !== undefined && drawn.form === 'screen') return [...lines]

	return lines.map((line) => bare(untitled(line)))
}

function rule_of(icon: string): string {
	return RULE.repeat(run_board_fit.width_of(icon))
}

// A section heading's icon reads as its rule, the gap before it kept: `V -- NAME`, `-- -- NAME`.
function headed(before: string, icon: string, after: string): string {
	return `${before}${rule_of(icon)}${BLANK}${after}`
}

// In a column's rule the icon's columns, and the gap before it, are drawn as the rule.
function ruled(before: string, icon: string, after: string): string {
	return `${before.slice(0, -BLANK.length)}${RULE}${rule_of(icon)}${BLANK}${after}`
}

// On a row the label moves into the icon's columns, which are kept after it, so the cells stay put.
function shifted(before: string, icon: string, after: string): string {
	const freed = BLANK.repeat(run_board_fit.width_of(icon) + BLANK.length)
	const end = after.indexOf(LABEL_END)
	const at = end === -1 ? after.length : end

	return `${before}${after.slice(0, at)}${freed}${after.slice(at)}`
}

function unpaired(line: string, match: RegExpExecArray): string {
	const before = line.slice(0, match.index)
	const after = line.slice(match.index + match[0].length)
	const icon = match[1] ?? ''
	const lead = stripVTControlCharacters(before)

	if (HEADING_LEAD.test(lead)) return headed(before, icon, after)

	return lead.endsWith(RULE_GAP) ? ruled(before, icon, after) : shifted(before, icon, after)
}

function dropped_line(line: string): string {
	let drawn = line

	for (let match = PAIRED.exec(drawn); match !== null; match = PAIRED.exec(drawn)) {
		drawn = unpaired(drawn, match)
	}

	return drawn
}

// The frame with each marked icon dropped: in a heading or a column's rule its columns drawn as the
// rule, on a row its label moved into them.
function dropped(frame: string): string {
	return frame
		.split('\n')
		.map((line) => dropped_line(line))
		.join('\n')
}

// What opens a section heading's line — `── `, the open `▾ `, its active `▼ `, the folded `▸ ` or a
// lone `─ ` — when its first word is a heading lead.
function heading_lead(line: string): string | undefined {
	const lead = line.slice(0, line.indexOf(BLANK) + 1)

	return HEADING_LEAD.test(lead) ? lead : undefined
}

const run_board_label_pair = {
	HEAD_MARKS,
	MARK,
	TITLE_MARK,
	bare,
	dropped,
	heading_lead,
	pair,
	settled,
	titled,
	untitled,
}

export { run_board_label_pair }
