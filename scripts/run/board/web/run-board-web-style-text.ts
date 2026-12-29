import { run_board_control_characters } from '#scripts/run/board/run-board-control-characters'

const { CSI } = run_board_control_characters

// joshuafolkken/kit#9182: `node:util`'s `styleText` and `stripVTControlCharacters` for a browser — the
// two functions the board's painting files import, resolved to this module where the board's view is
// bundled for one (`scripts/build/build-board-web.ts`). Each writes what Node's writes: the same SGR
// codes around the text, a style closed inside it opened again after (bold and dim share their close,
// so theirs is kept and followed by the open), a hex colour as 24-bit. **It always colours**: Node
// asks stdout and the environment first, and a browser's terminal draws every colour.

type Format = string | ReadonlyArray<string>

interface Style {
	open: string
	close: string
	// Whether a close found inside the text is kept before the style opens again.
	is_close_kept: boolean
}

const END = 'm'
const NO_FORMAT = 'none'
const HEX_MARK = '#'
const HEX_CLOSE = `${CSI}39${END}`
// The close bold and dim share.
const SHARED_CLOSE = '22'
const SHORT_HEX_LENGTH = 4
const HEX_RADIX = 16
// A colour's three channels, two hex digits each.
const CHANNELS = 3
const PAIR = 2
// `util.inspect.colors`: each format's opening and closing SGR code.
const CODES: ReadonlyMap<string, ReadonlyArray<string>> = new Map(
	[
		'reset 0 0|bold 1 22|dim 2 22|italic 3 23|underline 4 24|blink 5 25|inverse 7 27',
		'hidden 8 28|strikethrough 9 29|doubleunderline 21 24|framed 51 54|overlined 53 55',
		'black 30 39|red 31 39|green 32 39|yellow 33 39|blue 34 39|magenta 35 39|cyan 36 39',
		'white 37 39|bgBlack 40 49|bgRed 41 49|bgGreen 42 49|bgYellow 43 49|bgBlue 44 49',
		'bgMagenta 45 49|bgCyan 46 49|bgWhite 47 49|gray 90 39|redBright 91 39',
		'greenBright 92 39|yellowBright 93 39|blueBright 94 39|magentaBright 95 39',
		'cyanBright 96 39|whiteBright 97 39|bgGray 100 49|bgRedBright 101 49',
		'bgGreenBright 102 49|bgYellowBright 103 49|bgBlueBright 104 49',
		'bgMagentaBright 105 49|bgCyanBright 106 49|bgWhiteBright 107 49',
	]
		.join('|')
		.split('|')
		.map((entry): [string, Array<string>] => {
			const [name = '', ...codes] = entry.split(' ')

			return [name, codes]
		}),
)
// Node's own pattern of a VT control sequence (`lib/internal/util/inspect.js`).
const ANSI =
	// eslint-disable-next-line no-control-regex, sonarjs/no-control-regex, sonarjs/regex-complexity, no-useless-escape, sonarjs/empty-string-repetition -- Node's pattern, kept as it is
	/[\u{1B}\u{9B}][[\]()#;?]*(?:(?:(?:(?:;[-a-zA-Z\d\/#&.:=?%@~_]+)*|[a-zA-Z\d]+(?:;[-a-zA-Z\d\/#&.:=?%@~_]*)*)?(?:\u{7}|\u{1B}\\|\u{9C}))|(?:(?:\d{1,4}(?:;\d{0,4})*)?[\dA-PR-TZcf-npq-uy=><~]))/gu

function named_style(name: string): Style | undefined {
	const [open, close] = CODES.get(name) ?? []

	if (open === undefined || close === undefined) return undefined

	return {
		open: `${CSI}${open}${END}`,
		close: `${CSI}${close}${END}`,
		is_close_kept: close === SHARED_CLOSE,
	}
}

// `#RGB` as `#RRGGBB`'s digits.
function hex_digits(format: string): string {
	const digits = format.slice(1)

	if (format.length !== SHORT_HEX_LENGTH) return digits

	return Array.from(digits, (digit) => `${digit}${digit}`).join('')
}

function hex_style(format: string): Style {
	const digits = hex_digits(format)
	const [red, green, blue] = Array.from({ length: CHANNELS }, (_, index) =>
		Number.parseInt(digits.slice(index * PAIR, index * PAIR + PAIR), HEX_RADIX),
	)

	return {
		open: `${CSI}38;2;${String(red)};${String(green)};${String(blue)}${END}`,
		close: HEX_CLOSE,
		is_close_kept: false,
	}
}

function style_of(format: string): Style | undefined {
	return format.startsWith(HEX_MARK) ? hex_style(format) : named_style(format)
}

// A style closed inside `text` opened again after its close.
function reopened(text: string, style: Style): string {
	const again = style.is_close_kept ? `${style.close}${style.open}` : style.open

	return text.replaceAll(style.close, () => again)
}

// The text so far: the opens before it, the text with each style closed inside it reopened, the closes
// after it.
interface Styled {
	opens: string
	text: string
	closes: string
}

function with_style(styled: Styled, style: Style): Styled {
	return {
		opens: `${styled.opens}${style.open}`,
		text: reopened(styled.text, style),
		closes: `${style.close}${styled.closes}`,
	}
}

// The styles a format names, in order; `none` and a name no style has are left out.
function styles_of(format: Format): Array<Style> {
	const formats = typeof format === 'string' ? [format] : format

	return formats.flatMap((name) => {
		const style = name === NO_FORMAT ? undefined : style_of(name)

		return style === undefined ? [] : [style]
	})
}

function style_text(format: Format, text: string): string {
	let styled: Styled = { opens: '', text, closes: '' }

	for (const style of styles_of(format)) styled = with_style(styled, style)

	return `${styled.opens}${styled.text}${styled.closes}`
}

function strip_vt_control_characters(text: string): string {
	return text.replaceAll(ANSI, '')
}

export { strip_vt_control_characters as stripVTControlCharacters, style_text as styleText }
