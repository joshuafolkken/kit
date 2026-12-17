import { json_value } from './json-value'

// The subset of jq that `issue:read --jq` applies to its own filtered JSON, so a
// `gh issue view <N> --json <fields> --jq <expr>` read can be rewritten rather than refused
// (`direct-issue-read.ts`). In-process rather than the `jq` binary: the guard's hook path compiles the
// expression to decide whether the rewrite keeps its meaning, and spawns nothing.
//
// **The subset is the shapes the refused reads used**: paths (`.a.b`, `.[]`, `.[n]`, `.[n:m]`), `|`,
// `,`, `+`, parentheses, `[…]`, `{…}` (with the `{a}` shorthand), string literals with `\(…)`, numbers,
// `null` / `true` / `false`, the `@tsv` / `@csv` / `@json` / `@text` formats and the builtins in
// `BUILTINS`. Anything else does not compile, so the guard keeps refusing that read rather than
// rewriting it to one that prints something else.
//
// **The printing is `gh --jq`'s**: a string raw, any other value as compact JSON, one per line.

type JqFilter = (input: unknown) => ReadonlyArray<unknown>

type JqResult = { kind: 'ok'; values: ReadonlyArray<unknown> } | { kind: 'error'; message: string }

// eslint-disable-next-line unicorn/no-null -- jq's null is JSON's, and the output prints it as `null`
const JQ_NULL = null

class JqError extends Error {
	override name = 'JqError'
}

function fail(message: string): never {
	throw new JqError(message)
}

type Attempt<T> = { kind: 'ok'; value: T } | { kind: 'error'; message: string }

// The action's value, or a caught `JqError`'s message; any other error is not this module's and
// propagates.
function attempt<T>(action: () => T): Attempt<T> {
	try {
		return { kind: 'ok', value: action() }
	} catch (error) {
		if (error instanceof JqError) return { kind: 'error', message: error.message }
		throw error
	}
}

// --- values

function type_of(value: unknown): string {
	if (value === null) return 'null'
	if (Array.isArray(value)) return 'array'

	return typeof value
}

function items_of(value: unknown): ReadonlyArray<unknown> {
	return Array.isArray(value) ? value : []
}

function record_of(value: unknown): Record<string, unknown> {
	return json_value.is_record(value) ? value : {}
}

function text_of(value: unknown): string {
	return typeof value === 'string' ? value : JSON.stringify(value)
}

function field_of(value: unknown, name: string): unknown {
	if (value === JQ_NULL) return JQ_NULL
	if (!json_value.is_record(value)) fail(`Cannot index ${type_of(value)} with "${name}"`)

	return value[name] ?? JQ_NULL
}

function iterate_of(value: unknown): ReadonlyArray<unknown> {
	if (Array.isArray(value)) return value
	if (!json_value.is_record(value)) fail(`Cannot iterate over ${type_of(value)}`)

	return Object.values(value)
}

function array_at(value: unknown, index: unknown): unknown {
	if (typeof index !== 'number' || !Array.isArray(value)) {
		fail(`Cannot index ${type_of(value)} with ${type_of(index)}`)
	}

	return value.at(Math.floor(index)) ?? JQ_NULL
}

function index_of(value: unknown, index: unknown): unknown {
	if (typeof index === 'string') return field_of(value, index)

	return value === JQ_NULL ? JQ_NULL : array_at(value, index)
}

// A string's code points, jq's unit for a string's length, slice and reverse.
function code_points(text: string): Array<string> {
	return Array.from(text, (point) => point)
}

function bound_of(bound: unknown, fallback: number): number {
	if (bound === JQ_NULL) return fallback
	if (typeof bound !== 'number') fail('Start and end indices of a slice must be numbers')

	return Math.floor(bound)
}

function slice_of(value: unknown, from: unknown, to: unknown): unknown {
	if (value === JQ_NULL) return JQ_NULL
	const items: unknown = typeof value === 'string' ? code_points(value) : value

	if (!Array.isArray(items)) fail(`Cannot slice ${type_of(value)}`)
	const sliced = items.slice(bound_of(from, 0), bound_of(to, items.length))

	return typeof value === 'string' ? sliced.join('') : sliced
}

type Adder = (left: unknown, right: unknown) => unknown

const ADDERS: Readonly<Record<string, Adder>> = {
	number: (left: unknown, right: unknown): unknown => Number(left) + Number(right),
	string: (left: unknown, right: unknown): unknown => String(left) + String(right),
	array: (left: unknown, right: unknown): unknown => [...items_of(left), ...items_of(right)],
	object: (left: unknown, right: unknown): unknown => ({ ...record_of(left), ...record_of(right) }),
}

function add_same(left: unknown, right: unknown): unknown {
	const type = type_of(left)
	const adder = ADDERS[type]

	if (adder === undefined || type !== type_of(right)) {
		fail(`${type} and ${type_of(right)} cannot be added`)
	}

	return adder(left, right)
}

function add_values(left: unknown, right: unknown): unknown {
	if (left === null) return right
	if (right === null) return left

	return add_same(left, right)
}

function add_all(items: ReadonlyArray<unknown>): unknown {
	let sum: unknown = JQ_NULL

	for (const item of items) sum = add_values(sum, item)

	return sum
}

function length_of(value: unknown): number {
	if (value === null) return 0
	if (typeof value === 'string') return code_points(value).length
	if (typeof value === 'number') return Math.abs(value)

	return iterate_of(value).length
}

// jq orders keys by codepoint, not by locale.
function by_codepoint(left: string, right: string): number {
	if (left === right) return 0

	return left < right ? -1 : 1
}

function keys_of(value: unknown): ReadonlyArray<unknown> {
	if (Array.isArray(value)) return value.map((_item, index) => index)
	if (!json_value.is_record(value)) fail(`${type_of(value)} has no keys`)

	return Object.keys(value).toSorted(by_codepoint)
}

function join_part(item: unknown): string {
	if (item === null) return ''
	if (typeof item === 'object') fail(`Cannot join with ${type_of(item)}`)

	return typeof item === 'string' ? item : JSON.stringify(item)
}

function join_of(value: unknown, separator: unknown): string {
	if (typeof separator !== 'string') fail('join separator must be a string')

	return iterate_of(value)
		.map((item) => join_part(item))
		.join(separator)
}

function split_of(value: unknown, separator: unknown): ReadonlyArray<string> {
	if (typeof value !== 'string' || typeof separator !== 'string') {
		fail('split input and separator must be strings')
	}

	return value.split(separator)
}

function string_input(value: unknown, name: string): string {
	if (typeof value !== 'string') fail(`${name} input must be a string`)

	return value
}

function reverse_of(value: unknown): unknown {
	if (typeof value === 'string') return code_points(value).toReversed().join('')

	return value === null ? [] : [...iterate_of(value)].toReversed()
}

// --- builtins

interface Builtin {
	arity: number
	apply: (input: unknown, args: ReadonlyArray<JqFilter>) => ReadonlyArray<unknown>
}

function with_argument(
	input: unknown,
	argument: JqFilter | undefined,
	apply: (input: unknown, value: unknown) => unknown,
): ReadonlyArray<unknown> {
	return (argument?.(input) ?? []).map((value) => apply(input, value))
}

const BUILTINS: Readonly<Record<string, Builtin>> = {
	length: { arity: 0, apply: (input: unknown): ReadonlyArray<unknown> => [length_of(input)] },
	keys: { arity: 0, apply: (input: unknown): ReadonlyArray<unknown> => [keys_of(input)] },
	first: { arity: 0, apply: (input: unknown): ReadonlyArray<unknown> => [index_of(input, 0)] },
	last: { arity: 0, apply: (input: unknown): ReadonlyArray<unknown> => [index_of(input, -1)] },
	reverse: { arity: 0, apply: (input: unknown): ReadonlyArray<unknown> => [reverse_of(input)] },
	tostring: { arity: 0, apply: (input: unknown): ReadonlyArray<unknown> => [text_of(input)] },
	tojson: { arity: 0, apply: (input: unknown): ReadonlyArray<unknown> => [JSON.stringify(input)] },
	empty: { arity: 0, apply: (): ReadonlyArray<unknown> => [] },
	add: {
		arity: 0,
		apply: (input: unknown): ReadonlyArray<unknown> => [add_all(iterate_of(input))],
	},
	ascii_downcase: {
		arity: 0,
		apply: (input: unknown): ReadonlyArray<unknown> => [
			string_input(input, 'ascii_downcase').toLowerCase(),
		],
	},
	join: {
		arity: 1,
		apply: (input: unknown, args: ReadonlyArray<JqFilter>): ReadonlyArray<unknown> =>
			with_argument(input, args[0], join_of),
	},
	split: {
		arity: 1,
		apply: (input: unknown, args: ReadonlyArray<JqFilter>): ReadonlyArray<unknown> =>
			with_argument(input, args[0], split_of),
	},
	map: {
		arity: 1,
		apply: (input: unknown, args: ReadonlyArray<JqFilter>): ReadonlyArray<unknown> => [
			iterate_of(input).flatMap((item) => args[0]?.(item) ?? []),
		],
	},
}

const LITERALS: ReadonlyMap<string, unknown> = new Map<string, unknown>([
	['null', JQ_NULL],
	['true', true],
	['false', false],
])

const TSV_ESCAPES: ReadonlyMap<string, string> = new Map([
	['\t', String.raw`\t`],
	['\n', String.raw`\n`],
	['\r', String.raw`\r`],
	['\\', '\\\\'],
])

function tsv_cell(item: unknown): string {
	return join_part(item).replaceAll(/[\t\n\r\\]/gu, (char) => TSV_ESCAPES.get(char) ?? char)
}

function csv_cell(item: unknown): string {
	return typeof item === 'string' ? `"${item.replaceAll('"', '""')}"` : join_part(item)
}

function row_of(value: unknown, cell: (item: unknown) => string, separator: string): string {
	if (!Array.isArray(value)) fail(`${type_of(value)} cannot be formatted as a row`)

	return value.map((item) => cell(item)).join(separator)
}

const FORMATS: ReadonlyMap<string, (value: unknown) => string> = new Map([
	['@text', text_of],
	['@json', (value: unknown): string => JSON.stringify(value)],
	['@tsv', (value: unknown): string => row_of(value, tsv_cell, '\t')],
	['@csv', (value: unknown): string => row_of(value, csv_cell, ',')],
])

// --- filters

function identity_filter(input: unknown): ReadonlyArray<unknown> {
	return [input]
}

function null_filter(): ReadonlyArray<unknown> {
	return [JQ_NULL]
}

function constant_filter(value: unknown): JqFilter {
	return () => [value]
}

function field_filter(target: JqFilter, name: string): JqFilter {
	return (input) => target(input).map((value) => field_of(value, name))
}

function iterate_filter(target: JqFilter): JqFilter {
	return (input) => target(input).flatMap((value) => iterate_of(value))
}

function index_filter(target: JqFilter, index: JqFilter): JqFilter {
	return (input) =>
		index(input).flatMap((key) => target(input).map((value) => index_of(value, key)))
}

interface SliceBounds {
	from: JqFilter
	to: JqFilter
}

function slice_filter(target: JqFilter, bounds: SliceBounds): JqFilter {
	return (input) =>
		bounds
			.to(input)
			.flatMap((to) =>
				bounds
					.from(input)
					.flatMap((from) => target(input).map((value) => slice_of(value, from, to))),
			)
}

function pipe_filter(left: JqFilter, right: JqFilter): JqFilter {
	return (input) => left(input).flatMap((value) => right(value))
}

function comma_filter(left: JqFilter, right: JqFilter): JqFilter {
	return (input) => [...left(input), ...right(input)]
}

function add_filter(left: JqFilter, right: JqFilter): JqFilter {
	return (input) =>
		right(input).flatMap((after) => left(input).map((before) => add_values(before, after)))
}

function collect_filter(body: JqFilter): JqFilter {
	return (input) => [body(input)]
}

type StringPiece = string | JqFilter

function append_piece(
	texts: ReadonlyArray<string>,
	piece: StringPiece,
	input: unknown,
): ReadonlyArray<string> {
	if (typeof piece === 'string') return texts.map((text) => text + piece)

	return piece(input).flatMap((value) => texts.map((text) => text + text_of(value)))
}

function string_texts(pieces: ReadonlyArray<StringPiece>, input: unknown): ReadonlyArray<string> {
	let texts: ReadonlyArray<string> = ['']

	for (const piece of pieces) texts = append_piece(texts, piece, input)

	return texts
}

function string_filter(pieces: ReadonlyArray<StringPiece>): JqFilter {
	return (input) => string_texts(pieces, input)
}

interface ObjectEntry {
	key: string
	value: JqFilter
}

function with_entry(
	objects: ReadonlyArray<Record<string, unknown>>,
	entry: ObjectEntry,
	input: unknown,
): ReadonlyArray<Record<string, unknown>> {
	return entry
		.value(input)
		.flatMap((value) => objects.map((object) => ({ ...object, [entry.key]: value })))
}

function objects_of(
	entries: ReadonlyArray<ObjectEntry>,
	input: unknown,
): ReadonlyArray<Record<string, unknown>> {
	let objects: ReadonlyArray<Record<string, unknown>> = [{}]

	for (const entry of entries) objects = with_entry(objects, entry, input)

	return objects
}

function object_filter(entries: ReadonlyArray<ObjectEntry>): JqFilter {
	return (input) => objects_of(entries, input)
}

function call_filter(builtin: Builtin, args: ReadonlyArray<JqFilter>): JqFilter {
	return (input) => builtin.apply(input, args)
}

function format_filter(format: (value: unknown) => string): JqFilter {
	return (input) => [format(input)]
}

// --- lexing

type Step = 'next' | 'done' | 'fail'
type TokenKind = 'field' | 'ident' | 'format' | 'symbol' | 'number' | 'string'

// A string literal's pieces: its text, and the source of each `\(…)` interpolation.
interface StringPart {
	kind: 'text' | 'source'
	text: string
}

interface Token {
	kind: TokenKind
	text: string
	parts: ReadonlyArray<StringPart>
}

interface StringScan {
	parts: ReadonlyArray<StringPart>
	end: number
}

// `scan_string`, handed down so the group scan inside an interpolation can skip a nested literal.
type StringScanner = (source: string, start: number) => StringScan | undefined

const ESCAPES: ReadonlyMap<string, string> = new Map([
	['n', '\n'],
	['t', '\t'],
	['r', '\r'],
	['"', '"'],
	['\\', '\\'],
	['/', '/'],
])
const QUOTE = '"'
const BACKSLASH = '\\'
const INTERPOLATION_OPEN = '('
const ESCAPE_WIDTH = 2
const DEPTH_CHANGE: ReadonlyMap<string, number> = new Map([
	['(', 1],
	[')', -1],
])
// Each token's pattern, tried in order; the first group is the token's text, the whole match where it
// has none.
const TOKEN_PATTERNS: ReadonlyArray<{ kind: TokenKind | 'space'; pattern: RegExp }> = [
	{ kind: 'space', pattern: /\s+/uy },
	{ kind: 'field', pattern: /\.([A-Za-z_]\w*)/uy },
	{ kind: 'number', pattern: /-?\d+(?:\.\d+)?/uy },
	{ kind: 'ident', pattern: /[A-Za-z_]\w*/uy },
	{ kind: 'format', pattern: /@\w+/uy },
	{ kind: 'symbol', pattern: /[.|,+()[\]{}:;]/uy },
]

interface StringState {
	parts: Array<StringPart>
	text: string
	position: number
	scan: StringScanner
}

interface GroupState {
	depth: number
	position: number
	scan: StringScanner
}

function skip_string(source: string, state: GroupState): Step {
	const scan = state.scan(source, state.position)

	if (scan === undefined) return 'fail'
	state.position = scan.end

	return 'next'
}

function group_step(source: string, state: GroupState): Step {
	const char = source[state.position]

	if (char === undefined) return 'fail'
	if (char === QUOTE) return skip_string(source, state)
	state.depth += DEPTH_CHANGE.get(char) ?? 0
	if (state.depth === 0) return 'done'
	state.position += 1

	return 'next'
}

// The index of the `)` closing the group whose text starts at `open`.
function group_end(source: string, open: number, scan: StringScanner): number | undefined {
	const state = { depth: 1, position: open, scan }
	let status: Step = 'next'

	while (status === 'next') status = group_step(source, state)

	return status === 'done' ? state.position : undefined
}

function interpolation_step(source: string, state: StringState): Step {
	const open = state.position + ESCAPE_WIDTH
	const close = group_end(source, open, state.scan)

	if (close === undefined) return 'fail'
	state.parts.push(
		{ kind: 'text', text: state.text },
		{ kind: 'source', text: source.slice(open, close) },
	)
	state.text = ''
	state.position = close + 1

	return 'next'
}

function escape_step(source: string, state: StringState): Step {
	const code = source[state.position + 1] ?? ''

	if (code === INTERPOLATION_OPEN) return interpolation_step(source, state)
	const value = ESCAPES.get(code)

	if (value === undefined) return 'fail'
	state.text += value
	state.position += ESCAPE_WIDTH

	return 'next'
}

function string_step(source: string, state: StringState): Step {
	const char = source[state.position]

	if (char === undefined) return 'fail'
	if (char === QUOTE) return 'done'
	if (char === BACKSLASH) return escape_step(source, state)
	state.text += char
	state.position += 1

	return 'next'
}

// The string literal opening at `start`: its parts and the index after its closing quote.
function scan_string(source: string, start: number): StringScan | undefined {
	const state: StringState = { parts: [], text: '', position: start + 1, scan: scan_string }
	let status: Step = 'next'

	while (status === 'next') status = string_step(source, state)
	const parts = [...state.parts, { kind: 'text' as const, text: state.text }]

	return status === 'done' ? { parts, end: state.position + 1 } : undefined
}

interface LexState {
	tokens: Array<Token>
	position: number
}

function string_token(source: string, state: LexState): Step {
	const scan = scan_string(source, state.position)

	if (scan === undefined) return 'fail'
	state.tokens.push({ kind: 'string', text: '', parts: scan.parts })
	state.position = scan.end

	return 'next'
}

function match_at(
	source: string,
	position: number,
): { kind: TokenKind | 'space'; text: string; end: number } | undefined {
	for (const { kind, pattern } of TOKEN_PATTERNS) {
		pattern.lastIndex = position
		const match = pattern.exec(source)

		if (match !== null) return { kind, text: match[1] ?? match[0], end: pattern.lastIndex }
	}

	return undefined
}

function plain_token(source: string, state: LexState): Step {
	const match = match_at(source, state.position)

	if (match === undefined) return 'fail'
	state.position = match.end
	if (match.kind !== 'space') state.tokens.push({ kind: match.kind, text: match.text, parts: [] })

	return 'next'
}

function lex_step(source: string, state: LexState): Step {
	if (state.position >= source.length) return 'done'

	return source[state.position] === QUOTE ? string_token(source, state) : plain_token(source, state)
}

function lex(source: string): ReadonlyArray<Token> {
	const state: LexState = { tokens: [], position: 0 }
	let status: Step = 'next'

	while (status === 'next') status = lex_step(source, state)
	if (status === 'fail') fail(`cannot read ${source}`)

	return state.tokens
}

// --- parsing

// The grammar's two recursive entries, carried on the cursor so a nested term reaches them.
interface Grammar {
	pipe: (cursor: Cursor) => JqFilter
	term: (cursor: Cursor) => JqFilter
}

interface Cursor {
	tokens: ReadonlyArray<Token>
	position: number
	grammar: Grammar
}

function peek(cursor: Cursor): Token | undefined {
	return cursor.tokens[cursor.position]
}

function is_symbol(token: Token | undefined, text: string): boolean {
	return token?.kind === 'symbol' && token.text === text
}

function accept(cursor: Cursor, text: string): boolean {
	if (!is_symbol(peek(cursor), text)) return false
	cursor.position += 1

	return true
}

function expect_symbol(cursor: Cursor, text: string): void {
	if (!accept(cursor, text)) fail(`expected ${text}`)
}

function take(cursor: Cursor): Token {
	const token = peek(cursor)

	if (token === undefined) fail('unexpected end of the expression')
	cursor.position += 1

	return token
}

// The whole token list as one expression, nothing left over.
function parse_whole(tokens: ReadonlyArray<Token>, grammar: Grammar): JqFilter {
	const cursor = { tokens, position: 0, grammar }
	const filter = grammar.pipe(cursor)

	if (cursor.position !== tokens.length) fail(`unexpected ${String(peek(cursor)?.text)}`)

	return filter
}

function parse_group(cursor: Cursor): JqFilter {
	const filter = cursor.grammar.pipe(cursor)

	expect_symbol(cursor, ')')

	return filter
}

function parse_collect(cursor: Cursor): JqFilter {
	if (accept(cursor, ']')) return constant_filter([])

	const body = cursor.grammar.pipe(cursor)

	expect_symbol(cursor, ']')

	return collect_filter(body)
}

const UNSUPPORTED_KEY = 'unsupported object key'

// A string key with no interpolation: its one text part.
function plain_text(parts: ReadonlyArray<StringPart>): string {
	const [part, ...rest] = parts

	if (rest.length > 0 || part?.kind !== 'text') fail(UNSUPPORTED_KEY)

	return part.text
}

function entry_key(token: Token): string {
	if (token.kind === 'ident') return token.text
	if (token.kind !== 'string') fail(UNSUPPORTED_KEY)

	return plain_text(token.parts)
}

// An object value: a term, or terms joined by `|`, as jq's grammar has it.
function parse_object_value(cursor: Cursor): JqFilter {
	let filter = cursor.grammar.term(cursor)

	while (accept(cursor, '|')) filter = pipe_filter(filter, cursor.grammar.term(cursor))

	return filter
}

function parse_entry(cursor: Cursor): ObjectEntry {
	const key = entry_key(take(cursor))

	if (!accept(cursor, ':')) return { key, value: field_filter(identity_filter, key) }

	return { key, value: parse_object_value(cursor) }
}

function parse_object(cursor: Cursor): JqFilter {
	const entries: Array<ObjectEntry> = []

	if (accept(cursor, '}')) return object_filter(entries)
	do entries.push(parse_entry(cursor))
	while (accept(cursor, ','))
	expect_symbol(cursor, '}')

	return object_filter(entries)
}

const SYMBOL_PRIMARY: ReadonlyMap<string, (cursor: Cursor) => JqFilter> = new Map([
	['.', (): JqFilter => identity_filter],
	['(', parse_group],
	['[', parse_collect],
	['{', parse_object],
])

function parse_arguments(cursor: Cursor): ReadonlyArray<JqFilter> {
	const args: Array<JqFilter> = []

	if (!accept(cursor, '(')) return args
	do args.push(cursor.grammar.pipe(cursor))
	while (accept(cursor, ';'))
	expect_symbol(cursor, ')')

	return args
}

function parse_call(cursor: Cursor, name: string): JqFilter {
	if (LITERALS.has(name)) return constant_filter(LITERALS.get(name))
	const args = parse_arguments(cursor)
	const builtin = BUILTINS[name]

	if (builtin?.arity !== args.length) fail(`unsupported function ${name}/${String(args.length)}`)

	return call_filter(builtin, args)
}

function parse_format(name: string): JqFilter {
	const format = FORMATS.get(name)

	if (format === undefined) fail(`unsupported format ${name}`)

	return format_filter(format)
}

function parse_string(cursor: Cursor, parts: ReadonlyArray<StringPart>): JqFilter {
	return string_filter(
		parts.map((part) =>
			part.kind === 'text' ? part.text : parse_whole(lex(part.text), cursor.grammar),
		),
	)
}

function parse_symbol(cursor: Cursor, text: string): JqFilter {
	const parser = SYMBOL_PRIMARY.get(text)

	if (parser === undefined) fail(`unexpected ${text}`)

	return parser(cursor)
}

type PrimaryParser = (cursor: Cursor, token: Token) => JqFilter

const PRIMARY: Readonly<Record<TokenKind, PrimaryParser>> = {
	field: (_cursor: Cursor, token: Token): JqFilter => field_filter(identity_filter, token.text),
	number: (_cursor: Cursor, token: Token): JqFilter => constant_filter(Number(token.text)),
	string: (cursor: Cursor, token: Token): JqFilter => parse_string(cursor, token.parts),
	ident: (cursor: Cursor, token: Token): JqFilter => parse_call(cursor, token.text),
	format: (_cursor: Cursor, token: Token): JqFilter => parse_format(token.text),
	symbol: (cursor: Cursor, token: Token): JqFilter => parse_symbol(cursor, token.text),
}

function parse_primary(cursor: Cursor): JqFilter {
	const token = take(cursor)

	return PRIMARY[token.kind](cursor, token)
}

function parse_slice_end(cursor: Cursor, target: JqFilter, from: JqFilter): JqFilter {
	const to = is_symbol(peek(cursor), ']') ? null_filter : cursor.grammar.pipe(cursor)

	expect_symbol(cursor, ']')

	return slice_filter(target, { from, to })
}

// What follows a `[` after a term: `[]`, `[i]`, `[i:j]`, `[:j]` or `[i:]`.
function parse_bracket(cursor: Cursor, target: JqFilter): JqFilter {
	if (accept(cursor, ']')) return iterate_filter(target)
	if (accept(cursor, ':')) return parse_slice_end(cursor, target, null_filter)
	const index = cursor.grammar.pipe(cursor)

	if (accept(cursor, ':')) return parse_slice_end(cursor, target, index)
	expect_symbol(cursor, ']')

	return index_filter(target, index)
}

function parse_suffix(cursor: Cursor, target: JqFilter): JqFilter | undefined {
	const token = peek(cursor)

	if (token?.kind === 'field') {
		cursor.position += 1

		return field_filter(target, token.text)
	}

	return accept(cursor, '[') ? parse_bracket(cursor, target) : undefined
}

function parse_postfix(cursor: Cursor): JqFilter {
	let filter = parse_primary(cursor)
	let next = parse_suffix(cursor, filter)

	while (next !== undefined) {
		filter = next
		next = parse_suffix(cursor, filter)
	}

	return filter
}

function parse_add(cursor: Cursor): JqFilter {
	let filter = parse_postfix(cursor)

	while (accept(cursor, '+')) filter = add_filter(filter, parse_postfix(cursor))

	return filter
}

function parse_comma(cursor: Cursor): JqFilter {
	let filter = parse_add(cursor)

	while (accept(cursor, ',')) filter = comma_filter(filter, parse_add(cursor))

	return filter
}

function parse_pipe(cursor: Cursor): JqFilter {
	const left = parse_comma(cursor)

	return accept(cursor, '|') ? pipe_filter(left, parse_pipe(cursor)) : left
}

const GRAMMAR: Grammar = { pipe: parse_pipe, term: parse_postfix }

// --- entry points

// The compiled expression, or `undefined` where it is outside the subset.
function compile(expression: string): JqFilter | undefined {
	const compiled = attempt(() => parse_whole(lex(expression), GRAMMAR))

	return compiled.kind === 'ok' ? compiled.value : undefined
}

function is_supported(expression: string): boolean {
	return compile(expression) !== undefined
}

// The expression's outputs for `input`, or the reason it has none: outside the subset, or a jq error
// such as iterating over a string.
function run(expression: string, input: unknown): JqResult {
	const filter = compile(expression)

	if (filter === undefined) {
		return { kind: 'error', message: `unsupported jq expression: ${expression}` }
	}

	const values = attempt(() => filter(input))

	return values.kind === 'ok' ? { kind: 'ok', values: values.value } : values
}

// The outputs as `gh --jq` prints them: a string raw, any other value as compact JSON, one per line.
function output_text(values: ReadonlyArray<unknown>): string {
	return values.map((value) => text_of(value)).join('\n')
}

const jq_filter = { is_supported, output_text, run }

export type { JqResult }
export { jq_filter }
